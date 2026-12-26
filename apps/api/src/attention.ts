import type { Attention } from "@bubblychinese/contracts";
import { and, eq, exists, gt, inArray, isNull, notExists, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import { openDb } from "./db";
import type { ApiEnv } from "./index";
import { attention, calendarJobs, lessons, settlements } from "./schema/lessons";

export type AttentionKind = Attention["kind"];

// Puts something on Ines's list. What is listed and still open stays as it is.
// Synchronous so the builder joins a batch instead of executing on await.
export const raise = (env: ApiEnv, kind: AttentionKind, lessonId: string | null, details: string) =>
  openDb(env.DB)
    .insert(attention)
    .values({ id: crypto.randomUUID(), kind, lessonId, details, seenAt: env.now() })
    .onConflictDoNothing();

// Closes an open entry for this lesson (or for no lesson when lessonId is null).
// Synchronous so the builder joins a batch instead of executing on await.
export const resolve = (env: ApiEnv, kind: AttentionKind, lessonId: string | null) =>
  openDb(env.DB)
    .update(attention)
    .set({ resolvedAt: env.now() })
    .where(
      and(
        eq(attention.kind, kind),
        lessonId === null ? isNull(attention.lessonId) : eq(attention.lessonId, lessonId),
        isNull(attention.resolvedAt),
      ),
    );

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
          id: sql`${id}`.mapWith(attention.id).as("id"),
          kind: sql`'paid-cancellation'`.mapWith(attention.kind).as("kind"),
          lessonId: sql`${lessonId}`.mapWith(attention.lessonId).as("lesson_id"),
          details: sql`${details}`.mapWith(attention.details).as("details"),
          seenAt: sql`${now}`.mapWith(attention.seenAt).as("seen_at"),
          resolvedAt: sql`NULL`.mapWith(attention.resolvedAt).as("resolved_at"),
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
// Synchronous so the builder joins a batch instead of executing on await.
export const settleUnclear = (env: ApiEnv, lessonId: string | null, zoomEventId: string | null) => {
  const db = openDb(env.DB);
  const now = env.now();
  const j = alias(calendarJobs, "j");
  const later = alias(calendarJobs, "later");
  const a = alias(lessons, "a");
  const b = alias(lessons, "b");
  const aOpen = alias(lessons, "a_open");
  const bOpen = alias(lessons, "b_open");
  const closed = alias(attention, "closed");
  const matchesLesson =
    lessonId === null ? isNull(attention.lessonId) : eq(attention.lessonId, lessonId);
  const matchesTarget =
    zoomEventId === null
      ? matchesLesson
      : or(
          matchesLesson,
          inArray(
            attention.lessonId,
            db.select({ id: lessons.id }).from(lessons).where(eq(lessons.eventId, zoomEventId)),
          ),
        );
  return db
    .update(attention)
    .set({ resolvedAt: now })
    .where(
      and(
        eq(attention.kind, "unclear-event"),
        isNull(attention.resolvedAt),
        matchesTarget,
        notExists(
          db
            .select({ id: j.id })
            .from(j)
            .where(
              and(
                sql`${j.lessonId} IS ${attention.lessonId}`,
                or(
                  eq(j.state, "unclear"),
                  and(
                    eq(j.kind, "zoom"),
                    eq(j.state, "failed"),
                    notExists(
                      db
                        .select({ id: later.id })
                        .from(later)
                        .innerJoin(a, eq(a.id, later.lessonId))
                        .innerJoin(b, and(eq(b.id, j.lessonId), eq(b.eventId, a.eventId)))
                        .where(
                          and(
                            eq(later.kind, "zoom"),
                            eq(later.state, "done"),
                            sql`"later"."rowid" > "j"."rowid"`,
                          ),
                        ),
                    ),
                    // Once a job is over, next_attempt says since when.
                    notExists(
                      db
                        .select({ id: closed.id })
                        .from(closed)
                        .where(
                          and(
                            eq(closed.kind, "unclear-event"),
                            sql`${closed.lessonId} IS ${j.lessonId}`,
                            sql`${closed.resolvedAt} >= ${j.nextAttempt}`,
                          ),
                        ),
                    ),
                    exists(
                      db
                        .select({ id: aOpen.id })
                        .from(aOpen)
                        .innerJoin(
                          bOpen,
                          and(eq(bOpen.id, j.lessonId), eq(bOpen.eventId, aOpen.eventId)),
                        )
                        .where(
                          and(inArray(aOpen.state, ["holding", "booked"]), gt(aOpen.endsAt, now)),
                        ),
                    ),
                  ),
                ),
              ),
            ),
        ),
      ),
    );
};
