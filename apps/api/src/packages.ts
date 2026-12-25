import type {
  LessonPackage,
  LessonTime,
  Me,
  MyExpiring,
  NewPackage,
  PackageChange,
} from "@bubblychinese/contracts";
import type { D1PreparedStatement } from "@cloudflare/workers-types";
import { dayAt, startOfNextDay } from "./academyTime";
import { memberId, requireAdmin } from "./directory";
import { Failure } from "./failure";
import { firstStart } from "./freeTimes";
import type { ApiEnv } from "./index";
import { commitChange } from "./operations";
import { readRules } from "./rules";
import { readSettings } from "./settings";

const DAY_MS = 86_400_000;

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

// Lessons left in a package are announced this many days before its last one.
const EXPIRY_NOTICE_DAYS = 14;
const lastAnnouncedDay = (env: ApiEnv, timezone: string): string =>
  new Date(Date.parse(dayAt(env.now(), timezone) + "T00:00:00Z") + EXPIRY_NOTICE_DAYS * DAY_MS)
    .toISOString()
    .slice(0, 10);

// Lessons that expire soon, for each student who isn't suspended and each last day. The joins keep
// their order, so that the index on a student's packages finds those that are still valid.
export const expiringSoon = (env: ApiEnv, timezone: string, limit: number): D1PreparedStatement =>
  env.DB.prepare(
    `SELECT s.id AS studentId,s.name,sum(c.lessons) AS lessons,p.last_day AS lastDay
     FROM students s CROSS JOIN packages p ON p.student_id=s.id
       CROSS JOIN credit_entries c ON c.package_id=p.id
     WHERE s.status<>'suspended' AND p.expires_at>?1 AND p.last_day<=?2
     GROUP BY s.id,p.last_day HAVING sum(c.lessons)>0 ORDER BY p.last_day,s.name,s.id LIMIT ?3`,
  ).bind(env.now(), lastAnnouncedDay(env, timezone), limit);

// Doesn't ask Google, so that a page can show it while the calendar can't be reached.
export async function myExpiring(env: ApiEnv, actor: Me): Promise<MyExpiring[]> {
  const [rules, { timezone }] = await Promise.all([readRules(env), readSettings(env)]);
  const { results } = await env.DB.prepare(
    `SELECT sum(c.lessons) AS lessons,p.last_day AS lastDay
     FROM packages p JOIN credit_entries c ON c.package_id=p.id
     WHERE p.student_id=? AND p.expires_at>? AND p.last_day<=?
     GROUP BY p.last_day HAVING sum(c.lessons)>0 ORDER BY p.last_day`,
  )
    .bind(memberId(actor), env.now(), lastAnnouncedDay(env, timezone))
    .all<Omit<MyExpiring, "late">>();
  const firstDay = dayAt(firstStart(env, rules), timezone);
  return results.map(({ lessons, lastDay }) => ({ lessons, lastDay, late: lastDay < firstDay }));
}

export function myPackages(env: ApiEnv, actor: Me): Promise<LessonPackage[]> {
  return packagesOf(env, memberId(actor));
}

export function studentPackages(
  env: ApiEnv,
  actor: Me,
  studentId: string,
): Promise<LessonPackage[]> {
  requireAdmin(actor);
  return packagesOf(env, studentId);
}

interface Covering {
  id: string;
  available: number;
}
interface Valid extends Covering {
  startsOn: string;
  expiresAt: number;
}
// The student's packages that end after a moment. The first to expire comes first.
async function packagesFrom(env: ApiEnv, studentId: string, time: number): Promise<Valid[]> {
  const { results } = await env.DB.prepare(
    `SELECT p.id,p.starts_on AS startsOn,p.expires_at AS expiresAt,sum(c.lessons) AS available
     FROM packages p JOIN credit_entries c ON c.package_id=p.id
     WHERE p.student_id=? AND p.expires_at>? GROUP BY p.id ORDER BY p.expires_at,p.id`,
  )
    .bind(studentId, time)
    .all<Valid>();
  return results;
}
// Asking for the day costs time, and most packages began long before.
const isValidAt = ({ startsOn, expiresAt }: Valid, time: number, timezone: string): boolean =>
  expiresAt > time &&
  (startsOn < new Date(time - DAY_MS).toISOString().slice(0, 10) ||
    startsOn <= dayAt(time, timezone));

