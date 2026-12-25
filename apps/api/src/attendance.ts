import type { Attendance, Me, Settlement } from "@bubblychinese/contracts";
import { and, eq, exists, gt, inArray, isNull, lte, ne, notExists, or, sql } from "drizzle-orm";
import { Context, type Effect, Layer } from "effect";
import { commitChange, type Write } from "./batch";
import { openDb, type Db } from "./db";
import { requireAdmin } from "./directory";
import { Failure } from "./failure";
import type { ApiEnv } from "./index";
import { isOutstanding, lessonRow, type LessonRow } from "./lessons";
import { replaySafe } from "./operations";
import { creditEntry, packagesOn } from "./packages";
import { fromPromise } from "./runtime";
import { attention, calendarJobs, lessons, settlements } from "./schema/lessons";
import { packages } from "./schema/orders";
import { readSettings } from "./settings";

const useUp = (env: ApiEnv, packageId: string, { id }: LessonRow, reason: string, actor: Me) =>
  creditEntry(env, {
    packageId,
    kind: "consume",
    lessons: 0,
    reason,
    actor: actor.userId,
    lessonId: id,
  });

// Nothing is moving or cancelling the lesson, by itself or with the rest of its series.
const nothingOpen = (db: Db) =>
  notExists(
    db
      .select({ id: calendarJobs.id })
      .from(calendarJobs)
      .where(
        and(
          inArray(calendarJobs.state, ["queued", "unclear"]),
          or(
            and(
              eq(calendarJobs.lessonId, lessons.id),
              inArray(calendarJobs.kind, ["move", "cancel"]),
            ),
            and(eq(calendarJobs.seriesId, lessons.seriesId), eq(calendarJobs.kind, "rest")),
          ),
        ),
      ),
  );

// Uses up the lesson that is reserved. A correction finds it used already.
export async function markLesson(
  env: ApiEnv,
  actor: Me,
  id: string,
  outcome: Attendance,
  key: string,
): Promise<void> {
  requireAdmin(actor);
  const lesson = await lessonRow(env, id);
  const request = { actor, action: "lesson.mark", target: id, key, input: { outcome } };
  await replaySafe(env.DB, request, () => {
    const { startsAt, packageId } = lesson;
    const now = env.now();
    if (startsAt > now) throw new Failure("Conflict");
    const reason = "Marked as " + outcome;
    const db = openDb(env.DB);
    return commitChange(db, {
      ...request,
      reason,
      now,
      writes: [
        // The entries below depend on the package and the outcome that were read.
        db
          .update(lessons)
          .set({ outcome })
          .where(
            and(
              eq(lessons.id, id),
              eq(lessons.state, "booked"),
              lte(lessons.startsAt, now),
              lesson.outcome === null
                ? isNull(lessons.outcome)
                : eq(lessons.outcome, lesson.outcome),
              packageId === null ? isNull(lessons.packageId) : eq(lessons.packageId, packageId),
              nothingOpen(db),
            ),
          ),
        ...(packageId === null || lesson.outcome !== null
          ? []
          : [useUp(env, packageId, lesson, reason, actor)]),
      ],
    });
  });
}

// What was cancelled late still has to be paid.
const owed = (db: Db, id: string) =>
  and(
    eq(lessons.id, id),
    isNull(lessons.packageId),
    or(
      eq(lessons.state, "booked"),
      and(eq(lessons.state, "cancelled"), eq(lessons.outcome, "late")),
    ),
    notExists(
      db
        .select({ id: settlements.id })
        .from(settlements)
        .where(and(eq(settlements.lessonId, lessons.id), isNull(settlements.voidedAt))),
    ),
    nothingOpen(db),
  );

// Synchronous so the builders join the commit batch instead of executing on await.
const packageWrites = (
  env: ApiEnv,
  db: Db,
  actor: Me,
  lesson: LessonRow,
  packageId: string,
): Write[] => {
  const { id, startsAt, outcome } = lesson;
  const reason = "Settled with this package";
  return [
    db
      .update(lessons)
      .set({ packageId })
      .where(
        and(
          owed(db, id),
          eq(lessons.startsAt, startsAt),
          outcome === null ? isNull(lessons.outcome) : eq(lessons.outcome, outcome),
          exists(
            db
              .select({ id: packages.id })
              .from(packages)
              .where(and(eq(packages.id, packageId), gt(packages.expiresAt, lessons.startsAt))),
          ),
        ),
      ),
    // Refuses if no lesson is left.
    creditEntry(env, {
      packageId,
      kind: "reserve",
      lessons: -1,
      reason,
      actor: actor.userId,
      lessonId: id,
    }),
    // It was marked or cancelled late before, so nothing else will use it up.
    ...(outcome === null ? [] : [useUp(env, packageId, lesson, reason, actor)]),
  ];
};

