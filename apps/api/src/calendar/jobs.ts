import type { Range } from "@bubblychinese/contracts";
import type { D1PreparedStatement } from "@cloudflare/workers-types";
import { raise, settled } from "../attention";
import type { ApiEnv } from "../index";
import { report } from "../report";
import { openCalendar } from "./connection";
import { CalendarError, type Calendar, type GoogleEvent } from "./google";
import { failureOf, perform, type Step, type Work, type Writer } from "./writes";

// Every write to Ines's calendar is one of these. It is committed together with the lessons it is
// about and runs right afterwards. The schedule repeats what is left.
export type Job =
  | { kind: "create"; seriesId: string | null; lessonIds: string[]; events: GoogleEvent[] }
  | { kind: "move"; lessonId: string; from: Range; to: Range }
  | { kind: "cancel"; lessonId: string }
  // The new slots carry this job's ID as their change_id.
  | { kind: "rest"; seriesId: string; from: number; events: GoogleEvent[] }
  // Writes the current Zoom link to one event.
  | { kind: "zoom"; eventId: string };
// waiting: queued for another attempt, or unclear.
export type JobResult = "done" | "failed" | "waiting";

const MINUTE = 60_000;
const GIVE_UP_MS = 15 * MINUTE;
const RETRY_MINUTES = [1, 2, 4, 7];
const CHECK_MS = 15 * MINUTE;
const LEASE_MS = 2 * MINUTE;
// No request starts later than this. Each ends within seconds, so a run is over before its lease.
const RUN_MS = MINUTE;
// The free plan allows 50 per run. The rest is left to whatever else the run does.
const REQUESTS = 40;
const BATCH = 3;

// The run used up its requests or time. The job continues in the next one.
class Paused extends Error {}
// Another run has taken over the job, and only that one may write results.
class Superseded extends Error {}

// Belongs behind the statements that write the job's lessons and slots.
export function queueJob(env: ApiEnv, id: string, job: Job): D1PreparedStatement {
  const lessonIds = job.kind === "create" ? job.lessonIds : "lessonId" in job ? [job.lessonId] : [];
  const starts =
    job.kind === "move"
      ? [job.to.from]
      : job.kind === "rest"
        ? [job.from, ...job.events.map(({ start }) => Date.parse(start?.dateTime ?? ""))]
        : [];
  return env.DB.prepare(
    `INSERT INTO calendar_jobs
       (id,kind,lesson_id,series_id,payload,next_attempt,deadline,created_at)
     VALUES (?1,?2,
       CASE ?2
         WHEN 'rest' THEN (SELECT l.id FROM lessons l JOIN slots s ON s.lesson_id=l.id
           WHERE l.series_id=?4 AND s.change_id=?1 ORDER BY l.starts_at LIMIT 1)
         WHEN 'zoom' THEN (SELECT id FROM lessons WHERE event_id=?3
           AND state IN ('holding','booked') AND ends_at>?6 ORDER BY starts_at LIMIT 1)
         ELSE ?3 END,
       ?4,?5,?6,
       (SELECT min(moment) FROM (
          SELECT ?6+?7 AS moment
          UNION ALL SELECT value FROM json_each(?8)
          UNION ALL SELECT starts_at FROM lessons WHERE id IN (SELECT value FROM json_each(?9))
        ) WHERE moment>?6),
       ?6)`,
  ).bind(
    id,
    job.kind,
    job.kind === "zoom" ? job.eventId : (lessonIds[0] ?? null),
    "seriesId" in job ? job.seriesId : null,
    JSON.stringify(job),
    env.now(),
    GIVE_UP_MS,
    JSON.stringify(starts),
    JSON.stringify(lessonIds),
  );
}