// Those that are valid at one moment.
export const packagesOn = async (
  env: ApiEnv,
  studentId: string,
  time: number,
  timezone: string,
): Promise<Covering[]> =>
  (await packagesFrom(env, studentId, time)).filter((each) => isValidAt(each, time, timezone));

// Counts down what several lessons take, each like a single booking would.
export interface Ledger {
  isValid: (packageId: string, time: number) => boolean;
  // Whether a lesson is left for this moment.
  has: (time: number) => boolean;
  // Null if none is left. Then lacks says why, like choosePackage.
  take: (time: number) => { packageId: string | null; lacks: "Validation" | "Conflict" | null };
}
export async function openLedger(
  env: ApiEnv,
  studentId: string,
  from: number,
  timezone: string,
  // The packages that get a lesson back in the same change, once for each.
  returned: readonly string[] = [],
): Promise<Ledger> {
  const packages = await packagesFrom(env, studentId, from);
  for (const each of packages) each.available += returned.filter((id) => id === each.id).length;
  const validAt = (time: number) => packages.filter((each) => isValidAt(each, time, timezone));
  return {
    isValid: (packageId, time) => validAt(time).some(({ id }) => id === packageId),
    has: (time) => validAt(time).some(({ available }) => available > 0),
    take: (time) => {
      const covering = validAt(time);
      const chosen = covering.find(({ available }) => available > 0);
      if (!chosen)
        return { packageId: null, lacks: covering.length === 0 ? "Validation" : "Conflict" };
      chosen.available -= 1;
      return { packageId: chosen.id, lacks: null };
    },
  };
}

// Null if there is none and the lesson may be outstanding. Otherwise Validation: no package covers
// that day, or Conflict: their lessons are used up by now.
export function choosePackage(
  covering: readonly Covering[],
  mayBeOutstanding: boolean,
): string | null {
  const chosen = covering.find(({ available }) => available > 0);
  if (!chosen && mayBeOutstanding) return null;
  if (!chosen) throw new Failure(covering.length === 0 ? "Validation" : "Conflict");
  return chosen.id;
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

// Gives back what these lessons still hold, in one package or in all. A lesson that was given back
// or used stays as it is.
export const releaseLessons = (
  env: ApiEnv,
  lessonIds: readonly string[],
  reason: string,
  actor: string,
  packageId: string | null = null,
): D1PreparedStatement =>
  env.DB.prepare(
    `INSERT INTO credit_entries (id,package_id,kind,lessons,reason,actor,created_at,lesson_id)
     SELECT lower(hex(randomblob(16))),package_id,'release',1,?2,?3,?4,lesson_id
     FROM credit_entries WHERE lesson_id IN (SELECT value FROM json_each(?1))
       AND (?5 IS NULL OR package_id=?5)
     GROUP BY package_id,lesson_id HAVING sum(lessons)<0 AND sum(kind='consume')=0`,
  ).bind(JSON.stringify(lessonIds), reason, actor, env.now(), packageId);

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

// The times at or after a moment (?2) that lessons still reserved in a package (?1) hold. While a
// lesson moves, that is its old and its new one.
const BEYOND = `SELECT lesson_id AS id,starts_at AS startsAt FROM slots
  WHERE starts_at>=?2 AND lesson_id IN (SELECT lesson_id FROM credit_entries
    WHERE package_id=?1 AND lesson_id IS NOT NULL
    GROUP BY lesson_id HAVING sum(lessons)<0 AND sum(kind='consume')=0)`;

export async function lessonsBeyond(
  env: ApiEnv,
  actor: Me,
  packageId: string,
  lastDay: string,
): Promise<LessonTime[]> {
  requireAdmin(actor);
  const found = await env.DB.prepare("SELECT 1 AS found FROM packages WHERE id=?")
    .bind(packageId)
    .first("found");
  if (found === null) throw new Failure("NotFound");
  const { timezone } = await readSettings(env);
  const { results } = await env.DB.prepare(BEYOND + " ORDER BY starts_at")
    .bind(packageId, startOfNextDay(lastDay, timezone))
    .all<LessonTime>();
  return results;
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
            // Changes nothing, and so fails, if it would leave out a reserved lesson.
            env.DB.prepare(
              `UPDATE packages SET last_day=?3,expires_at=?2
               WHERE id=?1 AND (?2>=expires_at OR NOT EXISTS (${BEYOND}))`,
            ).bind(packageId, startOfNextDay(lastDay, timezone), lastDay),
          ]),
    ],
  });
  return packagesOf(env, current.student_id);
}
