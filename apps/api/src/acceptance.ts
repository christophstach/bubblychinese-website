import { and, desc, eq, gt, inArray, isNull, ne, notExists, or, sql } from "drizzle-orm";
import type { Attempt } from "./attempts";
import { commitChange, type Write } from "./batch";
import { normalizeEmail, openDb, type Db } from "./db";
import { Failure } from "./failure";
import type { ApiEnv } from "./index";
import { dropProofs, openInvitation } from "./invitations";
import { invitations, outbox, roles, students } from "./schema/academy";
import { user } from "./schema/auth";

const memberWrites = (db: Db, now: number, userId: string, studentId: string): Write[] => [
  db
    .update(students)
    .set({ userId, status: "active" })
    .where(
      and(
        eq(students.id, studentId),
        ne(students.status, "suspended"),
        or(isNull(students.userId), eq(students.userId, userId)),
      ),
    ),
  db
    .insert(roles)
    .values({ userId, role: "member", createdAt: now })
    .onConflictDoUpdate({
      target: [roles.userId, roles.role],
      set: { role: sql`excluded.role` },
    }),
];

const noAdmin = (db: Db) =>
  notExists(db.select({ userId: roles.userId }).from(roles).where(eq(roles.role, "admin")));

// An existing administrator closes this path.
const adminWrites = (db: Db, now: number, userId: string): Write[] => [
  db.insert(roles).select((qb) =>
    qb
      .select({
        userId: sql`${userId}`.mapWith(roles.userId).as("user_id"),
        role: sql`'admin'`.mapWith(roles.role).as("role"),
        createdAt: sql`${now}`.mapWith(roles.createdAt).as("created_at"),
      })
      .from(sql`(SELECT 1)`)
      .where(noAdmin(db)),
  ),
];

// Grants access, or changes nothing.
// Writes in account create the user first, in the same batch.
export async function accept(
  env: ApiEnv,
  attempt: Attempt,
  userId: string,
  account: Write[] = [],
): Promise<void> {
  const db = openDb(env.DB);
  const now = env.now();
  const invitation = await db
    .select({ studentId: invitations.studentId })
    .from(invitations)
    .where(eq(invitations.id, attempt.invitationId))
    .get();
  if (!invitation) throw new Failure("NotFound");
  const { studentId } = invitation;
  const userEmail = db.select({ email: user.email }).from(user).where(eq(user.id, userId));
  const consume = db
    .update(invitations)
    .set({ acceptedAt: now, acceptedBy: userId })
    .where(
      and(
        eq(invitations.id, attempt.invitationId),
        eq(invitations.version, attempt.version),
        inArray(invitations.email, userEmail),
        gt(invitations.expiresAt, now),
        isNull(invitations.revokedAt),
        isNull(invitations.acceptedAt),
      ),
    );
  await commitChange(db, {
    actor: { userId },
    action: "invitation.accept",
    target: attempt.invitationId,
    key: attempt.id,
    input: { studentId },
    reason: account.length > 0 ? "Accepted with a new password" : "Accepted with an account",
    now,
    writes: [
      ...account,
      consume,
      ...(studentId === null
        ? adminWrites(db, now, userId)
        : memberWrites(db, now, userId, studentId)),
      db.update(user).set({ pendingAttemptId: null }).where(eq(user.id, userId)),
    ],
    cleanup: dropProofs(db, now, attempt.invitationId),
  });
}

export const awaitsAdmin = async (env: ApiEnv): Promise<boolean> => {
  if (!env.ADMIN_EMAIL?.trim()) return false;
  const admin = await openDb(env.DB)
    .select({ userId: roles.userId })
    .from(roles)
    .where(eq(roles.role, "admin"))
    .get();
  return admin === undefined;
};

// The configured address needs no invitation while nobody administers the academy.
export const isFirstAdmin = async (env: ApiEnv, email: string): Promise<boolean> =>
  normalizeEmail(env.ADMIN_EMAIL ?? "") === normalizeEmail(email) && (await awaitsAdmin(env));

export async function claimFirstAdmin(env: ApiEnv, userId: string): Promise<void> {
  const db = openDb(env.DB);
  const found = await db
    .select({ email: user.email })
    .from(user)
    .where(and(eq(user.id, userId), eq(user.emailVerified, true)))
    .get();
  if (!found || !(await isFirstAdmin(env, found.email))) return;
  const now = env.now();
  await commitChange(db, {
    actor: { userId },
    action: "admin.first-sign-in",
    target: userId,
    key: crypto.randomUUID(),
    input: null,
    reason: "The configured address signed in first",
    now,
    writes: adminWrites(db, now, userId),
  });
}

// Invites the configured administrator until one exists. Runs only on the schedule.
export async function ensureBootstrap(
  env: ApiEnv,
): Promise<"issued" | "already-issued" | "closed" | "not-configured"> {
  const email = env.ADMIN_EMAIL ? normalizeEmail(env.ADMIN_EMAIL) : "";
  if (!email) return "not-configured";
  const db = openDb(env.DB);
  const now = env.now();
  const admin = await db
    .select({ userId: roles.userId })
    .from(roles)
    .where(eq(roles.role, "admin"))
    .get();
  if (admin !== undefined) return "closed";
  const latest = await db
    .select({
      id: invitations.id,
      version: invitations.version,
      email: invitations.email,
      expiresAt: invitations.expiresAt,
      revokedAt: invitations.revokedAt,
      acceptedAt: invitations.acceptedAt,
      undelivered: sql`EXISTS (
        SELECT 1 FROM ${outbox}
        WHERE ${outbox.invitationId}=${invitations.id} AND ${outbox.state}='failed'
      )`.mapWith(Number),
    })
    .from(invitations)
    .where(isNull(invitations.studentId))
    .orderBy(desc(invitations.createdAt), desc(invitations.version))
    .get();
  const open = latest && latest.revokedAt === null && latest.acceptedAt === null ? latest : null;
  // A failed delivery would otherwise lock everyone out until the link expires.
  if (open?.email === email && open.expiresAt > now && open.undelivered === 0)
    return "already-issued";
  const { id, writes } = await openInvitation(db, env, {
    studentId: null,
    email,
    version: (latest?.version ?? 0) + 1,
    replaces: open?.id ?? null,
  });
  await commitChange(db, {
    actor: { userId: "system" },
    action: "admin.bootstrap",
    target: email,
    key: id,
    input: { email },
    reason: "No administrator exists yet",
    now,
    writes,
    cleanup: open ? dropProofs(db, now, open.id) : [],
  });
  return "issued";
}
