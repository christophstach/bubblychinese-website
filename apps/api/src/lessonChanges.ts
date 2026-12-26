import type { Lesson, Me, Warning } from "@bubblychinese/contracts";
import { and, eq, exists, gt, isNotNull, isNull, notExists, or, sql, type SQL } from "drizzle-orm";
import { Context, type Effect, Layer } from "effect";
import { raisePaidCancellation } from "./attention";
import { commitChange } from "./batch";
import { queueJob, runJob } from "./calendar/jobs";
import { openDb, type Db } from "./db";
import { memberId, requireAdmin } from "./directory";
import { Failure } from "./failure";
import { despite, openAcademy, requireAccepted, requireFree, warningsAt } from "./freeTimes";
import type { ApiEnv } from "./index";
import {
  activeStudent,
  freeUntil,
  isOutstanding,
  lessonRow,
  nothingOpen,
  ownLesson,
  readLessons,
  requireOpenLink,
  visitorLesson,
  type LessonRow,
} from "./lessons";
import { dailyLimit, limit } from "./limits";
import { GUEST, replaySafe } from "./operations";
import { choosePackage, creditEntry, packagesOn, releaseLessons } from "./packages";
import { named } from "./runtime";
import { students } from "./schema/academy";
import { introductions, lessons, settlements, slots } from "./schema/lessons";
import { packages as packagesTable } from "./schema/orders";

// Who changes a lesson. A visitor has proved it with the private link.
export type Mover =
  | { kind: "member"; me: Me }
  | { kind: "visitor"; source: string }
  // The reason is only needed to overrule the cancellation window.
  | { kind: "admin"; me: Me; acceptedWarnings: readonly Warning[]; reason: string | null };
export type Canceller =
  // Without acceptLate, a cancellation that would use up the lesson is refused.
  | { kind: "member"; me: Me; acceptLate: boolean }
  | { kind: "visitor"; source: string; acceptLate: boolean }
  // Ines decides whether the lesson is used. The window doesn't bind her.
  | { kind: "admin"; me: Me; reason: string; useLesson: boolean };

// Google writes to the address for every move of a visitor, whose address nobody has checked.
const VISITOR_MOVES = 3;

// Still as it was read, and nothing else is changing it.
const unchanged = (db: Db, env: ApiEnv, { id, startsAt, packageId }: LessonRow) =>
  and(
    eq(lessons.id, id),
    eq(lessons.startsAt, startsAt),
    packageId === null ? isNull(lessons.packageId) : eq(lessons.packageId, packageId),
    gt(lessons.startsAt, env.now()),
    eq(lessons.state, "booked"),
    isNull(lessons.outcome),
    nothingOpen(db),
  );

// What the commit has to check about whoever makes the change.
interface Rights {
  allowed: (db: Db) => SQL;
  // Whether a lesson may lose its package and become outstanding.
  uncovered: boolean;
}
// A member may be suspended after the request was let in.
const memberRights: Rights = {
  allowed: (db) =>
    exists(
      db
        .select({ id: students.id })
        .from(students)
        .where(and(eq(students.id, lessons.studentId), eq(students.status, "active"))),
    ),
  uncovered: false,
};
// Ines may also change the lessons of suspended students and visitors.
const adminRights: Rights = { allowed: () => sql`1`, uncovered: true };

// The link has proved everything about a visitor.
const visitorRights: Rights = { allowed: () => isNotNull(lessons.contactId), uncovered: true };

interface Own {
  me: { userId: string };
  lesson: LessonRow;
  mayBeOutstanding: boolean;
  rights: Rights;
  // For the history, after "by the".
  name: "administrator" | "student" | "visitor";
}
async function readOwn(env: ApiEnv, by: Mover | Canceller, id: string): Promise<Own> {
  if (by.kind === "visitor") {
    const lesson = await visitorLesson(env, id);
    return { me: GUEST, lesson, mayBeOutstanding: true, rights: visitorRights, name: "visitor" };
  }
  const { me } = by;
  if (by.kind === "admin") {
    requireAdmin(me);
    const lesson = await lessonRow(env, id);
    return { me, lesson, mayBeOutstanding: true, rights: adminRights, name: "administrator" };
  }
  await activeStudent(env, memberId(me));
  return {
    me,
    lesson: await ownLesson(env, me, id),
    mayBeOutstanding: false,
    rights: memberRights,
    name: "student",
  };
}

