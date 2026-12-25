import type {
  LessonPackage,
  LessonTime,
  Me,
  MyExpiring,
  NewPackage,
  PackageChange,
} from "@bubblychinese/contracts";
import type { D1PreparedStatement } from "@cloudflare/workers-types";
import {
  and,
  asc,
  desc,
  eq,
  gt,
  gte,
  inArray,
  isNotNull,
  lte,
  ne,
  notExists,
  or,
  sql,
} from "drizzle-orm";
import { Context, type Effect, Layer } from "effect";
import { dayAt, startOfNextDay } from "./academyTime";
import { commitChange } from "./batch";
import { openDb, type Db } from "./db";
import { memberId, requireAdmin } from "./directory";
import { Failure } from "./failure";
import { firstStart } from "./freeTimes";
import type { ApiEnv } from "./index";
import { readRules } from "./rules";
import { fromPromise } from "./runtime";
import { students } from "./schema/academy";
import { slots } from "./schema/lessons";
import { creditEntries, orders, packages } from "./schema/orders";
import { readSettings } from "./settings";

const DAY_MS = 86_400_000;

export async function packagesOf(env: ApiEnv, studentId: string): Promise<LessonPackage[]> {
  const now = env.now();
  const rows = await openDb(env.DB)
    .select({
      id: packages.id,
      reference: orders.reference,
      startsOn: packages.startsOn,
      lastDay: packages.lastDay,
      expiresAt: packages.expiresAt,
      available: sql<number>`sum(${creditEntries.lessons})`.mapWith(Number),
      granted:
        sql<number>`sum(CASE ${creditEntries.kind} WHEN 'grant' THEN ${creditEntries.lessons} ELSE 0 END)`.mapWith(
          Number,
        ),
    })
    .from(packages)
    .innerJoin(creditEntries, eq(creditEntries.packageId, packages.id))
    .leftJoin(orders, eq(orders.id, packages.orderId))
    .where(eq(packages.studentId, studentId))
    .groupBy(packages.id)
    .orderBy(desc(packages.expiresAt), asc(packages.id))
    .all();
  return rows.map((row) => ({
    id: row.id,
    reference: row.reference,
    granted: row.granted,
    available: row.available,
    startsOn: row.startsOn,
    lastDay: row.lastDay,
    expired: row.expiresAt <= now,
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
export const expiringSoon = (env: ApiEnv, timezone: string, limit: number) =>
  openDb(env.DB)
    .select({
      studentId: students.id,
      name: students.name,
      lessons: sql<number>`sum(${creditEntries.lessons})`.mapWith(Number),
      lastDay: packages.lastDay,
    })
    .from(students)
    .crossJoin(packages)
    .crossJoin(creditEntries)
    .where(
      and(
        eq(packages.studentId, students.id),
        eq(creditEntries.packageId, packages.id),
        ne(students.status, "suspended"),
        gt(packages.expiresAt, env.now()),
        lte(packages.lastDay, lastAnnouncedDay(env, timezone)),
      ),
    )
    .groupBy(students.id, packages.lastDay)
    .having(sql`sum(${creditEntries.lessons}) > 0`)
    .orderBy(asc(packages.lastDay), asc(students.name), asc(students.id))
    .limit(limit);

// Temporary for unmigrated Task 9 callers; remove once adminLessons moves to batch.ts.
export const legacyExpiringSoon = (
  env: ApiEnv,
  timezone: string,
  limit: number,
): D1PreparedStatement =>
  env.DB.prepare(
    `SELECT s.id AS studentId,s.name,sum(c.lessons) AS lessons,p.last_day AS lastDay
     FROM students s CROSS JOIN packages p ON p.student_id=s.id
       CROSS JOIN credit_entries c ON c.package_id=p.id
     WHERE s.status<>'suspended' AND p.expires_at>?1 AND p.last_day<=?2
     GROUP BY s.id,p.last_day HAVING sum(c.lessons)>0 ORDER BY p.last_day,s.name,s.id LIMIT ?3`,
  ).bind(env.now(), lastAnnouncedDay(env, timezone), limit);

// Doesn't ask Google, so that a page can show it while the calendar can't be reached.
export async function myExpiring(env: ApiEnv, actor: Me): Promise<MyExpiring[]> {
  const studentId = memberId(actor);
  const [rules, { timezone }] = await Promise.all([readRules(env), readSettings(env)]);
  const rows = await openDb(env.DB)
    .select({
      lessons: sql<number>`sum(${creditEntries.lessons})`.mapWith(Number),
      lastDay: packages.lastDay,
    })
    .from(packages)
    .innerJoin(creditEntries, eq(creditEntries.packageId, packages.id))
    .where(
      and(
        eq(packages.studentId, studentId),
        gt(packages.expiresAt, env.now()),
        lte(packages.lastDay, lastAnnouncedDay(env, timezone)),
      ),
    )
    .groupBy(packages.lastDay)
    .having(sql`sum(${creditEntries.lessons}) > 0`)
    .orderBy(asc(packages.lastDay))
    .all();
  const firstDay = dayAt(firstStart(env, rules), timezone);
  return rows.map(({ lessons, lastDay }) => ({ lessons, lastDay, late: lastDay < firstDay }));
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
function packagesFrom(env: ApiEnv, studentId: string, time: number): Promise<Valid[]> {
  return openDb(env.DB)
    .select({
      id: packages.id,
      startsOn: packages.startsOn,
      expiresAt: packages.expiresAt,
      available: sql<number>`sum(${creditEntries.lessons})`.mapWith(Number),
    })
    .from(packages)
    .innerJoin(creditEntries, eq(creditEntries.packageId, packages.id))
    .where(and(eq(packages.studentId, studentId), gt(packages.expiresAt, time)))
    .groupBy(packages.id)
    .orderBy(asc(packages.expiresAt), asc(packages.id))
    .all();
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
  const validPackages = await packagesFrom(env, studentId, from);
  for (const each of validPackages)
    each.available += returned.filter((id) => id === each.id).length;
  const validAt = (time: number) => validPackages.filter((each) => isValidAt(each, time, timezone));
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
// Synchronous so the builder joins a batch instead of executing on await.
export const creditEntry = (env: ApiEnv, entry: Entry) => {
  const db = openDb(env.DB);
  const now = env.now();
  const id = crypto.randomUUID();
  const lessonId = entry.lessonId ?? null;
  return db.insert(creditEntries).select((qb) =>
    qb
      .select({
        id: sql<string>`${id}`.as("id"),
        packageId: sql<string>`${entry.packageId}`.as("package_id"),
        kind: sql<Entry["kind"]>`${entry.kind}`.as("kind"),
        lessons: sql<number>`${entry.lessons}`.as("lessons"),
        reason: sql<string>`${entry.reason}`.as("reason"),
        actor: sql<string>`${entry.actor}`.as("actor"),
        createdAt: sql<number>`${now}`.as("created_at"),
        lessonId: sql<string | null>`${lessonId}`.as("lesson_id"),
      })
      .from(packages)
      .where(
        and(
          eq(packages.id, entry.packageId),
          sql`${entry.lessons} + (SELECT coalesce(sum(${creditEntries.lessons}), 0) FROM ${creditEntries} WHERE ${creditEntries.packageId} = ${entry.packageId}) >= 0`,
        ),
      ),
  );
};

// Temporary for unmigrated Task 9/11 callers; remove once they move to batch.ts.
export const legacyCreditEntry = (env: ApiEnv, entry: Entry): D1PreparedStatement =>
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
) => {
  const db = openDb(env.DB);
  const now = env.now();
  const ids = JSON.stringify(lessonIds);
  return db.insert(creditEntries).select((qb) =>
    qb
      .select({
        id: sql<string>`lower(hex(randomblob(16)))`.as("id"),
        packageId: creditEntries.packageId,
        kind: sql<"release">`'release'`.as("kind"),
        lessons: sql<number>`1`.as("lessons"),
        reason: sql<string>`${reason}`.as("reason"),
        actor: sql<string>`${actor}`.as("actor"),
        createdAt: sql<number>`${now}`.as("created_at"),
        lessonId: creditEntries.lessonId,
      })
      .from(creditEntries)
      .where(
        and(
          sql`${creditEntries.lessonId} IN (SELECT value FROM json_each(${ids}))`,
          packageId === null ? undefined : eq(creditEntries.packageId, packageId),
        ),
      )
      .groupBy(creditEntries.packageId, creditEntries.lessonId)
      .having(
        and(
          sql`sum(${creditEntries.lessons}) < 0`,
          sql`sum(${creditEntries.kind} = 'consume') = 0`,
        ),
      ),
  );
};

// Temporary for unmigrated Task 9/11 callers; remove once they move to batch.ts.
export const legacyReleaseLessons = (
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
  const db = openDb(env.DB);
  const found = await db
    .select({ id: students.id })
    .from(students)
    .where(eq(students.id, studentId))
    .get();
  if (!found) throw new Failure("NotFound");
  const { timezone } = await readSettings(env);
  const packageId = crypto.randomUUID();
  const now = env.now();
  await commitChange(db, {
    actor,
    action: "package.add",
    target: studentId,
    key,
    input,
    reason: input.reason,
    now,
    writes: [
      db.insert(packages).values({
        id: packageId,
        studentId,
        startsOn: input.startsOn,
        lastDay: input.lastDay,
        expiresAt: startOfNextDay(input.lastDay, timezone),
        createdAt: now,
      }),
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

// The times at or after a moment that lessons still reserved in a package hold. While a lesson
// moves, that is its old and its new one.
const reservedIn = (db: Db, packageId: string) =>
  db
    .select({ lessonId: sql<string>`${creditEntries.lessonId}`.as("lesson_id") })
    .from(creditEntries)
    .where(and(eq(creditEntries.packageId, packageId), isNotNull(creditEntries.lessonId)))
    .groupBy(creditEntries.lessonId)
    .having(
      and(sql`sum(${creditEntries.lessons}) < 0`, sql`sum(${creditEntries.kind} = 'consume') = 0`),
    );

export async function lessonsBeyond(
  env: ApiEnv,
  actor: Me,
  packageId: string,
  lastDay: string,
): Promise<LessonTime[]> {
  requireAdmin(actor);
  const db = openDb(env.DB);
  const found = await db
    .select({ id: packages.id })
    .from(packages)
    .where(eq(packages.id, packageId))
    .get();
  if (!found) throw new Failure("NotFound");
  const { timezone } = await readSettings(env);
  return db
    .select({ id: slots.lessonId, startsAt: slots.startsAt })
    .from(slots)
    .where(
      and(
        gte(slots.startsAt, startOfNextDay(lastDay, timezone)),
        inArray(slots.lessonId, reservedIn(db, packageId)),
      ),
    )
    .orderBy(asc(slots.startsAt))
    .all();
}

export async function changePackage(
  env: ApiEnv,
  actor: Me,
  packageId: string,
  input: PackageChange,
  key: string,
): Promise<LessonPackage[]> {
  requireAdmin(actor);
  const db = openDb(env.DB);
  const current = await db
    .select({
      studentId: packages.studentId,
      startsOn: packages.startsOn,
      lastDay: packages.lastDay,
    })
    .from(packages)
    .where(eq(packages.id, packageId))
    .get();
  if (!current) throw new Failure("NotFound");
  const { lessons, lastDay, reason } = input;
  if (lastDay < current.startsOn || (lessons === 0 && lastDay === current.lastDay))
    throw new Failure("Validation");
  const { timezone } = await readSettings(env);
  const expiresAt = startOfNextDay(lastDay, timezone);
  await commitChange(db, {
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
      ...(lastDay === current.lastDay
        ? []
        : [
            // Changes nothing, and so fails, if it would leave out a reserved lesson.
            db
              .update(packages)
              .set({ lastDay, expiresAt })
              .where(
                and(
                  eq(packages.id, packageId),
                  or(
                    gte(sql`${expiresAt}`, packages.expiresAt),
                    notExists(
                      db
                        .select({ id: slots.lessonId })
                        .from(slots)
                        .where(
                          and(
                            gte(slots.startsAt, expiresAt),
                            inArray(slots.lessonId, reservedIn(db, packageId)),
                          ),
                        ),
                    ),
                  ),
                ),
              ),
          ]),
    ],
  });
  return packagesOf(env, current.studentId);
}

interface PackagesOperations {
  readonly myExpiring: (actor: Me) => Effect.Effect<MyExpiring[], Failure>;
  readonly mine: (actor: Me) => Effect.Effect<LessonPackage[], Failure>;
  readonly forStudent: (actor: Me, studentId: string) => Effect.Effect<LessonPackage[], Failure>;
  readonly add: (
    actor: Me,
    studentId: string,
    input: NewPackage,
    key: string,
  ) => Effect.Effect<LessonPackage[], Failure>;
  readonly change: (
    actor: Me,
    packageId: string,
    input: PackageChange,
    key: string,
  ) => Effect.Effect<LessonPackage[], Failure>;
  readonly beyond: (
    actor: Me,
    packageId: string,
    lastDay: string,
  ) => Effect.Effect<LessonTime[], Failure>;
}
export class Packages extends Context.Service<Packages, PackagesOperations>()("academy/Packages") {
  static layer(env: ApiEnv): Layer.Layer<Packages> {
    return Layer.succeed(Packages, {
      myExpiring: (actor) => fromPromise(() => myExpiring(env, actor)),
      mine: (actor) => fromPromise(() => myPackages(env, actor)),
      forStudent: (actor, studentId) => fromPromise(() => studentPackages(env, actor, studentId)),
      add: (actor, studentId, input, key) =>
        fromPromise(() => addPackage(env, actor, studentId, input, key)),
      change: (actor, packageId, input, key) =>
        fromPromise(() => changePackage(env, actor, packageId, input, key)),
      beyond: (actor, packageId, lastDay) =>
        fromPromise(() => lessonsBeyond(env, actor, packageId, lastDay)),
    });
  }
}
