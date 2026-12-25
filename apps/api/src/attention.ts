import type { Attention } from "@bubblychinese/contracts";
import type { D1PreparedStatement } from "@cloudflare/workers-types";
import { and, eq, isNull, sql } from "drizzle-orm";
import { openDb } from "./db";
import type { ApiEnv } from "./index";
import { attention, settlements } from "./schema/lessons";

export type AttentionKind = Attention["kind"];

// Puts something on Ines's list. What is listed and still open stays as it is.
export const raise = (
  env: ApiEnv,
  kind: AttentionKind,
  lessonId: string | null,
  details: string,
): D1PreparedStatement =>
  env.DB.prepare(
    `INSERT INTO attention (id,kind,lesson_id,details,seen_at) VALUES (?,?,?,?,?)
     ON CONFLICT DO NOTHING`,
  ).bind(crypto.randomUUID(), kind, lessonId, details, env.now());

// Closes an open entry for this lesson (or for no lesson when lessonId is null).
export const resolve = (
  env: ApiEnv,
  kind: AttentionKind,
  lessonId: string | null,
): D1PreparedStatement =>
  env.DB.prepare(
    `UPDATE attention SET resolved_at=?1
     WHERE kind=?2 AND lesson_id IS ?3 AND resolved_at IS NULL`,
  ).bind(env.now(), kind, lessonId);

// Belongs into the commit of a cancellation. Raises nothing unless the lesson was paid by itself.
// Synchronous so the builder joins a batch instead of executing on await.
export const raisePaidCancellation = (env: ApiEnv, lessonId: string, used: boolean) => {
  const db = openDb(env.DB);
  const id = crypto.randomUUID();
  const details = used
    ? "This lesson was paid separately, then cancelled and used up. Usually the payment stays."
    : "This lesson was paid separately and is cancelled. Agree on what happens to the payment.";
  const now = env.now();
  return db
    .insert(attention)
    .select((qb) =>
      qb
        .select({
          id: sql<string>`${id}`.as("id"),
          kind: sql<"paid-cancellation">`'paid-cancellation'`.as("kind"),
          lessonId: sql<string>`${lessonId}`.as("lesson_id"),
          details: sql<string>`${details}`.as("details"),
          seenAt: sql<number>`${now}`.as("seen_at"),
          resolvedAt: sql<number | null>`NULL`.as("resolved_at"),
        })
        .from(settlements)
        .where(
          and(
            eq(settlements.lessonId, lessonId),
            eq(settlements.kind, "payment"),
            isNull(settlements.voidedAt),
          ),
        ),
    )
    .onConflictDoNothing();
};

// Closes the entry about an unclear event of this lesson, or of all lessons in the event whose Zoom
// link was just written. It stays open while another job of the lesson is unclear, or its link was
// refused and still matters: no later one was written, Ines hasn't closed the entry about it, and
// the event has a lesson ahead.
export const settleUnclear = (
  env: ApiEnv,
  lessonId: string | null,
  zoomEventId: string | null,
): D1PreparedStatement =>
  env.DB.prepare(
    `UPDATE attention SET resolved_at=?1
     WHERE kind='unclear-event' AND resolved_at IS NULL
       AND (lesson_id IS ?2 OR lesson_id IN (SELECT id FROM lessons WHERE event_id=?3))
       AND NOT EXISTS (SELECT 1 FROM calendar_jobs j WHERE j.lesson_id IS attention.lesson_id
         AND (j.state='unclear' OR (j.kind='zoom' AND j.state='failed' AND NOT EXISTS (
           SELECT 1 FROM calendar_jobs later JOIN lessons a ON a.id=later.lesson_id
             JOIN lessons b ON b.id=j.lesson_id AND b.event_id=a.event_id
           WHERE later.kind='zoom' AND later.state='done' AND later.rowid>j.rowid)
           -- Once a job is over, next_attempt says since when.
           AND NOT EXISTS (SELECT 1 FROM attention closed WHERE closed.kind='unclear-event'
             AND closed.lesson_id IS j.lesson_id AND closed.resolved_at>=j.next_attempt)
           AND EXISTS (SELECT 1 FROM lessons a JOIN lessons b ON b.id=j.lesson_id
             AND b.event_id=a.event_id
             WHERE a.state IN ('holding','booked') AND a.ends_at>?1))))`,
  ).bind(env.now(), lessonId, zoomEventId);
