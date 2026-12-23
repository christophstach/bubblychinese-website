import type { Lesson, Me, Warning } from "@bubblychinese/contracts";
import { raisePaidCancellation } from "./attention";
import { queueJob, runJob } from "./calendar/jobs";
import { memberId, requireAdmin } from "./directory";
import { Failure } from "./failure";
import { despite, openAcademy, requireAccepted, requireFree, warningsAt } from "./freeTimes";
import type { ApiEnv } from "./index";
import {
  activeStudent,
  freeUntil,
  isOutstanding,
  lessonRow,
  NOTHING_OPEN,
  ownLesson,
  readLessons,
  type LessonRow,
} from "./lessons";
import { limit } from "./limits";
import { commitChange, replaySafe } from "./operations";
import { choosePackage, creditEntry, packagesOn, releaseLessons } from "./packages";

// Who changes a lesson. A visitor has proved it with the private link.
export type Mover =
  | { kind: "member"; me: Me }
  | { kind: "visitor" }
  // The reason is only needed to overrule the cancellation window.
  | { kind: "admin"; me: Me; acceptedWarnings: readonly Warning[]; reason: string | null };
export type Canceller =
  // Without acceptLate, a cancellation that would use up the lesson is refused.
  | { kind: "member"; me: Me; acceptLate: boolean }
  | { kind: "visitor"; acceptLate: boolean }
  // Ines decides whether the lesson is used. The window doesn't bind her.
  | { kind: "admin"; me: Me; reason: string; useLesson: boolean };

// Still as it was read (?1 to ?4), and nothing else is changing it. Takes the lesson as l.
const UNCHANGED = `l.id=?1 AND l.starts_at=?2 AND l.package_id IS ?3 AND l.starts_at>?4
  AND l.state='booked' AND l.outcome IS NULL AND ${NOTHING_OPEN}`;
const asRead = (env: ApiEnv, { id, startsAt, packageId }: LessonRow) =>
  [id, startsAt, packageId, env.now()] as const;

// What the commit has to check about whoever makes the change. Takes the lesson as l.
interface Rights {
  allowed: string;
  // Whether a lesson may lose its package and become outstanding.
  uncovered: string;
}
// A member may be suspended after the request was let in.
const memberRights: Rights = {
  allowed: "EXISTS (SELECT 1 FROM students WHERE id=l.student_id AND status='active')",
  uncovered: "EXISTS (SELECT 1 FROM students WHERE id=l.student_id AND enforce_credits=0)",
};
// Ines may also change the lessons of suspended students and visitors.
const adminRights: Rights = { allowed: "1", uncovered: "1" };

interface Own {
  me: Me;
  lesson: LessonRow;
  mayBeOutstanding: boolean;
  rights: Rights;
}
async function readOwn(env: ApiEnv, by: Mover | Canceller, id: string): Promise<Own> {
  if (by.kind === "visitor") throw new Failure("Forbidden");
  const { me } = by;
  if (by.kind === "admin") {
    requireAdmin(me);
    return { me, lesson: await lessonRow(env, id), mayBeOutstanding: true, rights: adminRights };
  }
  const { enforceCredits } = await activeStudent(env, memberId(me));
  return {
    me,
    lesson: await ownLesson(env, me, id),
    mayBeOutstanding: enforceCredits === 0,
    rights: memberRights,
  };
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
  const { me, lesson, mayBeOutstanding, rights } = await readOwn(env, by, id);
  const admin = by.kind === "admin" ? by : null;
  const input = admin
    ? { startsAt, acceptedWarnings: admin.acceptedWarnings, reason: admin.reason }
    : { startsAt };
  const request = { actor: me, action: "lesson.move", target: id, key, input };
  await replaySafe(env.DB, request, async () => {
    if (!admin) await limit(env.DB, "lesson-move", me.userId, env.now());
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
      : "Moved by the student";

    const from = { from: lesson.startsAt, to: lesson.endsAt };
    const to = { from: startsAt, to: startsAt + lesson.endsAt - lesson.startsAt };
    const packages =
      packageId === lesson.packageId ? null : { from: lesson.packageId, to: packageId };
    const jobId = crypto.randomUUID();
    const result = await commitChange(env.DB, {
      ...request,
      reason,
      now: env.now(),
      writes: [
        // Also checks again whether the package still covers the time, or the lesson may go without.
        env.DB.prepare(
          `INSERT INTO slots (lesson_id,series_id,starts_at,ends_at)
           SELECT l.id,l.series_id,?5,?6 FROM lessons l WHERE ${UNCHANGED} AND ${rights.allowed}
             AND iif(?7 IS NULL,l.package_id IS NULL OR ${rights.uncovered},
               EXISTS (SELECT 1 FROM packages WHERE id=?7 AND expires_at>?5)
                 AND (l.package_id IS NOT NULL
                   OR NOT EXISTS (SELECT 1 FROM settlements WHERE lesson_id=l.id)))`,
        ).bind(...asRead(env, lesson), to.from, to.to, packageId),
        ...(packages === null || packageId === null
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
          ...(packages === null ? {} : { packages }),
        }),
      ],
    });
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
  const { me, lesson, rights } = await readOwn(env, by, id);
  const input =
    by.kind === "admin"
      ? { reason: by.reason, useLesson: by.useLesson }
      : { acceptLate: by.acceptLate };
  const request = { actor: me, action: "lesson.cancel", target: id, key, input };
  await replaySafe(env.DB, request, async () => {
    if (by.kind !== "admin") await limit(env.DB, "lesson-cancel", me.userId, env.now());
    requireChangeable(env, lesson);
    const used = by.kind === "admin" ? by.useLesson : isLate(env, lesson);
    if (by.kind !== "admin" && used && !by.acceptLate) throw new Failure("Conflict");
    const byStudent = used ? "Cancelled late by the student" : "Cancelled by the student";
    const reason = by.kind === "admin" ? by.reason : byStudent;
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
    const result = await commitChange(env.DB, {
      ...request,
      reason,
      now: env.now(),
      writes: [
        env.DB.prepare(
          `UPDATE lessons AS l SET outcome=?5 WHERE ${UNCHANGED} AND ${rights.allowed}`,
        ).bind(...asRead(env, lesson), used ? "late" : null),
        ...entry,
        queueJob(env, jobId, { kind: "cancel", lessonId: id }),
      ],
      // Nothing takes a cancellation back, so this doesn't wait for Google.
      cleanup: [raisePaidCancellation(env, id, used)],
    });
    await runJob(env, jobId);
    return result;
  });
  return reread(env, id);
}
