import type { Range } from "@bubblychinese/contracts";
import type { D1PreparedStatement } from "@cloudflare/workers-types";
import { and, asc, eq, exists, gt, gte, inArray, notExists, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import { raise, settleUnclear } from "../attention";
import { openDb, type Db } from "../db";
import type { ApiEnv } from "../index";
import { report } from "../report";
import { calendarJobs, lessons, slots } from "../schema/lessons";
import { openCalendar } from "./connection";
import { CalendarError, type Calendar, type GoogleEvent } from "./google";
import { failureOf, perform, TooSoon, type Progress, type Work, type Writer } from "./writes";

// Every write to Ines's calendar is one of these. It is committed together with the lessons it is
// about and runs right afterwards. The schedule repeats what is left.
export type Job =
  | { kind: "create"; seriesId: string | null; lessonIds: string[]; events: GoogleEvent[] }
  // With packages, the lesson changes from one to the other and is reserved in both until the move
  // is over. Null is no package, which leaves the lesson outstanding.
  | {
      kind: "move";
      lessonId: string;
      from: Range;
      to: Range;
      packages?: { from: string | null; to: string | null };
    }
  | { kind: "cancel"; lessonId: string }
  // The new slots carry this job's ID as their change_id. queueJob fills in the lessons. Those that
  // change their package are listed, and reserved in both like a lesson that moves alone.
  | {
      kind: "rest";
      seriesId: string;
      from: number;
      events: GoogleEvent[];
      packages?: PackageMove[];
      lessonIds?: string[];
    }
  // Writes the current Zoom link to one event.
  | { kind: "zoom"; eventId: string };
export interface PackageMove {
  lessonId: string;
  from: string | null;
  to: string | null;
}
// waiting: queued for another attempt, or unclear.
type JobResult = "done" | "failed" | "waiting";

const MINUTE = 60_000;
const GIVE_UP_MS = 15 * MINUTE;
const RETRY_MINUTES = [1, 2, 4, 7];
// A write that wasn't answered can still arrive for this long.
const LAND_MS = 2 * MINUTE;
const CHECK_MS = 15 * MINUTE;
const LEASE_MS = 2 * MINUTE;
// No request starts later than this. Each ends within seconds, so a run is over before its lease.
const RUN_MS = MINUTE;
// The free plan allows 50 per run. The rest is left to whatever else the run does.
export const JOB_REQUESTS = 40;
const BATCH = 3;
const START: Progress = { step: "new", landedBy: 0, live: [], undo: null, ended: [] };

// The run used up its requests or time. The job continues in the next one.
class Paused extends Error {}
// Another run has taken over the job, and only that one may write results.
class Superseded extends Error {}

const restLessonId = (db: Db, id: string, seriesId: string) =>
  sql<string | null>`(${db
    .select({ id: lessons.id })
    .from(lessons)
    .innerJoin(slots, eq(slots.lessonId, lessons.id))
    .where(and(eq(lessons.seriesId, seriesId), eq(slots.changeId, id)))
    .orderBy(asc(lessons.startsAt))
    .limit(1)})`;

const zoomLessonId = (db: Db, eventId: string, now: number) =>
  sql<string | null>`(${db
    .select({ id: lessons.id })
    .from(lessons)
    .where(
      and(
        eq(lessons.eventId, eventId),
        inArray(lessons.state, ["holding", "booked"]),
        gt(lessons.endsAt, now),
      ),
    )
    .orderBy(asc(lessons.startsAt))
    .limit(1)})`;

// Ending the old event takes every date from there on, also those moved ahead of it. Dates that
// are dropped were cancelled in the same commit, before this.
const restPayload = (db: Db, id: string, job: Extract<Job, { kind: "rest" }>, now: number) => {
  const cancelJobs = alias(calendarJobs, "c");
  const openCancel = db
    .select({ id: cancelJobs.id })
    .from(cancelJobs)
    .where(
      and(
        eq(cancelJobs.lessonId, lessons.id),
        eq(cancelJobs.kind, "cancel"),
        inArray(cancelJobs.state, ["queued", "unclear"]),
      ),
    );
  const changedSlot = db
    .select({ id: slots.lessonId })
    .from(slots)
    .where(and(eq(slots.lessonId, lessons.id), eq(slots.changeId, id)));
  const affectedIds = db
    .select({ ids: sql<string>`json_group_array(${lessons.id})` })
    .from(lessons)
    .where(
      and(
        eq(lessons.seriesId, job.seriesId),
        eq(lessons.state, "booked"),
        gt(lessons.endsAt, now),
        notExists(openCancel),
        or(
          gte(lessons.occurrenceAt, job.from),
          gte(lessons.startsAt, job.from),
          exists(changedSlot),
        ),
      ),
    );
  return sql<string>`json_set(${JSON.stringify(job)}, '$.lessonIds', json((${affectedIds})))`;
};

// Belongs behind the statements that write the job's lessons and slots.
// Synchronous so the builder joins a batch instead of executing on await.
export function queueJob(env: ApiEnv, id: string, job: Job) {
  const db = openDb(env.DB);
  const now = env.now();
  const lessonIds = job.kind === "create" ? job.lessonIds : "lessonId" in job ? [job.lessonId] : [];
  const starts =
    job.kind === "move"
      ? [job.to.from]
      : job.kind === "rest"
        ? [job.from, ...job.events.map(({ start }) => Date.parse(start?.dateTime ?? ""))]
        : [];
  const lessonId =
    job.kind === "rest"
      ? restLessonId(db, id, job.seriesId)
      : job.kind === "zoom"
        ? zoomLessonId(db, job.eventId, now)
        : (lessonIds[0] ?? null);
  return db.insert(calendarJobs).values({
    id,
    kind: job.kind,
    lessonId,
    seriesId: "seriesId" in job ? job.seriesId : null,
    payload: job.kind === "rest" ? restPayload(db, id, job, now) : JSON.stringify(job),
    nextAttempt: now,
    deadline: sql<number>`(SELECT min(moment) FROM (
      SELECT ${now + GIVE_UP_MS} AS moment
      UNION ALL SELECT value FROM json_each(${JSON.stringify(starts)})
      UNION ALL SELECT ${lessons.startsAt} FROM ${lessons}
        WHERE ${lessons.id} IN (SELECT value FROM json_each(${JSON.stringify(lessonIds)}))
    ) WHERE moment > ${now})`,
    createdAt: now,
  });
}

// Temporary for unmigrated lessonChanges/seriesChanges/tests; remove once they move to batch.ts.
export function legacyQueueJob(env: ApiEnv, id: string, job: Job): D1PreparedStatement {
  const { sql: query, params } = queueJob(env, id, job).toSQL();
  return env.DB.prepare(query).bind(...params);
}

// Queues one Zoom-link update per distinct upcoming event, so lessons sharing a repeating event
// share a single job. Synchronous so the builder joins a batch instead of executing on await.
export function queueZoomJobs(env: ApiEnv) {
  const db = openDb(env.DB);
  const now = env.now();
  const firstLesson = alias(lessons, "first_lesson");
  const events = db
    .selectDistinct({ eventId: lessons.eventId })
    .from(lessons)
    .where(and(inArray(lessons.state, ["holding", "booked"]), gt(lessons.endsAt, now)))
    .as("e");
  return db.insert(calendarJobs).select((qb) =>
    qb
      .select({
        id: sql<string>`lower(hex(randomblob(16)))`.as("id"),
        kind: sql<"zoom">`'zoom'`.as("kind"),
        lessonId: sql<string | null>`(${qb
          .select({ id: firstLesson.id })
          .from(firstLesson)
          .where(
            and(
              eq(firstLesson.eventId, events.eventId),
              inArray(firstLesson.state, ["holding", "booked"]),
              gt(firstLesson.endsAt, now),
            ),
          )
          .orderBy(asc(firstLesson.startsAt))
          .limit(1)})`.as("lesson_id"),
        seriesId: sql<string | null>`NULL`.as("series_id"),
        payload: sql<string>`json_object('kind','zoom','eventId',${events.eventId})`.as("payload"),
        state: sql<"queued">`'queued'`.as("state"),
        retries: sql<number>`0`.as("retries"),
        nextAttempt: sql<number>`${now}`.as("next_attempt"),
        leaseId: sql<string | null>`NULL`.as("lease_id"),
        leaseUntil: sql<number | null>`NULL`.as("lease_until"),
        deadline: sql<number>`${now + GIVE_UP_MS}`.as("deadline"),
        createdAt: sql<number>`${now}`.as("created_at"),
      })
      .from(events),
  );
}

interface Row {
  lessonId: string | null;
  payload: string;
  state: "queued" | "unclear";
  retries: number;
  deadline: number;
}
// Its next turn comes when the lease ends, so a job that breaks every time goes behind the others.
const claim = (env: ApiEnv, id: string, lease: string) =>
  env.DB.prepare(
    `UPDATE calendar_jobs SET lease_id=?1,lease_until=?2,next_attempt=?2
     WHERE id=?3 AND state IN ('queued','unclear') AND next_attempt<=?4
       AND (lease_until IS NULL OR lease_until<=?4)
     RETURNING lesson_id AS lessonId,payload,state,retries,deadline`,
  )
    .bind(lease, env.now() + LEASE_MS, id, env.now())
    .first<Row>();

async function resultOf(env: ApiEnv, id: string): Promise<JobResult> {
  const state = await env.DB.prepare("SELECT state FROM calendar_jobs WHERE id=?")
    .bind(id)
    .first<string>("state");
  return state === "done" || state === "failed" ? state : "waiting";
}

interface Session {
  calendar: () => Promise<Calendar | null>;
  // Counts one request, or ends the run.
  spend: () => void;
  over: () => boolean;
}
function newSession(env: ApiEnv, requestBudget = JOB_REQUESTS): Session {
  const until = env.now() + RUN_MS;
  let left = requestBudget;
  let opened: Promise<Calendar | null> | undefined;
  const over = () => left === 0 || env.now() >= until;
  return {
    over,
    calendar: () => (opened ??= openCalendar(env)),
    spend: () => {
      if (over()) throw new Paused("Calendar run used up");
      left -= 1;
    },
  };
}

// Counts every request before it is sent.
const counted = (calendar: Calendar, spend: () => void): Writer => ({
  authorize: () => {
    spend();
    return calendar.authorize();
  },
  get: (eventId) => {
    spend();
    return calendar.get(eventId);
  },
  create: (event) => {
    spend();
    return calendar.create(event);
  },
  change: (eventId, patch) => {
    spend();
    return calendar.change(eventId, patch);
  },
  cancel: (eventId) => {
    spend();
    return calendar.cancel(eventId);
  },
});

const UNCLEAR: Record<Job["kind"], string> = {
  create: "It isn't clear whether Google Calendar has this booking. Its time stays blocked.",
  move: "It isn't clear whether Google Calendar has the new time. Both times stay blocked.",
  cancel: "Google Calendar hasn't confirmed this cancellation. The event may still be there.",
  rest: "It isn't clear whether Google Calendar has all new times. Old and new ones stay blocked.",
  zoom: "It isn't clear whether Google Calendar has the new Zoom link for this event.",
};

interface Verdict {
  state: "queued" | "unclear" | "done" | "failed";
  nextAttempt: number;
  retries: number;
  writes: D1PreparedStatement[];
}

async function attempt(env: ApiEnv, id: string, session: Session): Promise<JobResult> {
  const lease = crypto.randomUUID();
  const row = await claim(env, id, lease);
  if (!row) return resultOf(env, id);
  // Only this file writes it.
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  const job = JSON.parse(row.payload) as Job & { progress?: Progress };
  const progress = job.progress ?? structuredClone(START);
  const expired = env.now() >= row.deadline;
  let announced = false;

  // Does all or, if the lease is gone, nothing.
  const save = async ({ state, nextAttempt, retries, writes }: Verdict): Promise<JobResult> => {
    const over = state === "done" || state === "failed";
    const closes = state === "done" && job.kind === "zoom" ? job.eventId : null;
    try {
      await env.DB.batch([
        env.DB.prepare(
          `INSERT INTO write_guard (affected)
           SELECT count(*) FROM calendar_jobs WHERE id=? AND lease_id=?`,
        ).bind(id, lease),
        env.DB.prepare("DELETE FROM write_guard"),
        ...writes,
        // What was sent can hold a visitor's link, so it goes once nobody needs it.
        env.DB.prepare(
          `UPDATE calendar_jobs SET state=?2,next_attempt=?3,retries=?4,
             payload=iif(?5,'{}',json_set(payload,'$.progress',json(?6))),
             lease_id=NULL,lease_until=NULL WHERE id=?1`,
        ).bind(id, state, nextAttempt, retries, over ? 1 : 0, JSON.stringify(progress)),
        ...(over && (row.state === "unclear" || closes !== null)
          ? [settleUnclear(env, row.lessonId, closes)]
          : []),
      ]);
    } catch (error) {
      if (error instanceof Error && error.message.includes("write_matched"))
        throw new Superseded("Another run has this job");
      throw error;
    }
    return over ? state : "waiting";
  };
  const finish = (writes: D1PreparedStatement[] | null) =>
    save({
      state: writes ? "done" : "failed",
      nextAttempt: env.now(),
      retries: row.retries,
      writes: writes ?? failureOf(env, id, job, row.lessonId),
    });
  const unclear = (nextAttempt: number) =>
    save({
      state: "unclear",
      nextAttempt,
      retries: row.retries,
      writes: [raise(env, "unclear-event", row.lessonId, UNCLEAR[job.kind])],
    });
  // Goes on in the next run, behind jobs that have waited longer.
  const pause = () =>
    expired
      ? unclear(env.now())
      : save({ state: "queued", nextAttempt: env.now(), retries: row.retries, writes: [] });
  const postpone = (error: unknown) => {
    if (announced) progress.landedBy = env.now() + LAND_MS;
    // Waiting doesn't help a refused cancellation, but it stays what was decided.
    const stuck =
      job.kind === "cancel" && error instanceof CalendarError && error.kind === "refused";
    if (expired || stuck) return unclear(env.now() + CHECK_MS);
    const later = env.now() + (RETRY_MINUTES[row.retries] ?? Infinity) * MINUTE;
    return save({
      state: "queued",
      // The attempt at the deadline decides, so what was sent has to have arrived by then.
      nextAttempt: later < row.deadline ? later : Math.max(row.deadline, progress.landedBy),
      retries: row.retries + 1,
      writes: [],
    });
  };

  const work = async (): Promise<D1PreparedStatement[] | null> => {
    // Google never heard of it, so there is nothing to look up.
    if (expired && progress.step === "new" && job.kind !== "cancel" && job.kind !== "zoom")
      return null;
    const calendar = await session.calendar();
    if (!calendar) throw new CalendarError("disconnected", "not_connected");
    const store = async (stored: Progress) => {
      const kept = await env.DB.prepare(
        `UPDATE calendar_jobs SET payload=json_set(payload,'$.progress',json(?))
         WHERE id=? AND lease_id=? RETURNING id`,
      )
        .bind(JSON.stringify(stored), id, lease)
        .first();
      if (!kept) throw new Superseded("Another run has this job");
    };
    const state: Work = {
      env,
      jobId: id,
      calendar: counted(calendar, session.spend),
      expired,
      progress,
      announce: async () => {
        if (announced) return;
        if (progress.step === "new") progress.step = "sent";
        // If this run dies, its last write can be as late as this.
        await store({ ...progress, landedBy: env.now() + RUN_MS + LAND_MS });
        announced = true;
      },
      remember: async (change) => {
        Object.assign(progress, change);
        await store(progress);
      },
    };
    await state.calendar.authorize();
    return perform(state, job);
  };

  let outcome: D1PreparedStatement[] | null;
  try {
    outcome = await work();
  } catch (error) {
    if (error instanceof Superseded) throw error;
    // Every write of this run was answered, so what landedBy says still holds.
    if (error instanceof Paused) return pause();
    if (error instanceof TooSoon)
      return save({
        state: row.state,
        nextAttempt: progress.landedBy,
        retries: row.retries,
        writes: [],
      });
    report("calendar job " + id, error);
    return postpone(error);
  }
  return finish(outcome);
}

async function run(env: ApiEnv, id: string, session: Session): Promise<JobResult> {
  try {
    return await attempt(env, id, session);
  } catch (error) {
    if (error instanceof Superseded) return resultOf(env, id);
    // The lease ends by itself, and a later run tries again.
    report("calendar job " + id, error);
    return "waiting";
  }
}

// Safe to repeat. A job that is over, or in the hands of another run, only answers its state.
export const runJob = (env: ApiEnv, id: string): Promise<JobResult> =>
  run(env, id, newSession(env));

// One after another, because they share the run's requests. Whoever is left waits for the next one.
export async function runJobs(
  env: ApiEnv,
  ids: readonly string[],
  requestBudget = JOB_REQUESTS,
): Promise<void> {
  const session = newSession(env, requestBudget);
  for (const id of ids) {
    if (session.over()) return;
    // oxlint-disable-next-line no-await-in-loop
    await run(env, id, session);
  }
}

export async function runDueJobs(env: ApiEnv, requestBudget = JOB_REQUESTS): Promise<void> {
  const now = env.now();
  const { results } = await env.DB.prepare(
    `SELECT id FROM calendar_jobs WHERE state IN ('queued','unclear') AND next_attempt<=?1
       AND (lease_until IS NULL OR lease_until<=?1) ORDER BY next_attempt LIMIT ?2`,
  )
    .bind(now, BATCH)
    .all<{ id: string }>();
  await runJobs(
    env,
    results.map(({ id }) => id),
    requestBudget,
  );
}
