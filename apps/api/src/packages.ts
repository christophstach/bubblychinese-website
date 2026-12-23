import type { LessonPackage, Me, NewPackage, PackageChange } from "@bubblychinese/contracts";
import type { D1PreparedStatement } from "@cloudflare/workers-types";
import { startOfNextDay } from "./academyTime";
import { requireAdmin } from "./directory";
import { Failure } from "./failure";
import type { ApiEnv } from "./index";
import { commitChange } from "./operations";
import { readSettings } from "./settings";

interface PackageRow {
  id: string;
  reference: string | null;
  granted: number;
  available: number;
  starts_on: string;
  last_day: string;
  expires_at: number;
}

export async function packagesOf(env: ApiEnv, studentId: string): Promise<LessonPackage[]> {
  const { results } = await env.DB.prepare(
    `SELECT p.id,o.reference,p.starts_on,p.last_day,p.expires_at,
       sum(c.lessons) AS available,
       sum(CASE c.kind WHEN 'grant' THEN c.lessons ELSE 0 END) AS granted
     FROM packages p JOIN credit_entries c ON c.package_id=p.id
     LEFT JOIN orders o ON o.id=p.order_id
     WHERE p.student_id=? GROUP BY p.id ORDER BY p.expires_at DESC,p.id`,
  )
    .bind(studentId)
    .all<PackageRow>();
  return results.map((row) => ({
    id: row.id,
    reference: row.reference,
    granted: row.granted,
    available: row.available,
    startsOn: row.starts_on,
    lastDay: row.last_day,
    expired: row.expires_at <= env.now(),
  }));
}

export function myPackages(env: ApiEnv, actor: Me): Promise<LessonPackage[]> {
  if (actor.portal !== "members" || actor.studentId === null) throw new Failure("Forbidden");
  return packagesOf(env, actor.studentId);
}

export function studentPackages(
  env: ApiEnv,
  actor: Me,
  studentId: string,
): Promise<LessonPackage[]> {
  requireAdmin(actor);
  return packagesOf(env, studentId);
}

type Entry = {
  packageId: string;
  // reserve counts -1, release 1 and consume 0, so the sum stays what can be booked.
  lessons: number;
  reason: string;
  actor: string;
} & (
  | { kind: "grant" | "correct"; lessonId?: never }
  | { kind: "reserve" | "release" | "consume"; lessonId: string }
);

// Changes nothing if the balance would drop below zero, so two changes at once can't overdraw it.
export const creditEntry = (env: ApiEnv, entry: Entry): D1PreparedStatement =>
  env.DB.prepare(
    `INSERT INTO credit_entries (id,package_id,kind,lessons,reason,actor,created_at,lesson_id)
     SELECT ?1,?2,?3,?4,?5,?6,?7,?8
     WHERE ?4+(SELECT coalesce(sum(lessons),0) FROM credit_entries WHERE package_id=?2)>=0`,
  ).bind(
    crypto.randomUUID(),
    entry.packageId,
    entry.kind,
    entry.lessons,
    entry.reason,
    entry.actor,
    env.now(),
    entry.lessonId ?? null,
  );

// Gives back what these lessons still hold. A lesson that was given back or used stays as it is.
export const releaseLessons = (
  env: ApiEnv,
  lessonIds: readonly string[],
  reason: string,
  actor: string,
): D1PreparedStatement =>
  env.DB.prepare(
    `INSERT INTO credit_entries (id,package_id,kind,lessons,reason,actor,created_at,lesson_id)
     SELECT lower(hex(randomblob(16))),package_id,'release',1,?2,?3,?4,lesson_id
     FROM credit_entries WHERE lesson_id IN (SELECT value FROM json_each(?1))
     GROUP BY package_id,lesson_id HAVING sum(lessons)<0 AND sum(kind='consume')=0`,
  ).bind(JSON.stringify(lessonIds), reason, actor, env.now());

// For lessons bought before the platform, or given without an order.
export async function addPackage(
  env: ApiEnv,
  actor: Me,
  studentId: string,
  input: NewPackage,
  key: string,
): Promise<LessonPackage[]> {
  requireAdmin(actor);
  if (input.lastDay < input.startsOn) throw new Failure("Validation");
  const found = await env.DB.prepare("SELECT 1 AS found FROM students WHERE id=?")
    .bind(studentId)
    .first("found");
  if (found === null) throw new Failure("NotFound");
  const { timezone } = await readSettings(env);
  const packageId = crypto.randomUUID();
  const now = env.now();
  await commitChange(env.DB, {
    actor,
    action: "package.add",
    target: studentId,
    key,
    input,
    reason: input.reason,
    now,
    writes: [
      env.DB.prepare(
        `INSERT INTO packages (id,student_id,starts_on,last_day,expires_at,created_at)
         VALUES (?,?,?,?,?,?)`,
      ).bind(
        packageId,
        studentId,
        input.startsOn,
        input.lastDay,
        startOfNextDay(input.lastDay, timezone),
        now,
      ),
      creditEntry(env, {
        packageId,
        kind: "grant",
        lessons: input.lessons,
        reason: input.reason,
        actor: actor.userId,
      }),
    ],
  });
  return packagesOf(env, studentId);
}

export async function changePackage(
  env: ApiEnv,
  actor: Me,
  packageId: string,
  input: PackageChange,
  key: string,
): Promise<LessonPackage[]> {
  requireAdmin(actor);
  const current = await env.DB.prepare(
    "SELECT student_id,starts_on,last_day FROM packages WHERE id=?",
  )
    .bind(packageId)
    .first<{ student_id: string; starts_on: string; last_day: string }>();
  if (!current) throw new Failure("NotFound");
  const { lessons, lastDay, reason } = input;
  if (lastDay < current.starts_on || (lessons === 0 && lastDay === current.last_day))
    throw new Failure("Validation");
  const { timezone } = await readSettings(env);
  await commitChange(env.DB, {
    actor,
    action: "package.change",
    target: packageId,
    key,
    input,
    reason,
    now: env.now(),
    writes: [
      ...(lessons === 0
        ? []
        : [creditEntry(env, { packageId, kind: "correct", lessons, reason, actor: actor.userId })]),
      ...(lastDay === current.last_day
        ? []
        : [
            env.DB.prepare("UPDATE packages SET last_day=?,expires_at=? WHERE id=?").bind(
              lastDay,
              startOfNextDay(lastDay, timezone),
              packageId,
            ),
          ]),
    ],
  });
  return packagesOf(env, current.student_id);
}
