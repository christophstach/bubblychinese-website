import {
  and,
  asc,
  eq,
  exists,
  gt,
  gte,
  inArray,
  isNull,
  lte,
  notExists,
  or,
  sql,
} from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import { raise, settleUnclear } from "../attention";
import type { Write } from "../batch";
import { openDb, type Db } from "../db";
import type { ApiEnv } from "../index";
import { reportNow, tagOf } from "../report";
import { writeGuard } from "../schema/academy";
import { calendarJobs, lessons, slots } from "../schema/lessons";
import type { Zoom } from "../zoom/client";
import { ZoomError } from "../zoom/client";
import { openZoom, type LinkedZoom } from "../zoom/connection";
import { ensureLink } from "../zoom/rooms";
import { openCalendar } from "./connection";
import { CalendarError, type Calendar } from "./google";
import { decodeJob, type Job, type Progress } from "./payload";
import { failureOf, perform, TooSoon, type Work, type Writer } from "./writes";

export type { Job, PackageMove } from "./payload";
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
  sql`(${db
    .select({ id: lessons.id })
    .from(lessons)
    .innerJoin(slots, eq(slots.lessonId, lessons.id))
    .where(and(eq(lessons.seriesId, seriesId), eq(slots.changeId, id)))
    .orderBy(asc(lessons.startsAt))
    .limit(1)})`.mapWith(calendarJobs.lessonId);

const zoomLessonId = (db: Db, eventId: string, now: number) =>
  sql`(${db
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
    .limit(1)})`.mapWith(calendarJobs.lessonId);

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
    .select({ ids: sql`json_group_array(${lessons.id})`.mapWith(String) })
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
  return sql`json_set(${JSON.stringify(job)}, '$.lessonIds', json((${affectedIds})))`.mapWith(
    calendarJobs.payload,
  );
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
    deadline: sql`(SELECT min(moment) FROM (
      SELECT ${now + GIVE_UP_MS} AS moment
      UNION ALL SELECT value FROM json_each(${JSON.stringify(starts)})
      UNION ALL SELECT ${lessons.startsAt} FROM ${lessons}
        WHERE ${lessons.id} IN (SELECT value FROM json_each(${JSON.stringify(lessonIds)}))
    ) WHERE moment > ${now})`.mapWith(calendarJobs.deadline),
    createdAt: now,
  });
}

// Queues one update of the Zoom link per distinct upcoming event, so lessons sharing a repeating event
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
        id: sql`lower(hex(randomblob(16)))`.mapWith(calendarJobs.id).as("id"),
        kind: sql`'zoom'`.mapWith(calendarJobs.kind).as("kind"),
        lessonId: sql`(${qb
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
          .limit(1)})`
          .mapWith(calendarJobs.lessonId)
          .as("lesson_id"),
        seriesId: sql`NULL`.mapWith(calendarJobs.seriesId).as("series_id"),
        payload: sql`json_object('kind','zoom','eventId',${events.eventId})`
          .mapWith(calendarJobs.payload)
          .as("payload"),
        state: sql`'queued'`.mapWith(calendarJobs.state).as("state"),
        retries: sql`0`.mapWith(calendarJobs.retries).as("retries"),
        nextAttempt: sql`${now}`.mapWith(calendarJobs.nextAttempt).as("next_attempt"),
        leaseId: sql`NULL`.mapWith(calendarJobs.leaseId).as("lease_id"),
        leaseUntil: sql`NULL`.mapWith(calendarJobs.leaseUntil).as("lease_until"),
        deadline: sql`${now + GIVE_UP_MS}`.mapWith(calendarJobs.deadline).as("deadline"),
        createdAt: sql`${now}`.mapWith(calendarJobs.createdAt).as("created_at"),
      })
      .from(events),
  );
}

// Its next turn comes when the lease ends, so a job that breaks every time goes behind the others.
const claim = (env: ApiEnv, id: string, lease: string) => {
  const now = env.now();
  const leaseUntil = now + LEASE_MS;
  return openDb(env.DB)
    .update(calendarJobs)
    .set({ leaseId: lease, leaseUntil, nextAttempt: leaseUntil })
    .where(
      and(
        eq(calendarJobs.id, id),
        inArray(calendarJobs.state, ["queued", "unclear"]),
        lte(calendarJobs.nextAttempt, now),
        or(isNull(calendarJobs.leaseUntil), lte(calendarJobs.leaseUntil, now)),
      ),
    )
    .returning({
      lessonId: calendarJobs.lessonId,
      payload: calendarJobs.payload,
      state: calendarJobs.state,
      retries: calendarJobs.retries,
      deadline: calendarJobs.deadline,
    })
    .get();
};

async function resultOf(env: ApiEnv, id: string): Promise<JobResult> {
  const row = await openDb(env.DB)
    .select({ state: calendarJobs.state })
    .from(calendarJobs)
    .where(eq(calendarJobs.id, id))
    .get();
  return row?.state === "done" || row?.state === "failed" ? row.state : "waiting";
}

// Drizzle and D1 may each wrap the error that SQLite reported.
function isWriteGuardFailure(error: unknown): boolean {
  return (
    error instanceof Error &&
    (error.message.includes("write_matched") || isWriteGuardFailure(error.cause))
  );
}

