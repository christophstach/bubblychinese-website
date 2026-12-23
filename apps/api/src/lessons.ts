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
import { freeTimes, lastStart, openAcademy, requireFree } from "./freeTimes";
import type { ApiEnv } from "./index";
import { limit } from "./limits";
import { commitChange, replaySafe } from "./operations";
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
  settled: number;
}
const SELECT = `SELECT l.id,l.kind,l.starts_at AS startsAt,l.ends_at AS endsAt,l.timezone,l.state,
  l.outcome,l.series_id AS seriesId,l.student_id AS studentId,l.package_id AS packageId,
  l.cutoff_hours AS cutoffHours,
  EXISTS (SELECT 1 FROM settlements WHERE lesson_id=l.id) AS settled,
  (SELECT kind FROM calendar_jobs WHERE lesson_id=l.id AND kind IN ('move','cancel')
     AND state IN ('queued','unclear')) AS changing
  FROM lessons l`;

export const freeUntil = ({ startsAt, cutoffHours }: LessonRow): number =>
  startsAt - cutoffHours * HOUR_MS;

// A lesson that was given back in time costs nothing, so nothing is owed for it.
export const isOutstanding = ({ kind, packageId, settled, state, outcome, changing }: LessonRow) =>
  kind === "lesson" &&
  packageId === null &&
  settled === 0 &&
  (outcome === "late" || ((state === "holding" || state === "booked") && changing !== "cancel"));

async function show(env: ApiEnv, rows: readonly LessonRow[]): Promise<Lesson[]> {
  const { zoomUrl } = await readRules(env);
  return rows.map((row) => ({
    id: row.id,
    kind: row.kind,
    startsAt: row.startsAt,
    endsAt: row.endsAt,
    timezone: row.timezone,
    state: row.state,
    outcome: row.outcome,
    changing: row.changing,
    seriesId: row.seriesId,
    outstanding: isOutstanding(row),
    freeUntil: freeUntil(row),
    zoomUrl: row.state === "booked" && row.endsAt > env.now() && zoomUrl !== "" ? zoomUrl : null,
  }));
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

export async function ownLesson(env: ApiEnv, actor: Me, id: string): Promise<LessonRow> {
  const row = await env.DB.prepare(SELECT + " WHERE l.id=? AND l.student_id=?")
    .bind(id, memberId(actor))
    .first<LessonRow>();
  if (!row) throw new Failure("NotFound");
  return row;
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
  { kind, from, to, moving }: Range & { kind: LessonKind; moving?: string },
): Promise<Range[]> {
  memberId(actor);
  if (from > to || to - from > MAX_TIMES_MS) throw new Failure("Validation");
  if (moving !== undefined && (await ownLesson(env, actor, moving)).kind !== kind)
    throw new Failure("Validation");
  return freeTimes(env, kind, { from, to }, moving);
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
}
// Changes nothing, and so fails, if the student or the package has changed since they were read.
const holdLesson = (env: ApiEnv, hold: Hold): D1PreparedStatement[] => [
  env.DB.prepare(
    `INSERT INTO lessons (id,kind,student_id,starts_at,ends_at,timezone,cutoff_hours,package_id,
       event_id,created_at)
     SELECT ?1,'lesson',s.id,?3,?4,?5,?6,?7,?8,?9 FROM students s
     WHERE s.id=?2 AND s.status='active' AND iif(?7 IS NULL,s.enforce_credits=0,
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
    const { timezone, weekly, starts } = input;
    const [startsAt] = starts;
    if (weekly !== null || startsAt === undefined || starts.length > 1 || !isTimezone(timezone))
      throw new Failure("Validation");
    const academy = await openAcademy(env);
    await requireFree(env, academy, "lesson", startsAt);
    const covering = await packagesOn(env, studentId, startsAt, academy.timezone);
    const packageId = choosePackage(covering, student.enforceCredits === 0);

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
      reason: "Booked by the student",
      now: env.now(),
      writes: [
        ...holdLesson(env, {
          id,
          studentId,
          startsAt,
          endsAt,
          timezone,
          cutoffHours,
          packageId,
          eventId,
          actor: actor.userId,
        }),
        queueJob(env, jobId, { kind: "create", seriesId: null, lessonIds: [id], events: [event] }),
      ],
      result: id,
    });
    await runJob(env, jobId);
    return result;
  });
  return readLessons(env, [booked]);
}
