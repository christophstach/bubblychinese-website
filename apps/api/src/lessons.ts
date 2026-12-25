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
import { isTimezone } from "./academyTime";
import { lessonEvent, newEventId, seriesEvents, type Series } from "./calendar/events";
import { queueJob, runJob } from "./calendar/jobs";
import { newPlace, type Placed } from "./calendar/writes";
import { memberId } from "./directory";
import { Failure } from "./failure";
import {
  firstStart,
  freeTimes,
  lastStart,
  openAcademy,
  requireFree,
  type Academy,
} from "./freeTimes";
import type { ApiEnv } from "./index";
import { limit } from "./limits";
import { commitChange, replaySafe, type Change } from "./operations";
import { choosePackage, creditEntry, openLedger, packagesOn } from "./packages";
import { readRules } from "./rules";
import { checkDates, coverNew, planDates, readDraft, type NewLesson, type Survey } from "./series";

const HOUR_MS = 3_600_000;
const SHOWN = 100;

export interface LessonRow {
  id: string;
  kind: LessonKind;
  startsAt: number;
  endsAt: number;
  timezone: string;
  state: Lesson["state"];
  outcome: Lesson["outcome"];
  changing: Lesson["changing"];
  seriesId: string | null;
  studentId: string | null;
  packageId: string | null;
  cutoffHours: number;
  occurrenceAt: number | null;
  settlement: "package" | "payment" | "waiver" | null;
}
// Takes the lesson as l.
export const LESSON_FIELDS = `l.id,l.kind,l.starts_at AS startsAt,l.ends_at AS endsAt,l.timezone,l.state,
  l.outcome,l.series_id AS seriesId,l.student_id AS studentId,l.package_id AS packageId,
  l.cutoff_hours AS cutoffHours,l.occurrence_at AS occurrenceAt,
  (SELECT kind FROM settlements WHERE lesson_id=l.id AND voided_at IS NULL) AS settlement,
  coalesce((SELECT kind FROM calendar_jobs WHERE lesson_id=l.id AND kind IN ('move','cancel')
     AND state IN ('queued','unclear')),
   (SELECT 'move' FROM calendar_jobs j JOIN slots s ON s.lesson_id=l.id AND s.change_id=j.id
     WHERE j.series_id=l.series_id AND j.kind='rest' AND j.state IN ('queued','unclear')
       AND l.state='booked')) AS changing`;
export const SELECT = `SELECT ${LESSON_FIELDS} FROM lessons l`;

// Nothing is moving or cancelling the lesson, by itself or with the rest of its series.
export const NOTHING_OPEN = `NOT EXISTS (SELECT 1 FROM calendar_jobs j
  WHERE j.state IN ('queued','unclear') AND ((j.lesson_id=l.id AND j.kind IN ('move','cancel'))
    OR (j.series_id=l.series_id AND j.kind='rest')))`;

export const freeUntil = ({ startsAt, cutoffHours }: LessonRow): number =>
  startsAt - cutoffHours * HOUR_MS;

// A failed booking keeps its package only as a record. Its lesson was given back.
const coveredBy = ({ state, packageId, settlement }: LessonRow): Lesson["covered"] =>
  state === "failed" ? null : packageId === null ? settlement : "package";

// A lesson that was given back in time costs nothing, so nothing is owed for it. OUTSTANDING in
// adminLessons.ts says the same for lists.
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
  const { results } = await env.DB.prepare(
    SELECT + " WHERE l.id IN (SELECT value FROM json_each(?)) ORDER BY l.starts_at",
  )
    .bind(JSON.stringify(ids))
    .all<LessonRow>();
  return show(env, results);
}

// For callers that have checked who may see it.
export async function lessonRow(env: ApiEnv, id: string): Promise<LessonRow> {
  const row = await env.DB.prepare(SELECT + " WHERE l.id=?")
    .bind(id)
    .first<LessonRow>();
  if (!row) throw new Failure("NotFound");
  return row;
}

export async function ownLesson(env: ApiEnv, actor: Me, id: string): Promise<LessonRow> {
  const row = await env.DB.prepare(SELECT + " WHERE l.id=? AND l.student_id=?")
    .bind(id, memberId(actor))
    .first<LessonRow>();
  if (!row) throw new Failure("NotFound");
  return row;
}

// For callers that have checked the private link.
export async function visitorLesson(env: ApiEnv, id: string): Promise<LessonRow> {
  const row = await env.DB.prepare(SELECT + " WHERE l.id=? AND l.contact_id IS NOT NULL")
    .bind(id)
    .first<LessonRow>();
  if (!row) throw new Failure("NotFound");
  return row;
}

// A private link ends with the lesson or its cancellation, even if Google hasn't confirmed that yet.
export function requireOpenLink(env: ApiEnv, { state, changing, endsAt }: LessonRow): void {
  if (state === "cancelled" || changing === "cancel" || endsAt <= env.now())
    throw new Failure("NotFound");
}

