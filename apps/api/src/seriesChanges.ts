import {
  GAP_MS,
  type AdminLesson,
  type Me,
  type RestChange,
  type RestPlan,
  type SeriesDraft,
  type Warning,
} from "@bubblychinese/contracts";
import type { D1PreparedStatement } from "@cloudflare/workers-types";
import { ne } from "drizzle-orm";
import { adminLessonsOf, withDespite } from "./adminLessons";
import { raisePaidCancellation } from "./attention";
import { seriesEvents } from "./calendar/events";
import { legacyQueueJob as queueJob, runJobs, type PackageMove } from "./calendar/jobs";
import { requireAdmin } from "./directory";
import { Failure } from "./failure";
import { lengthOf, openAcademy, type Academy } from "./freeTimes";
import type { ApiEnv } from "./index";
import {
  freeUntil,
  isOutstanding,
  joinIds,
  legacyHoldLessons as holdLessons,
  lessonRow,
  readIds,
  type LessonRow,
} from "./lessons";
import { commitChange, replaySafe } from "./operations";
import {
  legacyCreditEntry as creditEntry,
  legacyReleaseLessons as releaseLessons,
  openLedger,
} from "./packages";
import { students } from "./schema/academy";
import {
  checkDates,
  planDates,
  readDraft,
  type Cover,
  type Draft,
  type NewLesson,
  type Survey,
} from "./series";

// Temporary for Commit 1; removed when seriesChanges moves to Drizzle in Commit 2.
const SELECT = `SELECT l.id,l.kind,l.starts_at AS startsAt,l.ends_at AS endsAt,l.timezone,l.state,
  l.outcome,l.series_id AS seriesId,l.student_id AS studentId,l.package_id AS packageId,
  l.cutoff_hours AS cutoffHours,l.occurrence_at AS occurrenceAt,
  (SELECT kind FROM settlements WHERE lesson_id=l.id AND voided_at IS NULL) AS settlement,
  coalesce((SELECT kind FROM calendar_jobs WHERE lesson_id=l.id AND kind IN ('move','cancel')
     AND state IN ('queued','unclear')),
   (SELECT 'move' FROM calendar_jobs j JOIN slots s ON s.lesson_id=l.id AND s.change_id=j.id
     WHERE j.series_id=l.series_id AND j.kind='rest' AND j.state IN ('queued','unclear')
       AND l.state='booked')) AS changing FROM lessons l`;

// Takes the lesson as l: ?1 is the series, ?2 now and ?3 the first date to replace. queueJob finds
// the same lessons, because Google drops all of them with the old event.
const AFFECTED = `l.series_id=?1 AND l.state='booked' AND l.ends_at>?2
  AND (l.occurrence_at>=?3 OR l.starts_at>=?3)`;
// Google hasn't confirmed everything about the series (?1) yet.
const UNSETTLED = `EXISTS (SELECT 1 FROM calendar_jobs j WHERE j.state IN ('queued','unclear')
  AND j.kind IN ('create','move','cancel','rest')
  AND (j.series_id=?1 OR j.lesson_id IN (SELECT id FROM lessons WHERE series_id=?1)))`;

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
  // Google drops every date from there on, so it is never in the past. Round up to the next whole
  // second so UNTIL (which truncates milliseconds) never cuts off a lesson that just began. A
  // lesson that was moved from the past counts through its new time.
  const from = Math.max(
    Math.ceil(env.now() / 1000) * 1000,
    Math.min(startsAt, occurrenceAt ?? startsAt),
  );
  const [{ results: lessons }, open, student] = await Promise.all([
    env.DB.prepare(`${SELECT} WHERE ${AFFECTED} ORDER BY l.starts_at`)
      .bind(seriesId, env.now(), from)
      .all<LessonRow>(),
    env.DB.prepare(`SELECT ${UNSETTLED} AS open`).bind(seriesId).first<number>("open"),
    env.DB.prepare("SELECT name,email FROM students WHERE id=?")
      .bind(studentId)
      .first<Rest["student"]>(),
  ]);
  if (!student) throw new Error("The student of a series is missing");
  // One that has begun would lose its event, so Ines waits until it is over.
  const isChangeable = lessons.every((each) => each.startsAt > env.now());
  if (open !== 0 || !isChangeable || !lessons.some((lesson) => lesson.id === id))
    throw new Failure("Conflict");
  return { seriesId, studentId, student, from, lessons };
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
function pair(lessons: readonly LessonRow[], starts: readonly number[]): Pairing {
  const lessonAt = new Map<number, LessonRow>();
  const startOf = new Map<string, number>();
  const join = (lesson: LessonRow | undefined, start: number | undefined) => {
    if (lesson === undefined || start === undefined) return;
    lessonAt.set(start, lesson);
    startOf.set(lesson.id, start);
  };
  for (const lesson of lessons) if (starts.includes(lesson.startsAt)) join(lesson, lesson.startsAt);
  const moving = lessons.filter(({ id }) => !startOf.has(id));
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
  return { lessonAt, startOf, dropped: lessons.filter(({ id }) => !startOf.has(id)) };
}