// Counts an attempt. A visitor whose link has ended learns only that.
async function admit(
  env: ApiEnv,
  by: Exclude<Mover | Canceller, { kind: "admin" }>,
  scope: string,
  lesson: LessonRow,
): Promise<void> {
  if (by.kind === "member") {
    await limit(env.DB, scope, by.me.userId, env.now());
    return;
  }
  await limit(env.DB, scope + ":source", by.source, env.now());
  requireOpenLink(env, lesson);
}

// The commit checks the same again. This spares Google a question whose answer is no.
function requireChangeable(env: ApiEnv, { state, startsAt, changing }: LessonRow): void {
  if (state !== "booked" || changing !== null || startsAt <= env.now())
    throw new Failure("Conflict");
}
const isLate = (env: ApiEnv, lesson: LessonRow) => env.now() > freeUntil(lesson);

async function reread(env: ApiEnv, id: string): Promise<Lesson> {
  const [lesson] = await readLessons(env, [id]);
  if (!lesson) throw new Failure("NotFound");
  return lesson;
}

// The package that covers the new time. An outstanding lesson takes one if it can and otherwise stays
// as it is. Lessons that were settled, free calls and trials need none.
async function packageAt(
  env: ApiEnv,
  mayBeOutstanding: boolean,
  lesson: LessonRow,
  startsAt: number,
  timezone: string,
): Promise<string | null> {
  const { kind, studentId, packageId } = lesson;
  if (kind !== "lesson" || studentId === null) return null;
  if (packageId === null && !isOutstanding(lesson)) return null;
  const covering = await packagesOn(env, studentId, startsAt, timezone);
  return covering.some(({ id }) => id === packageId)
    ? packageId
    : choosePackage(covering, packageId === null || mayBeOutstanding);
}

// Checks everything Ines may overrule at once. Returns the reason to keep with the move.
function confirmMove(
  env: ApiEnv,
  { acceptedWarnings, reason }: Extract<Mover, { kind: "admin" }>,
  lesson: LessonRow,
  found: readonly Warning[],
  packageId: string | null,
): string {
  const late = isLate(env, lesson);
  const warnings: Warning[] = [
    ...found,
    ...(lesson.packageId !== null && packageId === null ? (["no-lesson"] as const) : []),
    ...(late ? (["late"] as const) : []),
  ];
  requireAccepted(warnings, acceptedWarnings);
  if (late && reason === null) throw new Failure("Validation");
  if (warnings.length === 0) return reason ?? "Moved by the administrator";
  return reason === null
    ? "Moved by the administrator " + despite(warnings)
    : reason + " (" + despite(warnings) + ")";
}

export async function moveLesson(
  env: ApiEnv,
  by: Mover,
  id: string,
  startsAt: number,
  key: string,
): Promise<Lesson> {
  const { me, lesson, mayBeOutstanding, rights, name } = await readOwn(env, by, id);
  const admin = by.kind === "admin" ? by : null;
  const input = admin
    ? { startsAt, acceptedWarnings: admin.acceptedWarnings, reason: admin.reason }
    : { startsAt };
  const request = { actor: me, action: "lesson.move", target: id, key, input };
  await replaySafe(env.DB, request, async () => {
    if (by.kind !== "admin") await admit(env, by, "lesson-move", lesson);
    const daily =
      by.kind === "visitor" ? await dailyLimit(env, "lesson-move", id, VISITOR_MOVES) : null;
    requireChangeable(env, lesson);
    if (!admin && isLate(env, lesson)) throw new Failure("Conflict");
    if (startsAt === lesson.startsAt) throw new Failure("Validation");
    const academy = await openAcademy(env);
    const warnings = admin ? await warningsAt(env, academy, lesson.kind, startsAt, id) : [];
    if (!admin) await requireFree(env, academy, lesson.kind, startsAt, id);
    const { timezone } = academy;
    const packageId = await packageAt(env, mayBeOutstanding, lesson, startsAt, timezone);
    const reason = admin
      ? confirmMove(env, admin, lesson, warnings, packageId)
      : "Moved by the " + name;

    const from = { from: lesson.startsAt, to: lesson.endsAt };
    const to = { from: startsAt, to: startsAt + lesson.endsAt - lesson.startsAt };
    const packageMove =
      packageId === lesson.packageId ? null : { from: lesson.packageId, to: packageId };
    const jobId = crypto.randomUUID();
    const db = openDb(env.DB);
    const packageCheck =
      packageId === null
        ? rights.uncovered
          ? sql`1`
          : isNull(lessons.packageId)
        : and(
            exists(
              db
                .select({ id: packagesTable.id })
                .from(packagesTable)
                .where(and(eq(packagesTable.id, packageId), gt(packagesTable.expiresAt, to.from))),
            ),
            or(
              isNotNull(lessons.packageId),
              notExists(
                db
                  .select({ id: settlements.id })
                  .from(settlements)
                  .where(and(eq(settlements.lessonId, lessons.id), isNull(settlements.voidedAt))),
              ),
            ),
          );
    const change = {
      ...request,
      reason,
      now: env.now(),
      writes: [
        ...(daily ? [daily.write] : []),
        // Also checks again whether the package still covers the time, or the lesson may go without.
        db.insert(slots).select((qb) =>
          qb
            .select({
              lessonId: lessons.id,
              seriesId: lessons.seriesId,
              startsAt: sql`${to.from}`.mapWith(slots.startsAt).as("starts_at"),
              endsAt: sql`${to.to}`.mapWith(slots.endsAt).as("ends_at"),
              changeId: sql`NULL`.mapWith(slots.changeId).as("change_id"),
            })
            .from(lessons)
            .where(and(unchanged(db, env, lesson), rights.allowed(db), packageCheck)),
        ),
        ...(packageMove === null || packageId === null
          ? []
          : [
              creditEntry(env, {
                packageId,
                kind: "reserve",
                lessons: -1,
                reason: "Lesson moved into this package",
                actor: me.userId,
                lessonId: id,
              }),
            ]),
        queueJob(env, jobId, {
          kind: "move",
          lessonId: id,
          from,
          to,
          ...(packageMove === null ? {} : { packages: packageMove }),
        }),
      ],
    };
    const commit = () => commitChange(db, change);
    const result = await (daily ? daily.guard(commit) : commit());
    await runJob(env, jobId);
    return result;
  });
  return reread(env, id);
}

