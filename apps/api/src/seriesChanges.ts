import {
  GAP_MS,
  type AdminLesson,
  type Me,
  type RestChange,
  type RestPlan,
  type SeriesDraft,
  type Warning,
} from "@bubblychinese/contracts";
import { and, asc, eq, exists, gt, gte, inArray, ne, not, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import { Context, type Effect, Layer } from "effect";
import { adminLessonsOf, withDespite } from "./adminLessons";
import { raisePaidCancellation } from "./attention";
import { commitChange } from "./batch";
import { seriesEvents } from "./calendar/events";
import { queueJob, runJobs, type PackageMove } from "./calendar/jobs";
import { openDb, type Db } from "./db";
import { requireAdmin } from "./directory";
import { Failure } from "./failure";
import { lengthOf, openAcademy, type Academy } from "./freeTimes";
import type { ApiEnv } from "./index";
import {
  freeUntil,
  holdLessons,
  isOutstanding,
  joinIds,
  lessonRow,
  readIds,
  selectLessons,
  type LessonRow,
} from "./lessons";
import { replaySafe } from "./operations";
import { creditEntry, openLedger, releaseLessons } from "./packages";
import { named } from "./runtime";
import { students } from "./schema/academy";
import { calendarJobs, lessons, settlements, slots } from "./schema/lessons";
import { packages as packagesTable } from "./schema/orders";
import {
  checkDates,
  planDates,
  readDraft,
  type Cover,
  type Draft,
  type NewLesson,
  type Survey,
} from "./series";

// queueJob finds the same lessons, because Google drops all of them with the old event.
const affected = (seriesId: string, now: number, from: number) =>
  and(
    eq(lessons.seriesId, seriesId),
    eq(lessons.state, "booked"),
    gt(lessons.endsAt, now),
    or(gte(lessons.occurrenceAt, from), gte(lessons.startsAt, from)),
  );
// Google hasn't confirmed everything about the series yet.
const unsettled = (db: Db, seriesId: string) => {
  const seriesLessons = alias(lessons, "series_lessons");
  return exists(
    db
      .select({ id: calendarJobs.id })
      .from(calendarJobs)
      .where(
        and(
          inArray(calendarJobs.state, ["queued", "unclear"]),
          inArray(calendarJobs.kind, ["create", "move", "cancel", "rest"]),
          or(
            eq(calendarJobs.seriesId, seriesId),
            inArray(
              calendarJobs.lessonId,
              db
                .select({ id: seriesLessons.id })
                .from(seriesLessons)
                .where(eq(seriesLessons.seriesId, seriesId)),
            ),
          ),
        ),
      ),
  );
};

// Each takes about three of the 50 database queries that a run may make. The schedule does the rest.
const CANCELLED_AT_ONCE = 5;

interface Rest {
  seriesId: string;
  studentId: string;
  student: { name: string; email: string };
  // The first date to replace, or now if that is over.
  from: number;
  lessons: LessonRow[];
}
// The chosen lesson and all that come after it, on the calendar or in the rule.
async function readRest(env: ApiEnv, id: string): Promise<Rest> {
  const first = await lessonRow(env, id);
  const { seriesId, studentId, startsAt, occurrenceAt } = first;
  if (seriesId === null || studentId === null) throw new Failure("Validation");
  const now = env.now();
  // Google drops every date from there on, so it is never in the past. Round up to the next whole
  // second so UNTIL (which truncates milliseconds) never cuts off a lesson that just began. A
  // lesson that was moved from the past counts through its new time.
  const from = Math.max(Math.ceil(now / 1000) * 1000, Math.min(startsAt, occurrenceAt ?? startsAt));
  const db = openDb(env.DB);
  const [seriesLessons, openRow, student] = await Promise.all([
    selectLessons(db)
      .where(affected(seriesId, now, from))
      .orderBy(asc(lessons.startsAt))
      .all(),
    db
      .select({ open: sql`${unsettled(db, seriesId)}`.mapWith(Number) })
      .from(sql`(SELECT 1)`)
      .get(),
    db
      .select({ name: students.name, email: students.email })
      .from(students)
      .where(eq(students.id, studentId))
      .get(),
  ]);
  if (!student) throw new Error("The student of a series is missing");
  // One that has begun would lose its event, so Ines waits until it is over.
  const isChangeable = seriesLessons.every((each) => each.startsAt > now);
  if (
    (openRow?.open ?? 0) !== 0 ||
    !isChangeable ||
    !seriesLessons.some((lesson) => lesson.id === id)
  )
    throw new Failure("Conflict");
  return { seriesId, studentId, student, from, lessons: seriesLessons };
}

interface Pairing {
  // The lesson that takes each start. The other starts need new lessons.
  lessonAt: Map<number, LessonRow>;
  startOf: Map<string, number>;
  // Lessons that no start is left for.
  dropped: LessonRow[];
}
// Finds a partner for everyone in the shorter list, both in the order of time and with the smallest
// distance in total. Returns positions in the longer one.
function align(short: readonly number[], long: readonly number[]): number[] {
  // For the first few of each: the smallest total, and whether the last of both are partners.
  const rows: { total: number; paired: boolean }[][] = [
    Array.from({ length: long.length + 1 }, () => ({ total: 0, paired: false })),
  ];
  const totalAt = (row: number, column: number) => rows[row]?.[column]?.total ?? Infinity;
  short.forEach((time, index) => {
    const row = [{ total: Infinity, paired: false }];
    rows.push(row);
    long.forEach((other, position) => {
      const together = totalAt(index, position) + Math.abs(time - other);
      const without = totalAt(index + 1, position);
      row.push({ total: Math.min(together, without), paired: together < without });
    });
  });
  const partners: number[] = [];
  let column = long.length;
  for (let row = short.length; row > 0; row -= 1) {
    while (rows[row]?.[column]?.paired === false) column -= 1;
    column -= 1;
    partners.unshift(column);
  }
  return partners;
}

// Whatever keeps its time stays. The others go in order, each to a date near its own.
function pair(seriesLessons: readonly LessonRow[], starts: readonly number[]): Pairing {
  const lessonAt = new Map<number, LessonRow>();
  const startOf = new Map<string, number>();
  const join = (lesson: LessonRow | undefined, start: number | undefined) => {
    if (lesson === undefined || start === undefined) return;
    lessonAt.set(start, lesson);
    startOf.set(lesson.id, start);
  };
  for (const lesson of seriesLessons)
    if (starts.includes(lesson.startsAt)) join(lesson, lesson.startsAt);
  const moving = seriesLessons.filter(({ id }) => !startOf.has(id));
  const open = starts.filter((start) => !lessonAt.has(start));
  const times = moving.map(({ startsAt }) => startsAt);
  if (moving.length <= open.length)
    align(times, open).forEach((position, index) => {
      join(moving[index], open[position]);
    });
  else
    align(open, times).forEach((position, index) => {
      join(moving[position], open[index]);
    });
  return { lessonAt, startOf, dropped: seriesLessons.filter(({ id }) => !startOf.has(id)) };
}

// Whether Ines saw exactly this. Every date that no lesson takes is an added one, so those follow.
const isSeen = (seen: RestChange["lessons"], { lessons: current }: Rest, { startOf }: Pairing) =>
  seen.length === current.length &&
  current.every(({ id, startsAt }) =>
    seen.some(
      (each) =>
        each.id === id && each.startsAt === startsAt && each.becomes === (startOf.get(id) ?? null),
    ),
  );

async function surveyRest(
  env: ApiEnv,
  { timezone }: Academy,
  { studentId, lessons: current }: Rest,
  { lessonAt, dropped }: Pairing,
): Promise<Survey> {
  const returned = dropped.flatMap(({ packageId }) => packageId ?? []);
  const ledger = await openLedger(env, studentId, env.now(), timezone, returned);
  const cover = (startsAt: number): Cover => {
    const lesson = lessonAt.get(startsAt);
    if (!lesson) {
      const { packageId, lacks } = ledger.take(startsAt);
      return { packageId, outstanding: packageId === null, lacks, warnings: [] };
    }
    const { packageId } = lesson;
    const owed = isOutstanding(lesson);
    const stays = { packageId, outstanding: owed, lacks: null, warnings: [] };
    if (lesson.startsAt === startsAt) return stays;
    const warnings: Warning[] = env.now() > freeUntil(lesson) ? ["late"] : [];
    // What was settled by itself takes no lesson from a package.
    if (packageId === null ? !owed : ledger.isValid(packageId, startsAt))
      return { ...stays, warnings };
    const next = ledger.take(startsAt);
    return {
      packageId: next.packageId,
      outstanding: next.packageId === null,
      // One that is outstanding already may stay so.
      lacks: packageId === null ? null : next.lacks,
      warnings,
    };
  };
  // Until Google has the change, lessons that move hold their old times as well. Only the database's
  // rule for one series lets them pass each other, and new lessons aren't under it.
  const old = current.map((lesson) => ({ from: lesson.startsAt, to: lesson.endsAt }));
  const isAdded = (startsAt: number | null) =>
    startsAt === null ? dropped.length === 0 : !lessonAt.has(startsAt);
  return {
    studentId,
    mayOverrule: true,
    cover,
    leaving: (startsAt) => (isAdded(startsAt) ? old : []),
    mayChoose: () => true,
    moving: current.map(({ id }) => id),
    kept: new Set(current.map(({ startsAt }) => startsAt)),
  };
}
const startsIn = ({ starts }: Draft): number[] => starts.filter((start) => start !== null);

export async function planRest(
  env: ApiEnv,
  actor: Me,
  lessonId: string,
  input: SeriesDraft,
): Promise<RestPlan> {
  requireAdmin(actor);
  const rest = await readRest(env, lessonId);
  const draft = readDraft(input);
  const academy = await openAcademy(env);
  const pairing = pair(rest.lessons, startsIn(draft));
  const survey = await surveyRest(env, academy, rest, pairing);
  return {
    lessons: rest.lessons.map(({ id, startsAt, occurrenceAt }) => ({
      id,
      startsAt,
      originalAt: occurrenceAt,
      moved: occurrenceAt !== startsAt,
      becomes: pairing.startOf.get(id) ?? null,
    })),
    dates: await planDates(env, academy, survey, draft),
  };
}

interface Moved {
  id: string;
  startsAt: number;
  endsAt: number;
  packageId: string | null;
}
// Holds the new times. Changes nothing, and so fails, unless the series is still as it was read.
// The database doesn't compare the new times with the lessons of the series that stay, so this does.
// Synchronous so the builder joins a batch instead of executing on await.
const holdMoved = (
  env: ApiEnv,
  db: Db,
  jobId: string,
  { seriesId, from, lessons: current }: Rest,
  moved: readonly Moved[],
) => {
  const now = env.now();
  const movedJson = JSON.stringify(moved);
  const currentJson = JSON.stringify(
    current.map(({ id, startsAt, packageId }) => ({ id, startsAt, packageId })),
  );
  return db.insert(slots).select((qb) =>
    qb
      .select({
        lessonId: sql`value->>'id'`.mapWith(slots.lessonId).as("lesson_id"),
        seriesId: sql`${seriesId}`.mapWith(slots.seriesId).as("series_id"),
        startsAt: sql`value->>'startsAt'`.mapWith(slots.startsAt).as("starts_at"),
        endsAt: sql`value->>'endsAt'`.mapWith(slots.endsAt).as("ends_at"),
        changeId: sql`${jobId}`.mapWith(slots.changeId).as("change_id"),
      })
      .from(sql`json_each(${movedJson})`)
      .where(
        and(
          not(unsettled(db, seriesId)),
          sql`(SELECT count(*) FROM ${lessons} WHERE ${affected(seriesId, now, from)}) = json_array_length(${currentJson})`,
          sql`(SELECT count(*) FROM ${lessons} JOIN json_each(${currentJson}) r ON ${lessons.id} = r.value->>'id'
            WHERE ${affected(seriesId, now, from)}
              AND ${lessons.startsAt} = r.value->>'startsAt'
              AND ${lessons.startsAt} > ${now}
              AND ${lessons.packageId} IS r.value->>'packageId') = json_array_length(${currentJson})`,
          sql`NOT EXISTS (SELECT 1 FROM json_each(${movedJson}) m JOIN ${lessons} ON ${lessons.id} = m.value->>'id'
            WHERE m.value->>'packageId' IS NOT NULL AND (
              NOT EXISTS (SELECT 1 FROM ${packagesTable}
                WHERE ${packagesTable.id} = m.value->>'packageId'
                  AND ${packagesTable.expiresAt} > m.value->>'startsAt')
              OR (${lessons.packageId} IS NULL
                AND EXISTS (SELECT 1 FROM ${settlements}
                  WHERE ${settlements.lessonId} = ${lessons.id}
                    AND ${settlements.voidedAt} IS NULL))))`,
          sql`NOT EXISTS (SELECT 1 FROM ${slots} JOIN json_each(${movedJson}) m
            ON ${slots.startsAt} < m.value->>'endsAt' + ${GAP_MS}
              AND ${slots.endsAt} + ${GAP_MS} > m.value->>'startsAt'
            WHERE ${slots.seriesId} = ${seriesId}
              AND ${slots.lessonId} NOT IN (SELECT value->>'id' FROM json_each(${currentJson})))`,
        ),
      ),
  );
};

interface Outcome {
  moved: Moved[];
  // Those of them that change from one package to another.
  packages: PackageMove[];
  dropped: LessonRow[];
  added: NewLesson[];
}
function outcomeOf({ lessonAt, dropped }: Pairing, dates: readonly NewLesson[]): Outcome {
  const moved = dates.flatMap(({ startsAt, packageId }) => {
    const id = lessonAt.get(startsAt)?.id;
    return id === undefined
      ? []
      : [{ id, startsAt, endsAt: startsAt + lengthOf("lesson"), packageId }];
  });
  return {
    moved,
    packages: moved.flatMap(({ id, startsAt, packageId }) => {
      const from = lessonAt.get(startsAt)?.packageId ?? null;
      return from === packageId ? [] : [{ lessonId: id, from, to: packageId }];
    }),
    dropped,
    added: dates.filter(({ startsAt }) => !lessonAt.has(startsAt)),
  };
}

// Moves the chosen lesson and all later ones of its series. Lessons that get no date are cancelled
// like single ones, and dates without a lesson are booked. Each of the three has jobs of its own.
export async function changeRest(
  env: ApiEnv,
  actor: Me,
  lessonId: string,
  input: RestChange,
  key: string,
): Promise<AdminLesson[]> {
  requireAdmin(actor);
  const request = { actor, action: "lesson.rest", target: lessonId, key, input };
  const changed = await replaySafe(env.DB, request, async () => {
    const rest = await readRest(env, lessonId);
    const { seriesId, studentId, student, from, lessons: current } = rest;
    const draft = readDraft(input);
    const pairing = pair(current, startsIn(draft));
    if (!isSeen(input.lessons, rest, pairing)) throw new Failure("Conflict");
    const isSame = ({ id, startsAt }: LessonRow) => pairing.startOf.get(id) === startsAt;
    if (startsIn(draft).length === current.length && current.every((lesson) => isSame(lesson)))
      throw new Failure("Validation");
    const academy = await openAcademy(env);
    const survey = await surveyRest(env, academy, rest, pairing);
    const checked = await checkDates(env, academy, survey, draft, input.acceptedWarnings);
    const { moved, packages, dropped, added } = outcomeOf(pairing, checked.lessons);

    const restJob = crypto.randomUUID();
    const reason = withDespite(input.reason, checked.warnings);
    const { timezone } = input;
    const { name, email } = student;
    const about = { kind: "lesson", name, email, goals: null, timezone, visitor: false } as const;
    const events = await seriesEvents(
      env,
      { id: lessonId, ...about },
      draft,
      moved.map(({ startsAt }) => startsAt),
      academy.rules.zoomUrl,
    );
    const extra =
      added.length === 0
        ? null
        : await holdLessons(env, {
            academy,
            studentId,
            student,
            lessons: added,
            timezone,
            series: { ...draft, id: seriesId },
            rights: { allowed: ne(students.status, "suspended"), uncovered: true },
            actor,
          });
    const cancelJobs = dropped.map(({ id }) => ({ id, jobId: crypto.randomUUID() }));
    const kept = current.filter((lesson) => isSame(lesson)).map(({ id }) => id);
    const returned = dropped.filter(({ packageId }) => packageId !== null).map(({ id }) => id);
    const db = openDb(env.DB);

    const result = await commitChange(db, {
      ...request,
      reason,
      now: env.now(),
      writes: [
        // A lesson can hold a time only once, so one that keeps its time holds it anew.
        ...(kept.length === 0
          ? []
          : [
              db
                .delete(slots)
                .where(
                  sql`${slots.lessonId} IN (SELECT value FROM json_each(${JSON.stringify(kept)}))`,
                ),
            ]),
        holdMoved(env, db, restJob, rest, moved),
        // Comes before the entries that may need these lessons.
        ...(returned.length === 0 ? [] : [releaseLessons(env, returned, reason, actor.userId)]),
        ...packages.flatMap(({ lessonId: id, to }) =>
          to === null
            ? []
            : [
                creditEntry(env, {
                  packageId: to,
                  kind: "reserve",
                  lessons: -1,
                  reason: "Lesson moved into this package",
                  actor: actor.userId,
                  lessonId: id,
                }),
              ],
        ),
        ...cancelJobs.map(({ id, jobId }) =>
          queueJob(env, jobId, { kind: "cancel", lessonId: id }),
        ),
        ...(extra?.writes ?? []),
        // Leaves out what was just cancelled or added.
        queueJob(env, restJob, { kind: "rest", seriesId, from, events, packages }),
      ],
      cleanup: dropped.map(({ id }) => raisePaidCancellation(env, id, false)),
      result: joinIds([...current.map(({ id }) => id), ...(extra?.ids ?? [])]),
    });
    // Ending the old event removes most dropped dates, which spares the student a message for each.
    await runJobs(env, [
      restJob,
      ...(extra ? [extra.jobId] : []),
      ...cancelJobs.slice(0, CANCELLED_AT_ONCE).map(({ jobId }) => jobId),
    ]);
    return result;
  });
  return adminLessonsOf(env, readIds(changed));
}

interface SeriesChangesOperations {
  readonly planRest: (
    actor: Me,
    lessonId: string,
    input: SeriesDraft,
  ) => Effect.Effect<RestPlan, Failure>;
  readonly changeRest: (
    actor: Me,
    lessonId: string,
    input: RestChange,
    key: string,
  ) => Effect.Effect<AdminLesson[], Failure>;
}
export class SeriesChanges extends Context.Service<SeriesChanges, SeriesChangesOperations>()(
  "academy/SeriesChanges",
) {
  static layer(env: ApiEnv): Layer.Layer<SeriesChanges> {
    return Layer.succeed(SeriesChanges, {
      planRest: (actor, lessonId, input) =>
        named("SeriesChanges.planRest", () => planRest(env, actor, lessonId, input)),
      changeRest: (actor, lessonId, input, key) =>
        named("SeriesChanges.changeRest", () => changeRest(env, actor, lessonId, input, key)),
    });
  }
}
