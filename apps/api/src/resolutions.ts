import type { Attention, Me, Resolution } from "@bubblychinese/contracts";
import type { D1PreparedStatement } from "@cloudflare/workers-types";
import { settleUnclear } from "./attention";
import { openCalendar } from "./calendar/connection";
import { hasTimes } from "./calendar/events";
import { CalendarError } from "./calendar/google";
import type { Job } from "./calendar/jobs";
import { answered, eventOf, placeOf, type Answer, type Progress } from "./calendar/writes";
import { requireAdmin } from "./directory";
import { Failure } from "./failure";
import type { ApiEnv } from "./index";
import { lessonRow } from "./lessons";
import { commitChange, replaySafe } from "./operations";

interface Entry {
  id: string;
  kind: Attention["kind"];
  lessonId: string | null;
  resolvedAt: number | null;
}
const entryOf = (env: ApiEnv, id: string) =>
  env.DB.prepare(
    `SELECT id,kind,lesson_id AS lessonId,resolved_at AS resolvedAt FROM attention WHERE id=?`,
  )
    .bind(id)
    .first<Entry>();

// Whether the platform and Google still differ about a lesson that is ahead.
async function differs(env: ApiEnv, lessonId: string): Promise<boolean> {
  const { state, startsAt, endsAt } = await lessonRow(env, lessonId);
  if (state !== "booked" || endsAt <= env.now()) return false;
  const calendar = await openCalendar(env);
  if (!calendar) throw new Failure("TemporaryFailure");
  const event = await calendar.get(eventOf(await placeOf(env, lessonId)));
  return (
    event === null ||
    event.status === "cancelled" ||
    !hasTimes(event, { from: startsAt, to: endsAt })
  );
}

async function reachable(env: ApiEnv): Promise<boolean> {
  try {
    const calendar = await openCalendar(env);
    await calendar?.busy({ from: env.now(), to: env.now() + 60_000 });
    return calendar !== null;
  } catch (error) {
    if (error instanceof CalendarError) return false;
    throw error;
  }
}

// Closing these would hide a problem that is still there. The others only tell Ines something.
async function persists(env: ApiEnv, { kind, lessonId }: Entry): Promise<boolean> {
  if (kind === "calendar-unreachable") return !(await reachable(env));
  return (
    (kind === "moved-in-google" || kind === "deleted-in-google") &&
    lessonId !== null &&
    (await differs(env, lessonId))
  );
}

const close = (env: ApiEnv, id: string): D1PreparedStatement =>
  env.DB.prepare(
    `UPDATE attention SET resolved_at=?2 WHERE id=?1 AND resolved_at IS NULL
       AND (kind<>'unclear-event' OR NOT EXISTS (SELECT 1 FROM calendar_jobs j
         WHERE j.lesson_id IS attention.lesson_id AND j.state='unclear'))`,
  ).bind(id, env.now());

const REASONS: Record<Answer, string> = {
  done: "Google Calendar has the change, says the administrator",
  undone: "Google Calendar doesn't have the change, says the administrator",
};

// Ends a job the way its last run would have. No run can write a result afterwards, because it has
// lost its lease.
async function settle(
  env: ApiEnv,
  { id, lessonId }: Entry,
  jobId: string,
  answer: Answer,
): Promise<{ writes: D1PreparedStatement[]; cleanup: D1PreparedStatement[] }> {
  const row = await env.DB.prepare(
    `SELECT payload FROM calendar_jobs WHERE id=? AND lesson_id IS ? AND state='unclear'`,
  )
    .bind(jobId, lessonId)
    .first<{ payload: string }>();
  if (!row) throw new Failure("Conflict");
  // Only jobs.ts writes it.
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  const job = JSON.parse(row.payload) as Job & { progress?: Progress };
  const results = await answered(env, jobId, job, lessonId, answer);
  if (!results) throw new Failure("Conflict");
  return {
    writes: [
      // Nothing happens while a run has the job, or if one has changed it since. What was sent last
      // may still arrive for a moment, so it is too early to look.
      env.DB.prepare(
        `UPDATE calendar_jobs SET state=?2,payload='{}',next_attempt=?3,lease_id=NULL,lease_until=NULL
         WHERE id=?1 AND state='unclear' AND payload=?4 AND (lease_until IS NULL OR lease_until<=?3)
           AND coalesce(payload->>'$.progress.landedBy',0)<=?3`,
      ).bind(jobId, answer === "done" ? "done" : "failed", env.now(), row.payload),
    ],
    // These may match nothing, for example a release of a lesson without a package.
    cleanup: [
      ...results,
      ...(job.kind === "zoom" && answer === "undone"
        ? [
            env.DB.prepare("UPDATE attention SET details=? WHERE id=?").bind(
              "This event doesn't have the current Zoom link. Enter it in Google Calendar yourself.",
              id,
            ),
          ]
        : []),
      settleUnclear(env, lessonId, job.kind === "zoom" && answer === "done" ? job.eventId : null),
    ],
  };
}

export async function resolveAttention(
  env: ApiEnv,
  actor: Me,
  id: string,
  { doubt }: Resolution,
  key: string,
): Promise<{ resolved: boolean }> {
  requireAdmin(actor);
  const entry = await entryOf(env, id);
  if (!entry) throw new Failure("NotFound");
  const request = { actor, action: "attention.resolve", target: id, key, input: { doubt } };
  await replaySafe(env.DB, request, async () => {
    if (entry.resolvedAt !== null || (doubt !== null && entry.kind !== "unclear-event"))
      throw new Failure("Conflict");
    if (doubt === null && (await persists(env, entry))) throw new Failure("Conflict");
    return commitChange(env.DB, {
      ...request,
      reason: doubt === null ? "Closed by the administrator" : REASONS[doubt.answer],
      now: env.now(),
      ...(doubt === null
        ? { writes: [close(env, id)] }
        : await settle(env, entry, doubt.job, doubt.answer)),
    });
  });
  const after = await entryOf(env, id);
  return { resolved: after?.resolvedAt !== null };
}