// Whether Ines saw exactly this. Every date that no lesson takes is an added one, so those follow.
const isSeen = (seen: RestChange["lessons"], { lessons }: Rest, { startOf }: Pairing): boolean =>
  seen.length === lessons.length &&
  lessons.every(({ id, startsAt }) =>
    seen.some(
      (each) =>
        each.id === id && each.startsAt === startsAt && each.becomes === (startOf.get(id) ?? null),
    ),
  );

async function surveyRest(
  env: ApiEnv,
  { timezone }: Academy,
  { studentId, lessons }: Rest,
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
  const old = lessons.map((lesson) => ({ from: lesson.startsAt, to: lesson.endsAt }));
  const isAdded = (startsAt: number | null) =>
    startsAt === null ? dropped.length === 0 : !lessonAt.has(startsAt);
  return {
    studentId,
    mayOverrule: true,
    cover,
    leaving: (startsAt) => (isAdded(startsAt) ? old : []),
    mayChoose: () => true,
    moving: lessons.map(({ id }) => id),
    kept: new Set(lessons.map(({ startsAt }) => startsAt)),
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
const holdMoved = (
  env: ApiEnv,
  jobId: string,
  { seriesId, from, lessons }: Rest,
  moved: readonly Moved[],
): D1PreparedStatement =>
  env.DB.prepare(
    `INSERT INTO slots (lesson_id,series_id,starts_at,ends_at,change_id)
     SELECT value->>'id',?1,value->>'startsAt',value->>'endsAt',?4 FROM json_each(?5)
     WHERE NOT ${UNSETTLED}
       AND (SELECT count(*) FROM lessons l WHERE ${AFFECTED})=json_array_length(?6)
       AND (SELECT count(*) FROM lessons l JOIN json_each(?6) r ON l.id=r.value->>'id'
         WHERE ${AFFECTED} AND l.starts_at=r.value->>'startsAt' AND l.starts_at>?2
           AND l.package_id IS r.value->>'packageId')=json_array_length(?6)
       AND NOT EXISTS (SELECT 1 FROM json_each(?5) m JOIN lessons l ON l.id=m.value->>'id'
         WHERE m.value->>'packageId' IS NOT NULL AND (
           NOT EXISTS (SELECT 1 FROM packages
             WHERE id=m.value->>'packageId' AND expires_at>m.value->>'startsAt')
           OR (l.package_id IS NULL
             AND EXISTS (SELECT 1 FROM settlements WHERE lesson_id=l.id AND voided_at IS NULL))))
       AND NOT EXISTS (SELECT 1 FROM slots s JOIN json_each(?5) m
         ON s.starts_at<m.value->>'endsAt'+?7 AND s.ends_at+?7>m.value->>'startsAt'
         WHERE s.series_id=?1 AND s.lesson_id NOT IN (SELECT value->>'id' FROM json_each(?6)))`,
  ).bind(
    seriesId,
    env.now(),
    from,
    jobId,
    JSON.stringify(moved),
    JSON.stringify(lessons.map(({ id, startsAt, packageId }) => ({ id, startsAt, packageId }))),
    GAP_MS,
  );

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
    const { seriesId, studentId, student, from, lessons } = rest;
    const draft = readDraft(input);
    const pairing = pair(lessons, startsIn(draft));
    if (!isSeen(input.lessons, rest, pairing)) throw new Failure("Conflict");
    const isSame = ({ id, startsAt }: LessonRow) => pairing.startOf.get(id) === startsAt;
    if (startsIn(draft).length === lessons.length && lessons.every((lesson) => isSame(lesson)))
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
    const kept = lessons.filter((lesson) => isSame(lesson)).map(({ id }) => id);
    const returned = dropped.filter(({ packageId }) => packageId !== null).map(({ id }) => id);

    const result = await commitChange(env.DB, {
      ...request,
      reason,
      now: env.now(),
      writes: [
        // A lesson can hold a time only once, so one that keeps its time holds it anew.
        ...(kept.length === 0
          ? []
          : [
              env.DB.prepare(
                "DELETE FROM slots WHERE lesson_id IN (SELECT value FROM json_each(?))",
              ).bind(JSON.stringify(kept)),
            ]),
        holdMoved(env, restJob, rest, moved),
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
      result: joinIds([...lessons.map(({ id }) => id), ...(extra?.ids ?? [])]),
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
