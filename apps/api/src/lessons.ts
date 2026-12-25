import {
  LESSON_MINUTES,
  MAX_TIMES_MS,
  type Booking,
  type BookingTerms,
  type Lesson,
  type LessonKind,
  type Me,
  type PlannedDate,
  type Range,
  type SeriesDraft,
} from "@bubblychinese/contracts";
import type { D1PreparedStatement } from "@cloudflare/workers-types";
import {
  and,
  asc,
  desc,
  eq,
  exists,
  gt,
  inArray,
  isNotNull,
  isNull,
  not,
  notExists,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import { Context, type Effect, Layer, Schema } from "effect";
import { isTimezone } from "./academyTime";
import { commitChange } from "./batch";
import { lessonEvent, newEventId, seriesEvents, type Series } from "./calendar/events";
import { queueJob, runJob } from "./calendar/jobs";
import { newPlace, type Placed } from "./calendar/writes";
import { openDb, type Db } from "./db";
import { memberId } from "./directory";
import { Failure } from "./failure";
import { freeTimes, lastStart, openAcademy, requireFree, type Academy } from "./freeTimes";
import type { ApiEnv } from "./index";
import { limit } from "./limits";
import { replaySafe, type Change } from "./operations";
import { choosePackage, creditEntry, openLedger, packagesOn } from "./packages";
import { readRules } from "./rules";
import { fromPromise } from "./runtime";
import { students } from "./schema/academy";
import { calendarJobs, lessons, settlements, slots } from "./schema/lessons";
import { packages } from "./schema/orders";
import { checkDates, coverNew, planDates, readDraft, type NewLesson, type Survey } from "./series";

const HOUR_MS = 3_600_000;
const SHOWN = 100;
const OPEN_JOB_STATES = ["queued", "unclear"] as const;

const decodeSettlement = Schema.decodeUnknownSync(
  Schema.NullOr(Schema.Literals(["package", "payment", "waiver"])),
);
const decodeChanging = Schema.decodeUnknownSync(Schema.NullOr(Schema.Literals(["move", "cancel"])));

// Projection for the lessons table; callers may join additional tables alongside it.
export const lessonFields = (db: Db) => {
  const activeSettlement = db
    .select({ kind: settlements.kind })
    .from(settlements)
    .where(and(eq(settlements.lessonId, lessons.id), isNull(settlements.voidedAt)));
  const directChange = db
    .select({ kind: calendarJobs.kind })
    .from(calendarJobs)
    .where(
      and(
        eq(calendarJobs.lessonId, lessons.id),
        inArray(calendarJobs.kind, ["move", "cancel"]),
        inArray(calendarJobs.state, OPEN_JOB_STATES),
      ),
    );
  const seriesMove = db
    .select({ kind: sql<"move">`'move'`.as("kind") })
    .from(calendarJobs)
    .innerJoin(slots, and(eq(slots.lessonId, lessons.id), eq(slots.changeId, calendarJobs.id)))
    .where(
      and(
        eq(calendarJobs.seriesId, lessons.seriesId),
        eq(calendarJobs.kind, "rest"),
        inArray(calendarJobs.state, OPEN_JOB_STATES),
        eq(lessons.state, "booked"),
      ),
    );
  return {
    id: lessons.id,
    kind: lessons.kind,
    startsAt: lessons.startsAt,
    endsAt: lessons.endsAt,
    timezone: lessons.timezone,
    state: lessons.state,
    outcome: lessons.outcome,
    seriesId: lessons.seriesId,
    studentId: lessons.studentId,
    packageId: lessons.packageId,
    cutoffHours: lessons.cutoffHours,
    occurrenceAt: lessons.occurrenceAt,
    settlement: sql<"package" | "payment" | "waiver" | null>`(${activeSettlement})`
      .mapWith(decodeSettlement)
      .as("settlement"),
    changing: sql<"move" | "cancel" | null>`coalesce((${directChange}), (${seriesMove}))`
      .mapWith(decodeChanging)
      .as("changing"),
  };
};

export const selectLessons = (db: Db) => db.select(lessonFields(db)).from(lessons);
export type LessonRow = Awaited<ReturnType<ReturnType<typeof selectLessons>["all"]>>[number];

// Nothing is moving or cancelling the lesson, by itself or with the rest of its series.
export const nothingOpen = (db: Db) =>
  notExists(
    db
      .select({ id: calendarJobs.id })
      .from(calendarJobs)
      .where(
        and(
          inArray(calendarJobs.state, OPEN_JOB_STATES),
          or(
            and(
              eq(calendarJobs.lessonId, lessons.id),
              inArray(calendarJobs.kind, ["move", "cancel"]),
            ),
            and(eq(calendarJobs.seriesId, lessons.seriesId), eq(calendarJobs.kind, "rest")),
          ),
        ),
      ),
  );

export const freeUntil = ({ startsAt, cutoffHours }: LessonRow): number =>
  startsAt - cutoffHours * HOUR_MS;

// A failed booking keeps its package only as a record. Its lesson was given back.
const coveredBy = ({ state, packageId, settlement }: LessonRow): Lesson["covered"] =>
  state === "failed" ? null : packageId === null ? settlement : "package";

// A lesson that was given back in time costs nothing, so nothing is owed for it.
export const isOutstanding = (row: LessonRow) =>
  row.kind !== "call" && coveredBy(row) === null && isTaken(row);
const isTaken = ({ state, outcome, changing }: LessonRow) =>
  outcome === "late" || ((state === "holding" || state === "booked") && changing !== "cancel");

export const shown = (env: ApiEnv, row: LessonRow, zoomUrl: string): Lesson => ({
  id: row.id,
  kind: row.kind,
  startsAt: row.startsAt,
  endsAt: row.endsAt,
  timezone: row.timezone,
  state: row.state,
  outcome: row.outcome,
  changing: row.changing,
  seriesId: row.seriesId,
  covered: coveredBy(row),
  outstanding: isOutstanding(row),
  freeUntil: freeUntil(row),
  zoomUrl: row.state === "booked" && row.endsAt > env.now() && zoomUrl !== "" ? zoomUrl : null,
});
async function show(env: ApiEnv, rows: readonly LessonRow[]): Promise<Lesson[]> {
  const { zoomUrl } = await readRules(env);
  return rows.map((row) => shown(env, row, zoomUrl));
}

// For callers that have checked whose lessons these are.
export async function readLessons(env: ApiEnv, ids: readonly string[]): Promise<Lesson[]> {
  if (ids.length === 0) return [];
  const rows = await selectLessons(openDb(env.DB))
    .where(sql`${lessons.id} IN (SELECT value FROM json_each(${JSON.stringify(ids)}))`)
    .orderBy(asc(lessons.startsAt))
    .all();
  return show(env, rows);
}

// For callers that have checked who may see it.
export async function lessonRow(env: ApiEnv, id: string): Promise<LessonRow> {
  const row = await selectLessons(openDb(env.DB)).where(eq(lessons.id, id)).get();
  if (!row) throw new Failure("NotFound");
  return row;
}

export async function ownLesson(env: ApiEnv, actor: Me, id: string): Promise<LessonRow> {
  const row = await selectLessons(openDb(env.DB))
    .where(and(eq(lessons.id, id), eq(lessons.studentId, memberId(actor))))
    .get();
  if (!row) throw new Failure("NotFound");
  return row;
}

// For callers that have checked the private link.
export async function visitorLesson(env: ApiEnv, id: string): Promise<LessonRow> {
  const row = await selectLessons(openDb(env.DB))
    .where(and(eq(lessons.id, id), isNotNull(lessons.contactId)))
    .get();
  if (!row) throw new Failure("NotFound");
  return row;
}

// A private link ends with the lesson or its cancellation, even if Google hasn't confirmed that yet.
export function requireOpenLink(env: ApiEnv, { state, changing, endsAt }: LessonRow): void {
  if (state === "cancelled" || changing === "cancel" || endsAt <= env.now())
    throw new Failure("NotFound");
}

export async function myLessons(env: ApiEnv, actor: Me): Promise<Lesson[]> {
  const db = openDb(env.DB);
  const now = env.now();
  const studentId = memberId(actor);
  const upcoming = and(inArray(lessons.state, ["holding", "booked"]), gt(lessons.endsAt, now));
  const [ahead, past] = await db.batch([
    selectLessons(db)
      .where(and(eq(lessons.studentId, studentId), upcoming))
      .orderBy(asc(lessons.startsAt))
      .limit(SHOWN),
    selectLessons(db)
      .where(and(eq(lessons.studentId, studentId), not(upcoming)))
      .orderBy(desc(lessons.startsAt))
      .limit(SHOWN),
  ]);
  return show(env, [...ahead, ...past]);
}

export async function myTimes(
  env: ApiEnv,
  actor: Me,
  { kind, from, to, moving }: TimesQuery,
): Promise<Range[]> {
  memberId(actor);
  const lesson = moving === undefined ? null : await ownLesson(env, actor, moving);
  return timesFor(env, { kind, from, to }, lesson);
}

export type TimesQuery = Range & { kind: LessonKind; moving?: string };
// For callers that have checked whose lesson moves.
export function timesFor(
  env: ApiEnv,
  { kind, from, to }: Omit<TimesQuery, "moving">,
  moving: LessonRow | null,
): Promise<Range[]> {
  if (from > to || to - from > MAX_TIMES_MS || (moving !== null && moving.kind !== kind))
    throw new Failure("Validation");
  return freeTimes(env, kind, { from, to }, moving?.id);
}

interface Student {
  name: string;
  email: string;
}
export async function activeStudent(env: ApiEnv, studentId: string): Promise<Student> {
  const student = await openDb(env.DB)
    .select({ name: students.name, email: students.email })
    .from(students)
    .where(and(eq(students.id, studentId), eq(students.status, "active")))
    .get();
  if (!student) throw new Failure("Forbidden");
  return student;
}

// Fails like a booking would, for example while the calendar isn't connected.
export async function myTerms(env: ApiEnv, actor: Me): Promise<BookingTerms> {
  await activeStudent(env, memberId(actor));
  const { rules, timezone } = await openAcademy(env);
  return { timezone, lastStart: lastStart(env, rules) };
}

interface Hold extends Placed {
  id: string;
  seriesId: string | null;
  studentId: string;
  startsAt: number;
  endsAt: number;
  timezone: string;
  cutoffHours: number;
  // Null leaves the lesson outstanding. Only Ines may do that.
  packageId: string | null;
  actor: string;
  rights: BookingRights;
}
// What the commit has to check about the student.
interface BookingRights {
  // Whether they can get a lesson at all.
  allowed: SQL;
  // Whether it may stay outstanding.
  uncovered: boolean;
}
// Changes nothing, and so fails, if the student or the package has changed since they were read.
// Synchronous so the builders join a batch instead of executing on await.
const holdLesson = (env: ApiEnv, db: Db, hold: Hold) => [
  db.insert(lessons).select((qb) =>
    qb
      .select({
        id: sql<string>`${hold.id}`.as("id"),
        kind: sql<"lesson">`'lesson'`.as("kind"),
        studentId: students.id,
        contactId: sql<string | null>`NULL`.as("contact_id"),
        startsAt: sql<number>`${hold.startsAt}`.as("starts_at"),
        endsAt: sql<number>`${hold.endsAt}`.as("ends_at"),
        timezone: sql<string>`${hold.timezone}`.as("timezone"),
        cutoffHours: sql<number>`${hold.cutoffHours}`.as("cutoff_hours"),
        goals: sql<string | null>`NULL`.as("goals"),
        paymentMethod: sql<"wise" | "paypal" | "bank" | null>`NULL`.as("payment_method"),
        seriesId: sql<string | null>`${hold.seriesId}`.as("series_id"),
        packageId: sql<string | null>`${hold.packageId}`.as("package_id"),
        eventId: sql<string>`${hold.eventId}`.as("event_id"),
        occurrenceAt: sql<number | null>`${hold.occurrenceAt}`.as("occurrence_at"),
        state: sql<"holding">`'holding'`.as("state"),
        outcome: sql<"attended" | "missed" | "late" | null>`NULL`.as("outcome"),
        createdAt: sql<number>`${env.now()}`.as("created_at"),
      })
      .from(students)
      .where(
        and(
          eq(students.id, hold.studentId),
          hold.rights.allowed,
          hold.packageId === null
            ? hold.rights.uncovered
              ? sql`1`
              : sql`0`
            : exists(
                db
                  .select({ id: packages.id })
                  .from(packages)
                  .where(
                    and(eq(packages.id, hold.packageId), gt(packages.expiresAt, hold.startsAt)),
                  ),
              ),
        ),
      ),
  ),
  // A trigger refuses it next to another one.
  db.insert(slots).values({
    lessonId: hold.id,
    seriesId: hold.seriesId,
    startsAt: hold.startsAt,
    endsAt: hold.endsAt,
  }),
  ...(hold.packageId === null
    ? []
    : [
        creditEntry(env, {
          packageId: hold.packageId,
          kind: "reserve",
          lessons: -1,
          reason: "Lesson booked",
          actor: hold.actor,
          lessonId: hold.id,
        }),
      ]),
];

// The only start of a booking without a weekly rule.
export function singleStart({ timezone, starts }: Pick<Booking, "timezone" | "starts">): number {
  const [startsAt] = starts;
  if (startsAt === undefined || starts.length > 1 || !isTimezone(timezone))
    throw new Failure("Validation");
  return startsAt;
}

interface Holding {
  academy: Academy;
  studentId: string;
  student: Pick<Student, "name" | "email">;
  lessons: readonly NewLesson[];
  timezone: string;
  // Null for a single lesson.
  series: (Series & { id: string }) | null;
  rights: BookingRights;
  actor: { userId: string };
}
// The writes that hold the times and lessons, with the job that writes the events, for a commit.
export async function holdLessons(env: ApiEnv, holding: Holding) {
  const {
    academy,
    studentId,
    student,
    lessons: planned,
    timezone,
    series,
    rights,
    actor,
  } = holding;
  const { zoomUrl, cutoffHours } = academy.rules;
  const { name, email } = student;
  const length = LESSON_MINUTES.lesson * 60_000;
  const jobId = crypto.randomUUID();
  const holds = planned.map(({ startsAt, packageId }) => ({
    id: crypto.randomUUID(),
    startsAt,
    endsAt: startsAt + length,
    packageId,
  }));
  const ids = holds.map(({ id }) => id);
  const about = { kind: "lesson", name, email, goals: null, timezone, visitor: false } as const;
  const events = series
    ? await seriesEvents(
        env,
        { id: ids[0] ?? "", ...about },
        series,
        holds.map(({ startsAt }) => startsAt),
        zoomUrl,
      )
    : await Promise.all(
        holds.map(({ id, startsAt, endsAt }) =>
          lessonEvent(env, newEventId(), { id, ...about, startsAt, endsAt }, zoomUrl),
        ),
      );
  const seriesId = series?.id ?? null;
  const db = openDb(env.DB);
  return {
    ids,
    jobId,
    writes: [
      ...holds.flatMap((hold) => {
        const place = newPlace(events, hold.startsAt);
        if (!place) throw new Error("A new lesson has no event");
        return holdLesson(env, db, {
          ...hold,
          ...place,
          studentId,
          seriesId,
          timezone,
          cutoffHours,
          actor: actor.userId,
          rights,
        });
      }),
      queueJob(env, jobId, { kind: "create", seriesId, lessonIds: ids, events }),
    ],
  };
}

// Temporary for unmigrated seriesChanges.ts; remove once seriesChanges moves to batch.ts.
export async function legacyHoldLessons(
  env: ApiEnv,
  holding: Holding,
): Promise<{ ids: string[]; jobId: string; writes: D1PreparedStatement[] }> {
  const result = await holdLessons(env, holding);
  return {
    ids: result.ids,
    jobId: result.jobId,
    writes: result.writes.map((write) => {
      const built = write.toSQL();
      return env.DB.prepare(built.sql).bind(...built.params);
    }),
  };
}

// The request has the student as its target. Returns the new lessons for readIds.
export async function reserveLessons(
  env: ApiEnv,
  request: Pick<Change, "actor" | "action" | "target" | "key" | "input" | "reason">,
  holding: Omit<Holding, "actor" | "studentId">,
): Promise<string> {
  const { actor, target: studentId } = request;
  const { ids, jobId, writes } = await holdLessons(env, { ...holding, actor, studentId });
  const result = await commitChange(openDb(env.DB), {
    ...request,
    now: env.now(),
    writes,
    result: joinIds(ids),
  });
  await runJob(env, jobId);
  return result;
}
// How a commit that is about several lessons keeps them for a repeated request.
export const joinIds = (ids: readonly string[]): string => ids.join(",");
export const readIds = (result: string): string[] => result.split(",");

// What a member may book. The commit checks it again.
const memberSurvey = async (
  env: ApiEnv,
  studentId: string,
  { timezone }: Academy,
): Promise<Survey> => {
  const ledger = await openLedger(env, studentId, env.now(), timezone);
  return {
    studentId,
    mayOverrule: false,
    cover: coverNew(ledger),
    mayChoose: (startsAt) => ledger.has(startsAt),
  };
};

export async function planLessons(
  env: ApiEnv,
  actor: Me,
  draft: SeriesDraft,
): Promise<PlannedDate[]> {
  const studentId = memberId(actor);
  await activeStudent(env, studentId);
  const read = readDraft(draft);
  const academy = await openAcademy(env);
  return planDates(env, academy, await memberSurvey(env, studentId, academy), read);
}

export async function bookLessons(
  env: ApiEnv,
  actor: Me,
  studentId: string,
  input: Booking,
  key: string,
): Promise<Lesson[]> {
  if (memberId(actor) !== studentId) throw new Failure("Forbidden");
  const student = await activeStudent(env, studentId);
  const request = { actor, action: "lesson.book", target: studentId, key, input };
  const booked = await replaySafe(env.DB, request, async () => {
    await limit(env.DB, "lesson-book", actor.userId, env.now());
    const { weekly, timezone, starts } = input;
    const shared = {
      student,
      timezone,
      rights: { allowed: eq(students.status, "active"), uncovered: false },
    };
    if (weekly !== null) {
      const draft = readDraft({ weekly, timezone, starts });
      const academy = await openAcademy(env);
      const survey = await memberSurvey(env, studentId, academy);
      const { lessons: planned } = await checkDates(env, academy, survey, draft, []);
      return reserveLessons(
        env,
        { ...request, reason: "Booked weekly by the student" },
        { ...shared, academy, lessons: planned, series: { ...draft, id: crypto.randomUUID() } },
      );
    }
    const startsAt = singleStart(input);
    const academy = await openAcademy(env);
    await requireFree(env, academy, "lesson", startsAt);
    const covering = await packagesOn(env, studentId, startsAt, academy.timezone);
    const packageId = choosePackage(covering, false);
    return reserveLessons(
      env,
      { ...request, reason: "Booked by the student" },
      { ...shared, academy, lessons: [{ startsAt, packageId }], series: null },
    );
  });
  return readLessons(env, readIds(booked));
}

interface LessonsOperations {
  readonly mine: (actor: Me) => Effect.Effect<Lesson[], Failure>;
  readonly terms: (actor: Me) => Effect.Effect<BookingTerms, Failure>;
  readonly times: (actor: Me, query: TimesQuery) => Effect.Effect<Range[], Failure>;
  readonly book: (
    actor: Me,
    studentId: string,
    input: Booking,
    key: string,
  ) => Effect.Effect<Lesson[], Failure>;
  readonly plan: (actor: Me, draft: SeriesDraft) => Effect.Effect<PlannedDate[], Failure>;
}
export class Lessons extends Context.Service<Lessons, LessonsOperations>()("academy/Lessons") {
  static layer(env: ApiEnv): Layer.Layer<Lessons> {
    return Layer.succeed(Lessons, {
      mine: (actor) => fromPromise(() => myLessons(env, actor)),
      terms: (actor) => fromPromise(() => myTerms(env, actor)),
      times: (actor, query) => fromPromise(() => myTimes(env, actor, query)),
      book: (actor, studentId, input, key) =>
        fromPromise(() => bookLessons(env, actor, studentId, input, key)),
      plan: (actor, draft) => fromPromise(() => planLessons(env, actor, draft)),
    });
  }
}