const recorded = (
  db: Db,
  id: string,
  settlement: Exclude<Settlement, { kind: "package" }>,
  now: number,
) => {
  const paid = settlement.kind === "payment" ? settlement : null;
  const settlementId = crypto.randomUUID();
  const reason = settlement.kind === "waiver" ? settlement.reason : null;
  return db.insert(settlements).select((qb) =>
    qb
      .select({
        id: sql<string>`${settlementId}`.as("id"),
        lessonId: lessons.id,
        kind: sql<"payment" | "waiver">`${settlement.kind}`.as("kind"),
        amountCents: sql<number | null>`${paid?.amountCents ?? null}`.as("amount_cents"),
        currency: sql<string | null>`${paid?.currency ?? null}`.as("currency"),
        method: sql<"wise" | "paypal" | "bank" | null>`${paid?.method ?? null}`.as("method"),
        receivedOn: sql<string | null>`${paid?.receivedOn ?? null}`.as("received_on"),
        reason: sql<string | null>`${reason}`.as("reason"),
        createdAt: sql<number>`${now}`.as("created_at"),
      })
      .from(lessons)
      .where(and(owed(db, id), ne(lessons.kind, "call"))),
  );
};

const REASONS = { payment: "Payment received", package: "Settled with a package" };

// A package makes it a lesson like any other, so only payments and waivers are kept as settlements.
export async function settleLesson(
  env: ApiEnv,
  actor: Me,
  id: string,
  input: Settlement,
  key: string,
): Promise<void> {
  requireAdmin(actor);
  const lesson = await lessonRow(env, id);
  const request = { actor, action: "lesson.settle", target: id, key, input };
  await replaySafe(env.DB, request, async () => {
    if (!isOutstanding(lesson)) throw new Failure("Conflict");
    if (input.kind === "package") {
      if (lesson.kind !== "lesson" || lesson.studentId === null) throw new Failure("Validation");
      const { timezone } = await readSettings(env);
      const covering = await packagesOn(env, lesson.studentId, lesson.startsAt, timezone);
      if (!covering.some((each) => each.id === input.packageId)) throw new Failure("Validation");
    }
    const db = openDb(env.DB);
    const now = env.now();
    return commitChange(db, {
      ...request,
      reason: input.kind === "waiver" ? input.reason : REASONS[input.kind],
      now,
      writes:
        input.kind === "package"
          ? packageWrites(env, db, actor, lesson, input.packageId)
          : [recorded(db, id, input, now)],
    });
  });
}

// The entry stays in the records, but nothing counts it any more.
export async function undoSettlement(
  env: ApiEnv,
  actor: Me,
  id: string,
  reason: string,
  key: string,
): Promise<void> {
  requireAdmin(actor);
  const request = { actor, action: "lesson.settle.undo", target: id, key, input: { reason } };
  await lessonRow(env, id);
  await replaySafe(env.DB, request, () => {
    const db = openDb(env.DB);
    const now = env.now();
    return commitChange(db, {
      ...request,
      reason,
      now,
      writes: [
        // A change that is under way relies on the lesson being settled.
        db
          .update(settlements)
          .set({ voidedAt: now })
          .where(
            and(
              eq(settlements.lessonId, id),
              isNull(settlements.voidedAt),
              exists(
                db
                  .select({ id: lessons.id })
                  .from(lessons)
                  .where(and(eq(lessons.id, id), nothingOpen(db))),
              ),
            ),
          ),
      ],
      // There is no payment left to agree on.
      cleanup: [
        db
          .update(attention)
          .set({ resolvedAt: now })
          .where(
            and(
              eq(attention.kind, "paid-cancellation"),
              eq(attention.lessonId, id),
              isNull(attention.resolvedAt),
            ),
          ),
      ],
    });
  });
}

interface AttendanceOperations {
  readonly mark: (
    actor: Me,
    id: string,
    outcome: Attendance,
    key: string,
  ) => Effect.Effect<void, Failure>;
  readonly settle: (
    actor: Me,
    id: string,
    input: Settlement,
    key: string,
  ) => Effect.Effect<void, Failure>;
  readonly undo: (
    actor: Me,
    id: string,
    reason: string,
    key: string,
  ) => Effect.Effect<void, Failure>;
}
export class AttendanceService extends Context.Service<AttendanceService, AttendanceOperations>()(
  "academy/Attendance",
) {
  static layer(env: ApiEnv): Layer.Layer<AttendanceService> {
    return Layer.succeed(AttendanceService, {
      mark: (actor, id, outcome, key) =>
        fromPromise(() => markLesson(env, actor, id, outcome, key)),
      settle: (actor, id, input, key) =>
        fromPromise(() => settleLesson(env, actor, id, input, key)),
      undo: (actor, id, reason, key) =>
        fromPromise(() => undoSettlement(env, actor, id, reason, key)),
    });
  }
}