// It counts from now on. Only the time stays held until Google has removed the event, so this also
// works while the calendar can't be reached.
export async function cancelLesson(
  env: ApiEnv,
  by: Canceller,
  id: string,
  key: string,
): Promise<Lesson> {
  const { me, lesson, rights, name } = await readOwn(env, by, id);
  const input =
    by.kind === "admin"
      ? { reason: by.reason, useLesson: by.useLesson }
      : { acceptLate: by.acceptLate };
  const request = { actor: me, action: "lesson.cancel", target: id, key, input };
  await replaySafe(env.DB, request, async () => {
    if (by.kind !== "admin") await admit(env, by, "lesson-cancel", lesson);
    requireChangeable(env, lesson);
    const used = by.kind === "admin" ? by.useLesson : isLate(env, lesson);
    if (by.kind !== "admin" && used && !by.acceptLate) throw new Failure("Conflict");
    const reason =
      by.kind === "admin" ? by.reason : `Cancelled ${used ? "late " : ""}by the ${name}`;
    const { packageId } = lesson;
    const entry =
      packageId === null
        ? []
        : used
          ? [
              creditEntry(env, {
                packageId,
                kind: "consume",
                lessons: 0,
                reason,
                actor: me.userId,
                lessonId: id,
              }),
            ]
          : [releaseLessons(env, [id], reason, me.userId)];
    const jobId = crypto.randomUUID();
    const db = openDb(env.DB);
    const result = await commitChange(db, {
      ...request,
      reason,
      now: env.now(),
      writes: [
        db
          .update(lessons)
          .set({ outcome: used ? "late" : null })
          .where(and(unchanged(db, env, lesson), rights.allowed(db))),
        ...entry,
        queueJob(env, jobId, { kind: "cancel", lessonId: id }),
      ],
      // Nothing takes a cancellation back, so this doesn't wait for Google.
      cleanup: [
        raisePaidCancellation(env, id, used),
        // The address may book another call or trial.
        ...(used ? [] : [db.delete(introductions).where(eq(introductions.lessonId, id))]),
      ],
    });
    await runJob(env, jobId);
    return result;
  });
  return reread(env, id);
}

interface LessonChangesOperations {
  readonly move: (
    by: Mover,
    id: string,
    startsAt: number,
    key: string,
  ) => Effect.Effect<Lesson, Failure>;
  readonly cancel: (by: Canceller, id: string, key: string) => Effect.Effect<Lesson, Failure>;
}
export class LessonChanges extends Context.Service<LessonChanges, LessonChangesOperations>()(
  "academy/LessonChanges",
) {
  static layer(env: ApiEnv): Layer.Layer<LessonChanges> {
    return Layer.succeed(LessonChanges, {
      move: (by, id, startsAt, key) =>
        named("LessonChanges.move", () => moveLesson(env, by, id, startsAt, key)),
      cancel: (by, id, key) => named("LessonChanges.cancel", () => cancelLesson(env, by, id, key)),
    });
  }
}
