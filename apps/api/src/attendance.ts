import type { Attendance, Me, Settlement } from "@bubblychinese/contracts";
import type { D1PreparedStatement } from "@cloudflare/workers-types";
import { resolve } from "./attention";
import { requireAdmin } from "./directory";
import { Failure } from "./failure";
import type { ApiEnv } from "./index";
import { isOutstanding, lessonRow, NOTHING_OPEN, type LessonRow } from "./lessons";
import { commitChange, replaySafe } from "./operations";
import { creditEntry, packagesOn } from "./packages";
import { readSettings } from "./settings";

const useUp = (
  env: ApiEnv,
  packageId: string,
  { id }: LessonRow,
  reason: string,
  actor: Me,
): D1PreparedStatement =>
  creditEntry(env, {
    packageId,
    kind: "consume",
    lessons: 0,
    reason,
    actor: actor.userId,
    lessonId: id,
  });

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
    if (startsAt > env.now()) throw new Failure("Conflict");
    const reason = "Marked as " + outcome;
    return commitChange(env.DB, {
      ...request,
      reason,
      now: env.now(),
      writes: [
        // The entries below depend on the package and the outcome that were read.
        env.DB.prepare(
          `UPDATE lessons AS l SET outcome=?2 WHERE l.id=?1 AND l.state='booked'
             AND l.starts_at<=?3 AND l.outcome IS ?4 AND l.package_id IS ?5 AND ${NOTHING_OPEN}`,
        ).bind(id, outcome, env.now(), lesson.outcome, packageId),
        ...(packageId === null || lesson.outcome !== null
          ? []
          : [useUp(env, packageId, lesson, reason, actor)]),
      ],
    });
  });
}

// Takes the lesson as l: ?1 is its ID. What was cancelled late still has to be paid.
const OWED = `l.id=?1 AND l.package_id IS NULL
  AND (l.state='booked' OR (l.state='cancelled' AND l.outcome='late'))
  AND NOT EXISTS (SELECT 1 FROM settlements WHERE lesson_id=l.id AND voided_at IS NULL) AND ${NOTHING_OPEN}`;

async function takeFromPackage(
  env: ApiEnv,
  actor: Me,
  lesson: LessonRow,
  packageId: string,
): Promise<D1PreparedStatement[]> {
  const { id, kind, studentId, startsAt, outcome } = lesson;
  if (kind !== "lesson" || studentId === null) throw new Failure("Validation");
  const { timezone } = await readSettings(env);
  const covering = await packagesOn(env, studentId, startsAt, timezone);
  if (!covering.some((each) => each.id === packageId)) throw new Failure("Validation");
  const reason = "Settled with this package";
  return [
    env.DB.prepare(
      `UPDATE lessons AS l SET package_id=?2 WHERE ${OWED} AND l.starts_at=?3 AND l.outcome IS ?4
         AND EXISTS (SELECT 1 FROM packages WHERE id=?2 AND expires_at>l.starts_at)`,
    ).bind(id, packageId, startsAt, outcome),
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
}

const recorded = (
  env: ApiEnv,
  id: string,
  settlement: Exclude<Settlement, { kind: "package" }>,
): D1PreparedStatement => {
  const paid = settlement.kind === "payment" ? settlement : null;
  return env.DB.prepare(
    `INSERT INTO settlements
       (id,lesson_id,kind,amount_cents,currency,method,received_on,reason,created_at)
     SELECT ?2,l.id,?3,?4,?5,?6,?7,?8,?9 FROM lessons l WHERE ${OWED} AND l.kind<>'call'`,
  ).bind(
    id,
    crypto.randomUUID(),
    settlement.kind,
    paid?.amountCents ?? null,
    paid?.currency ?? null,
    paid?.method ?? null,
    paid?.receivedOn ?? null,
    settlement.kind === "waiver" ? settlement.reason : null,
    env.now(),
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
    return commitChange(env.DB, {
      ...request,
      reason: input.kind === "waiver" ? input.reason : REASONS[input.kind],
      now: env.now(),
      writes:
        input.kind === "package"
          ? await takeFromPackage(env, actor, lesson, input.packageId)
          : [recorded(env, id, input)],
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
  await replaySafe(env.DB, request, () =>
    commitChange(env.DB, {
      ...request,
      reason,
      now: env.now(),
      writes: [
        // A change that is under way relies on the lesson being settled.
        env.DB.prepare(
          `UPDATE settlements SET voided_at=?2 WHERE lesson_id=?1 AND voided_at IS NULL
             AND EXISTS (SELECT 1 FROM lessons l WHERE l.id=?1 AND ${NOTHING_OPEN})`,
        ).bind(id, env.now()),
      ],
      // There is no payment left to agree on.
      cleanup: [resolve(env, "paid-cancellation", id)],
    }),
  );
}