export async function myLessons(env: ApiEnv, actor: Me): Promise<Lesson[]> {
  const upcoming = "(l.state IN ('holding','booked') AND l.ends_at>?2)";
  const list = (rest: string) =>
    env.DB.prepare(SELECT + " WHERE l.student_id=?1 AND " + rest + " LIMIT ?3").bind(
      memberId(actor),
      env.now(),
      SHOWN,
    );
  const lists = await env.DB.batch<LessonRow>([
    list(upcoming + " ORDER BY l.starts_at"),
    list("NOT " + upcoming + " ORDER BY l.starts_at DESC"),
  ]);
  return show(
    env,
    lists.flatMap(({ results }) => results),
  );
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

export interface Student {
  name: string;
  email: string;
  enforceCredits: number;
}
export async function activeStudent(env: ApiEnv, studentId: string): Promise<Student> {
  const student = await env.DB.prepare(
    `SELECT name,email,enforce_credits AS enforceCredits FROM students
     WHERE id=? AND status='active'`,
  )
    .bind(studentId)
    .first<Student>();
  if (!student) throw new Failure("Forbidden");
  return student;
}

// Fails like a booking would, for example while the calendar isn't connected.
export async function myTerms(env: ApiEnv, actor: Me): Promise<BookingTerms> {
  const { enforceCredits } = await activeStudent(env, memberId(actor));
  const { rules, timezone } = await openAcademy(env);
  return {
    needsPackage: enforceCredits !== 0,
    timezone,
    firstStart: firstStart(env, rules),
    lastStart: lastStart(env, rules),
  };
}

interface Hold extends Placed {
  id: string;
  seriesId: string | null;
  studentId: string;
  startsAt: number;
  endsAt: number;
  timezone: string;
  cutoffHours: number;
  // Null leaves the lesson outstanding, for students who may book without one.
  packageId: string | null;
  actor: string;
  rights: BookingRights;
}
// What the commit has to check about the student, who is s.
export interface BookingRights {
  // Whether they can get a lesson at all.
  allowed: string;
  // Whether it may stay outstanding.
  uncovered: string;
}
// Changes nothing, and so fails, if the student or the package has changed since they were read.
const holdLesson = (env: ApiEnv, hold: Hold): D1PreparedStatement[] => [
  env.DB.prepare(
    `INSERT INTO lessons (id,kind,student_id,starts_at,ends_at,timezone,cutoff_hours,package_id,
       event_id,created_at,series_id,occurrence_at)
     SELECT ?1,'lesson',s.id,?3,?4,?5,?6,?7,?8,?9,?10,?11 FROM students s
     WHERE s.id=?2 AND ${hold.rights.allowed} AND iif(?7 IS NULL,${hold.rights.uncovered},
       EXISTS (SELECT 1 FROM packages WHERE id=?7 AND expires_at>?3))`,
  ).bind(
    hold.id,
    hold.studentId,
    hold.startsAt,
    hold.endsAt,
    hold.timezone,
    hold.cutoffHours,
    hold.packageId,
    hold.eventId,
    env.now(),
    hold.seriesId,
    hold.occurrenceAt,
  ),
  // A trigger refuses it next to another one.
  env.DB.prepare("INSERT INTO slots (lesson_id,series_id,starts_at,ends_at) VALUES (?,?,?,?)").bind(
    hold.id,
    hold.seriesId,
    hold.startsAt,
    hold.endsAt,
  ),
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
export async function holdLessons(
  env: ApiEnv,
  holding: Holding,
): Promise<{ ids: string[]; jobId: string; writes: D1PreparedStatement[] }> {
  const { academy, studentId, student, lessons, timezone, series, rights, actor } = holding;
  const { zoomUrl, cutoffHours } = academy.rules;
  const { name, email } = student;
  const length = LESSON_MINUTES.lesson * 60_000;
  const jobId = crypto.randomUUID();
  const holds = lessons.map(({ startsAt, packageId }) => ({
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
  return {
    ids,
    jobId,
    writes: [
      ...holds.flatMap((hold) => {
        const place = newPlace(events, hold.startsAt);
        if (!place) throw new Error("A new lesson has no event");
        return holdLesson(env, {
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

// The request has the student as its target. Returns the new lessons for readIds.
export async function reserveLessons(
  env: ApiEnv,
  request: Pick<Change, "actor" | "action" | "target" | "key" | "input" | "reason">,
  holding: Omit<Holding, "actor" | "studentId">,
): Promise<string> {
  const { actor, target: studentId } = request;
  const { ids, jobId, writes } = await holdLessons(env, { ...holding, actor, studentId });
  const result = await commitChange(env.DB, {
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
  { enforceCredits }: Student,
  { timezone }: Academy,
): Promise<Survey> => {
  const mayOwe = enforceCredits === 0;
  const ledger = await openLedger(env, studentId, env.now(), timezone);
  return {
    studentId,
    mayOverrule: false,
    cover: coverNew(ledger, mayOwe),
    mayChoose: (startsAt) => mayOwe || ledger.has(startsAt),
  };
};

export async function planLessons(
  env: ApiEnv,
  actor: Me,
  draft: SeriesDraft,
): Promise<PlannedDate[]> {
  const studentId = memberId(actor);
  const student = await activeStudent(env, studentId);
  const read = readDraft(draft);
  const academy = await openAcademy(env);
  return planDates(env, academy, await memberSurvey(env, studentId, student, academy), read);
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
      rights: { allowed: "s.status='active'", uncovered: "s.enforce_credits=0" },
    };
    if (weekly !== null) {
      const draft = readDraft({ weekly, timezone, starts });
      const academy = await openAcademy(env);
      const survey = await memberSurvey(env, studentId, student, academy);
      const { lessons } = await checkDates(env, academy, survey, draft, []);
      return reserveLessons(
        env,
        { ...request, reason: "Booked weekly by the student" },
        { ...shared, academy, lessons, series: { ...draft, id: crypto.randomUUID() } },
      );
    }
    const startsAt = singleStart(input);
    const academy = await openAcademy(env);
    await requireFree(env, academy, "lesson", startsAt);
    const covering = await packagesOn(env, studentId, startsAt, academy.timezone);
    const packageId = choosePackage(covering, student.enforceCredits === 0);
    return reserveLessons(
      env,
      { ...request, reason: "Booked by the student" },
      { ...shared, academy, lessons: [{ startsAt, packageId }], series: null },
    );
  });
  return readLessons(env, readIds(booked));
}
