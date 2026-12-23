import type { Lesson, Me } from "@bubblychinese/contracts";
import { queueJob, runJob } from "./calendar/jobs";
import { memberId } from "./directory";
import { Failure } from "./failure";
import { openAcademy, requireFree } from "./freeTimes";
import type { ApiEnv } from "./index";
import { activeStudent, freeUntil, ownLesson, readLessons, type LessonRow } from "./lessons";
import { limit } from "./limits";
import { commitChange, replaySafe } from "./operations";
import { choosePackage, creditEntry, packagesOn, releaseLessons } from "./packages";

// Who changes a lesson. A visitor has proved it with the private link.
export type Changer =
  | { kind: "member"; me: Me }
  | { kind: "visitor" }
  | { kind: "admin"; me: Me; reason: string; useLesson: boolean };

// Still as it was read (?1 to ?4), and nothing else is changing it. Takes the lesson as l.
const UNCHANGED = `l.id=?1 AND l.starts_at=?2 AND l.package_id IS ?3 AND l.starts_at>?4
  AND l.state='booked' AND l.outcome IS NULL
  AND NOT EXISTS (SELECT 1 FROM calendar_jobs j WHERE j.state IN ('queued','unclear')
    AND ((j.lesson_id=l.id AND j.kind IN ('move','cancel'))
      OR (j.series_id=l.series_id AND j.kind='rest')))`;
const asRead = (env: ApiEnv, { id, startsAt, packageId }: LessonRow) =>
  [id, startsAt, packageId, env.now()] as const;

async function readOwn(
  env: ApiEnv,
  by: Changer,
  id: string,
): Promise<{ me: Me; lesson: LessonRow }> {
  if (by.kind !== "member") throw new Failure("Forbidden");
  const { me } = by;
  await activeStudent(env, memberId(me));
  return { me, lesson: await ownLesson(env, me, id) };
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

// The package that covers the new time. An outstanding lesson stays without one.
async function packageAt(
  env: ApiEnv,
  { studentId, packageId }: LessonRow,
  startsAt: number,
  timezone: string,
): Promise<string | null> {
  if (studentId === null || packageId === null) return null;
  const covering = await packagesOn(env, studentId, startsAt, timezone);
  return covering.some(({ id }) => id === packageId) ? packageId : choosePackage(covering);
}

export async function moveLesson(
  env: ApiEnv,
  by: Changer,
  id: string,
  startsAt: number,
  key: string,
): Promise<Lesson> {
  const { me, lesson } = await readOwn(env, by, id);
  const request = { actor: me, action: "lesson.move", target: id, key, input: { startsAt } };
  await replaySafe(env.DB, request, async () => {
    await limit(env.DB, "lesson-move", me.userId, env.now());
    requireChangeable(env, lesson);
    if (isLate(env, lesson)) throw new Failure("Conflict");
    if (startsAt === lesson.startsAt) throw new Failure("Validation");
    const academy = await openAcademy(env);
    await requireFree(env, academy, lesson.kind, startsAt, id);
    const packageId = await packageAt(env, lesson, startsAt, academy.timezone);

    const from = { from: lesson.startsAt, to: lesson.endsAt };
    const to = { from: startsAt, to: startsAt + lesson.endsAt - lesson.startsAt };
    const packages =
      packageId === null || lesson.packageId === null || packageId === lesson.packageId
        ? null
        : { from: lesson.packageId, to: packageId };
    const jobId = crypto.randomUUID();
    const result = await commitChange(env.DB, {
      ...request,
      reason: "Moved by the student",
      now: env.now(),
      writes: [
        env.DB.prepare(
          `INSERT INTO slots (lesson_id,series_id,starts_at,ends_at)
           SELECT l.id,l.series_id,?5,?6 FROM lessons l WHERE ${UNCHANGED}
             AND (?7 IS NULL OR EXISTS (SELECT 1 FROM packages WHERE id=?7 AND expires_at>?5))`,
        ).bind(...asRead(env, lesson), to.from, to.to, packageId),
        ...(packages === null
          ? []
          : [
              creditEntry(env, {
                packageId: packages.to,
                kind: "reserve",
                lessons: -1,
                reason: "Lesson moved here from another package",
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
  by: Changer,
  id: string,
  acceptLate: boolean,
  key: string,
): Promise<Lesson> {
  const { me, lesson } = await readOwn(env, by, id);
  const request = { actor: me, action: "lesson.cancel", target: id, key, input: { acceptLate } };
  await replaySafe(env.DB, request, async () => {
    await limit(env.DB, "lesson-cancel", me.userId, env.now());
    requireChangeable(env, lesson);
    const late = isLate(env, lesson);
    if (late && !acceptLate) throw new Failure("Conflict");
    const { packageId } = lesson;
    const entry =
      packageId === null
        ? []
        : late
          ? [
              creditEntry(env, {
                packageId,
                kind: "consume",
                lessons: 0,
                reason: "Cancelled late by the student",
                actor: me.userId,
                lessonId: id,
              }),
            ]
          : [releaseLessons(env, [id], "Cancelled by the student", me.userId)];
    const jobId = crypto.randomUUID();
    const result = await commitChange(env.DB, {
      ...request,
      reason: late ? "Cancelled late by the student" : "Cancelled by the student",
      now: env.now(),
      writes: [
        env.DB.prepare(`UPDATE lessons AS l SET outcome=?5 WHERE ${UNCHANGED}`).bind(
          ...asRead(env, lesson),
          late ? "late" : null,
        ),
        ...entry,
        queueJob(env, jobId, { kind: "cancel", lessonId: id }),
      ],
    });
    await runJob(env, jobId);
    return result;
  });
  return reread(env, id);
}
