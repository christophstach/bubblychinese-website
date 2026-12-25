import type { Me, Resolution } from "@bubblychinese/contracts";
import { and, eq, isNull, lte, ne, notExists, or, sql } from "drizzle-orm";
import { Context, type Effect, Layer } from "effect";
import { settleUnclear } from "./attention";
import { commitChange, type Write } from "./batch";
import { openCalendar } from "./calendar/connection";
import { hasTimes } from "./calendar/events";
import { CalendarError } from "./calendar/google";
import { decodeJob } from "./calendar/payload";
import { answered, eventOf, placeOf, type Answer } from "./calendar/writes";
import { openDb, type Db } from "./db";
import { requireAdmin } from "./directory";
import { Failure } from "./failure";
import type { ApiEnv } from "./index";
import { lessonRow } from "./lessons";
import { replaySafe } from "./operations";
import { named } from "./runtime";
import { attention, calendarJobs } from "./schema/lessons";

const entryOf = (env: ApiEnv, id: string) =>
  openDb(env.DB)
    .select({
      id: attention.id,
      kind: attention.kind,
      lessonId: attention.lessonId,
      resolvedAt: attention.resolvedAt,
    })
    .from(attention)
    .where(eq(attention.id, id))
    .get();
type Entry = NonNullable<Awaited<ReturnType<typeof entryOf>>>;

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

// Synchronous so the builder joins a batch instead of executing on await.
const close = (db: Db, id: string, now: number): Write =>
  db
    .update(attention)
    .set({ resolvedAt: now })
    .where(
      and(
        eq(attention.id, id),
        isNull(attention.resolvedAt),
        or(
          ne(attention.kind, "unclear-event"),
          notExists(
            db
              .select({ id: calendarJobs.id })
              .from(calendarJobs)
              .where(
                and(
                  sql`${calendarJobs.lessonId} IS ${attention.lessonId}`,
                  eq(calendarJobs.state, "unclear"),
                ),
              ),
          ),
        ),
      ),
    );

const REASONS: Record<Answer, string> = {
  done: "Google Calendar has the change, says the administrator",
  undone: "Google Calendar doesn't have the change, says the administrator",
};

// Ends a job the way its last run would have. No run can write a result afterwards, because it has
// lost its lease.
async function settle(
  env: ApiEnv,
  db: Db,
  { id, lessonId }: Entry,
  jobId: string,
  answer: Answer,
  now: number,
): Promise<{ writes: Write[]; cleanup: Write[] }> {
  const row = await db
    .select({ payload: calendarJobs.payload })
    .from(calendarJobs)
    .where(
      and(
        eq(calendarJobs.id, jobId),
        lessonId === null ? isNull(calendarJobs.lessonId) : eq(calendarJobs.lessonId, lessonId),
        eq(calendarJobs.state, "unclear"),
      ),
    )
    .get();
  if (!row) throw new Failure("Conflict");
  const job = decodeJob(row.payload);
  const results = await answered(env, jobId, job, lessonId, answer);
  if (!results) throw new Failure("Conflict");
  return {
    writes: [
      // Nothing happens while a run has the job, or if one has changed it since. What was sent last
      // may still arrive for a moment, so it is too early to look.
      db
        .update(calendarJobs)
        .set({
          state: answer === "done" ? "done" : "failed",
          payload: "{}",
          nextAttempt: now,
          leaseId: null,
          leaseUntil: null,
        })
        .where(
          and(
            eq(calendarJobs.id, jobId),
            eq(calendarJobs.state, "unclear"),
            eq(calendarJobs.payload, row.payload),
            or(isNull(calendarJobs.leaseUntil), lte(calendarJobs.leaseUntil, now)),
            sql`coalesce(${calendarJobs.payload}->>'$.progress.landedBy', 0) <= ${now}`,
          ),
        ),
    ],
    // These may match nothing, for example a release of a lesson without a package.
    cleanup: [
      ...results,
      ...(job.kind === "zoom" && answer === "undone"
        ? [
            db
              .update(attention)
              .set({
                details:
                  "This event doesn't have the current Zoom link. Enter it in Google Calendar yourself.",
              })
              .where(eq(attention.id, id)),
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
    const db = openDb(env.DB);
    const now = env.now();
    return commitChange(db, {
      ...request,
      reason: doubt === null ? "Closed by the administrator" : REASONS[doubt.answer],
      now,
      ...(doubt === null
        ? { writes: [close(db, id, now)] }
        : await settle(env, db, entry, doubt.job, doubt.answer, now)),
    });
  });
  const after = await entryOf(env, id);
  return { resolved: after?.resolvedAt !== null };
}

interface ResolutionsOperations {
  readonly resolve: (
    actor: Me,
    id: string,
    resolution: Resolution,
    key: string,
  ) => Effect.Effect<{ resolved: boolean }, Failure>;
}
export class Resolutions extends Context.Service<Resolutions, ResolutionsOperations>()(
  "academy/Resolutions",
) {
  static layer(env: ApiEnv): Layer.Layer<Resolutions> {
    return Layer.succeed(Resolutions, {
      resolve: (actor, id, resolution, key) =>
        named("Resolutions.resolve", () => resolveAttention(env, actor, id, resolution, key)),
    });
  }
}