interface Row {
  lessonId: string | null;
  payload: string;
  state: "queued" | "unclear";
  retries: number;
  nextAttempt: number;
  deadline: number;
}
const claim = (env: ApiEnv, id: string, lease: string) =>
  env.DB.prepare(
    `UPDATE calendar_jobs SET lease_id=?1,lease_until=?2
     WHERE id=?3 AND state IN ('queued','unclear') AND next_attempt<=?4
       AND (lease_until IS NULL OR lease_until<=?4)
     RETURNING lesson_id AS lessonId,payload,state,retries,next_attempt AS nextAttempt,deadline`,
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
}
function newSession(env: ApiEnv): Session {
  const until = env.now() + RUN_MS;
  let left = REQUESTS;
  let opened: Promise<Calendar | null> | undefined;
  return {
    calendar: () => (opened ??= openCalendar(env)),
    spend: () => {
      if (left === 0 || env.now() >= until) throw new Paused("Calendar run used up");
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
  // Only queueJob and mark write it.
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  const job = JSON.parse(row.payload) as Job & { step?: Step };
  const expired = env.now() >= row.deadline;

  // Does all or, if the lease is gone, nothing.
  const save = async ({ state, nextAttempt, retries, writes }: Verdict): Promise<JobResult> => {
    const over = state === "done" || state === "failed";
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
             payload=iif(?5,'{}',payload),lease_id=NULL,lease_until=NULL WHERE id=?1`,
        ).bind(id, state, nextAttempt, retries, over ? 1 : 0),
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
      nextAttempt: row.nextAttempt,
      retries: row.retries,
      writes: [
        ...(row.state === "unclear" ? [settled(env, "unclear-event", row.lessonId)] : []),
        ...(writes ?? failureOf(env, id, job, row.lessonId)),
      ],
    });
  const postpone = (error: unknown) => {
    // Waiting doesn't help a refused cancellation, but it stays what was decided.
    const stuck =
      job.kind === "cancel" && error instanceof CalendarError && error.kind === "refused";
    const later = env.now() + (RETRY_MINUTES[row.retries] ?? Infinity) * MINUTE;
    return save(
      expired || stuck
        ? {
            state: "unclear",
            nextAttempt: env.now() + CHECK_MS,
            retries: row.retries,
            writes: [raise(env, "unclear-event", row.lessonId, UNCLEAR[job.kind])],
          }
        : {
            state: "queued",
            nextAttempt: Math.min(later, row.deadline),
            retries: row.retries + 1,
            writes: [],
          },
    );
  };

  const work = async (): Promise<D1PreparedStatement[] | null> => {
    const { step = "new" } = job;
    // Google never heard of it, so there is nothing to look up.
    if (expired && step === "new" && job.kind !== "cancel" && job.kind !== "zoom") return null;
    const calendar = await session.calendar();
    if (!calendar) throw new CalendarError("disconnected", "not_connected");
    const state: Work = {
      env,
      jobId: id,
      calendar: counted(calendar, session.spend),
      expired,
      step,
      mark: async (next) => {
        if (state.step === next) return;
        const marked = await env.DB.prepare(
          `UPDATE calendar_jobs SET payload=json_set(payload,'$.step',?)
           WHERE id=? AND lease_id=? RETURNING id`,
        )
          .bind(next, id, lease)
          .first();
        if (!marked) throw new Superseded("Another run has this job");
        state.step = next;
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
    if (error instanceof Paused) return save({ ...row, writes: [] });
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

export async function runDueJobs(env: ApiEnv): Promise<void> {
  const now = env.now();
  const { results } = await env.DB.prepare(
    `SELECT id FROM calendar_jobs WHERE state IN ('queued','unclear') AND next_attempt<=?1
       AND (lease_until IS NULL OR lease_until<=?1) ORDER BY state,next_attempt LIMIT ?2`,
  )
    .bind(now, BATCH)
    .all<{ id: string }>();
  const session = newSession(env);
  for (const { id } of results) {
    // One after another, because they share the run's requests.
    // oxlint-disable-next-line no-await-in-loop
    await run(env, id, session);
  }
}