interface Session {
  calendar: () => Promise<Calendar | null>;
  zoom: () => Promise<LinkedZoom>;
  // Counts one request, or ends the run.
  spend: () => void;
  over: () => boolean;
}
function newSession(env: ApiEnv, requestBudget = JOB_REQUESTS): Session {
  const until = env.now() + RUN_MS;
  let left = requestBudget;
  let opened: Promise<Calendar | null> | undefined;
  let linked: Promise<LinkedZoom> | undefined;
  const over = () => left === 0 || env.now() >= until;
  const spend = () => {
    if (over()) throw new Paused("Calendar run used up");
    left -= 1;
  };
  const openCounted = async (): Promise<LinkedZoom> => {
    const { zoom, ...choice } = await openZoom(env);
    return { ...choice, zoom: zoom && countedZoom(zoom, spend) };
  };
  return {
    over,
    calendar: () => (opened ??= openCalendar(env)),
    zoom: () => (linked ??= openCounted()),
    spend,
  };
}

// The same for Zoom. The first call also asks for access, which is a request of its own.
function countedZoom(zoom: Zoom, spend: () => void): Zoom {
  let authorized = false;
  const authorize = async () => {
    if (authorized) return;
    spend();
    await zoom.authorize();
    authorized = true;
  };
  return {
    authorize,
    create: async (kind) => {
      await authorize();
      spend();
      return zoom.create(kind);
    },
    remove: async (meetingId) => {
      await authorize();
      spend();
      return zoom.remove(meetingId);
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
  writes: Write[];
}

async function attempt(env: ApiEnv, id: string, session: Session): Promise<JobResult> {
  const db = openDb(env.DB);
  const lease = crypto.randomUUID();
  const row = await claim(env, id, lease);
  if (!row) return resultOf(env, id);
  const job = decodeJob(row.payload);
  const progress: Progress = job.progress ?? structuredClone(START);
  const expired = env.now() >= row.deadline;
  let announced = false;

  // Does all or, if the lease is gone, nothing.
  const save = async ({ state, nextAttempt, retries, writes }: Verdict): Promise<JobResult> => {
    const over = state === "done" || state === "failed";
    const closes = state === "done" && job.kind === "zoom" ? job.eventId : null;
    try {
      await db.batch([
        db.insert(writeGuard).select((qb) =>
          qb
            .select({ affected: sql`count(*)`.mapWith(writeGuard.affected).as("affected") })
            .from(calendarJobs)
            .where(and(eq(calendarJobs.id, id), eq(calendarJobs.leaseId, lease))),
        ),
        db.delete(writeGuard),
        ...writes,
        // What was sent can hold a visitor's link, so it goes once nobody needs it.
        db
          .update(calendarJobs)
          .set({
            state,
            nextAttempt,
            retries,
            payload: over
              ? "{}"
              : sql`json_set(${calendarJobs.payload}, '$.progress', json(${JSON.stringify(progress)}))`.mapWith(
                  calendarJobs.payload,
                ),
            leaseId: null,
            leaseUntil: null,
          })
          .where(eq(calendarJobs.id, id)),
        ...(over && (row.state === "unclear" || closes !== null)
          ? [settleUnclear(env, row.lessonId, closes)]
          : []),
      ]);
    } catch (error) {
      if (isWriteGuardFailure(error)) throw new Superseded("Another run has this job");
      throw error;
    }
    return over ? state : "waiting";
  };
  const finish = (writes: Write[] | null) =>
    save({
      state: writes ? "done" : "failed",
      nextAttempt: env.now(),
      retries: row.retries,
      writes: writes ?? failureOf(env, id, job, row.lessonId, progress),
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
    progress.lacksLink = error instanceof ZoomError;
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

  const work = async (): Promise<Write[] | null> => {
    // Google never heard of it, so there is nothing to look up.
    if (expired && progress.step === "new" && job.kind !== "cancel" && job.kind !== "zoom")
      return null;
    const calendar = await session.calendar();
    if (!calendar) throw new CalendarError("disconnected", "not_connected");
    const store = async (stored: Progress) => {
      const kept = await db
        .update(calendarJobs)
        .set({
          payload:
            sql`json_set(${calendarJobs.payload}, '$.progress', json(${JSON.stringify(stored)}))`.mapWith(
              calendarJobs.payload,
            ),
        })
        .where(and(eq(calendarJobs.id, id), eq(calendarJobs.leaseId, lease)))
        .returning({ id: calendarJobs.id })
        .get();
      if (!kept) throw new Superseded("Another run has this job");
    };
    let link: Promise<string> | undefined;
    const state: Work = {
      env,
      jobId: id,
      calendar: counted(calendar, session.spend),
      expired,
      progress,
      link: (bookingId) =>
        (link ??= session.zoom().then((linked) => ensureLink(env, linked, bookingId))),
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

  let outcome: Write[] | null;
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
    reportNow(
      error instanceof ZoomError ? "CalendarJobs.openRoom" : "CalendarJobs.attempt",
      tagOf(error),
    );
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
    reportNow("CalendarJobs.run", tagOf(error));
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
    // oxlint-disable-next-line no-await-in-loop -- they share the requests of one run
    await run(env, id, session);
  }
}

export async function runDueJobs(env: ApiEnv, requestBudget = JOB_REQUESTS): Promise<void> {
  const now = env.now();
  const results = await openDb(env.DB)
    .select({ id: calendarJobs.id })
    .from(calendarJobs)
    .where(
      and(
        inArray(calendarJobs.state, ["queued", "unclear"]),
        lte(calendarJobs.nextAttempt, now),
        or(isNull(calendarJobs.leaseUntil), lte(calendarJobs.leaseUntil, now)),
      ),
    )
    .orderBy(asc(calendarJobs.nextAttempt))
    .limit(BATCH)
    .all();
  await runJobs(
    env,
    results.map(({ id }) => id),
    requestBudget,
  );
}
