import {
  LESSON_MINUTES,
  MAX_TIMES_MS,
  type Booking,
  type BookingTerms,
  type Lesson,
  type LessonKind,
  type Me,
  type Range,
} from "@bubblychinese/contracts";
import type { D1PreparedStatement } from "@cloudflare/workers-types";
import { isTimezone } from "./academyTime";
import { lessonEvent, newEventId } from "./calendar/events";
import { queueJob, runJob } from "./calendar/jobs";
import { memberId } from "./directory";
import { Failure } from "./failure";
import { freeTimes, lastStart, openAcademy, requireFree, type Academy } from "./freeTimes";
import type { ApiEnv } from "./index";
import { limit } from "./limits";
import { commitChange, replaySafe, type Change } from "./operations";
import { choosePackage, creditEntry, packagesOn } from "./packages";
import { readRules } from "./rules";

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
  settlement: "package" | "payment" | "waiver" | null;
}
// Takes the lesson as l.
export const LESSON_FIELDS = `l.id,l.kind,l.starts_at AS startsAt,l.ends_at AS endsAt,l.timezone,l.state,
  l.outcome,l.series_id AS seriesId,l.student_id AS studentId,l.package_id AS packageId,
  l.cutoff_hours AS cutoffHours,
  (SELECT kind FROM settlements WHERE lesson_id=l.id) AS settlement,
  (SELECT kind FROM calendar_jobs WHERE lesson_id=l.id AND kind IN ('move','cancel')
     AND state IN ('queued','unclear')) AS changing`;
const SELECT = `SELECT ${LESSON_FIELDS} FROM lessons l`;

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
  return { needsPackage: enforceCredits !== 0, timezone, lastStart: lastStart(env, rules) };
}

interface Hold {
  id: string;
  studentId: string;
  startsAt: number;
  endsAt: number;
  timezone: string;
  cutoffHours: number;
  // Null leaves the lesson outstanding, for students who may book without one.
  packageId: string | null;
  eventId: string;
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
       event_id,created_at)
     SELECT ?1,'lesson',s.id,?3,?4,?5,?6,?7,?8,?9 FROM students s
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
  ),
  // A trigger refuses it next to another one.
  env.DB.prepare("INSERT INTO slots (lesson_id,starts_at,ends_at) VALUES (?,?,?)").bind(
    hold.id,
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

// The only start of a booking. Weekly rules aren't possible yet.
export function singleStart({ timezone, weekly, starts }: Booking): number {
  const [startsAt] = starts;
  if (weekly !== null || startsAt === undefined || starts.length > 1 || !isTimezone(timezone))
    throw new Failure("Validation");
  return startsAt;
}

interface Reservation {
  // The request, with the student as its target.
  request: Pick<Change, "actor" | "action" | "target" | "key" | "input">;
  academy: Academy;
  student: Pick<Student, "name" | "email">;
  startsAt: number;
  timezone: string;
  packageId: string | null;
  rights: BookingRights;
  reason: string;
}
// Holds the time and the lesson, then writes the event. Returns the lesson's ID.
export async function reserveLesson(env: ApiEnv, reservation: Reservation): Promise<string> {
  const { request, academy, student, startsAt, timezone, packageId, rights, reason } = reservation;
  const [id, eventId, jobId] = [crypto.randomUUID(), newEventId(), crypto.randomUUID()];
  const endsAt = startsAt + LESSON_MINUTES.lesson * 60_000;
  const { zoomUrl, cutoffHours } = academy.rules;
  const { name, email } = student;
  const event = await lessonEvent(
    env,
    eventId,
    { id, kind: "lesson", name, email, goals: null, startsAt, endsAt, timezone, visitor: false },
    zoomUrl,
  );
  const result = await commitChange(env.DB, {
    ...request,
    reason,
    now: env.now(),
    writes: [
      ...holdLesson(env, {
        id,
        studentId: request.target,
        startsAt,
        endsAt,
        timezone,
        cutoffHours,
        packageId,
        eventId,
        actor: request.actor.userId,
        rights,
      }),
      queueJob(env, jobId, { kind: "create", seriesId: null, lessonIds: [id], events: [event] }),
    ],
    result: id,
  });
  await runJob(env, jobId);
  return result;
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
    const startsAt = singleStart(input);
    const academy = await openAcademy(env);
    await requireFree(env, academy, "lesson", startsAt);
    const covering = await packagesOn(env, studentId, startsAt, academy.timezone);
    return reserveLesson(env, {
      request,
      academy,
      student,
      startsAt,
      timezone: input.timezone,
      packageId: choosePackage(covering, student.enforceCredits === 0),
      rights: { allowed: "s.status='active'", uncovered: "s.enforce_credits=0" },
      reason: "Booked by the student",
    });
  });
  return readLessons(env, [booked]);
}
