import type { Me, Portal, ResetLink } from "@bubblychinese/contracts";
import { and, asc, eq, exists, gt, like, ne, notExists, sql, type SQL } from "drizzle-orm";
import { commitChange, type Write } from "./batch";
import { normalizeEmail, openDb, type Db } from "./db";
import { requireAdmin } from "./directory";
import { Failure } from "./failure";
import type { ApiEnv } from "./index";
import { digest } from "./limits";
import { cancelRecoveryMail, queueRecovery, type RecoveryPurpose } from "./outbox";
import { hashPassword } from "./passwords";
import { outbox, students } from "./schema/academy";
import { account, session, user, verification } from "./schema/auth";
import { randomToken, seal } from "./secrets";
import { rolesFor } from "./session";

const REQUEST_MS = 60 * 60_000;
const RESET_MS = 30 * 60_000;
// Ines passes these on by hand, so they last longer than emailed ones.
const HANDED_RESET_MS = 24 * 60 * 60_000;
const BATCH = 5;

const resetId = async (portal: Portal, token: string) =>
  "reset:" + portal + ":" + (await digest(token));

// Synchronous so the builder joins a batch instead of executing on await.
const remember = (
  db: Db,
  identifier: string,
  value: string,
  expiresAt: number,
  id: string = crypto.randomUUID(),
) =>
  db.insert(verification).values({
    id,
    identifier,
    value,
    expiresAt: new Date(expiresAt),
  });

// Ends the person's reset links, or only some of them, and stops emails that still wait.
export const dropResets = (db: Db, userId: string, only?: SQL): Write[] => [
  db
    .delete(verification)
    .where(and(eq(verification.value, userId), like(verification.identifier, "reset:%"), only)),
  cancelRecoveryMail(db, userId),
];

// An emailed link has the ID of its email. One that Ines passes on has no email.
const isEmailed = (db: Db) =>
  exists(db.select({ id: outbox.id }).from(outbox).where(eq(outbox.id, verification.id)));

// Only notes the address. The schedule looks it up later, so neither the answer nor
// its timing shows whether an account exists.
export async function requestRecovery(env: ApiEnv, portal: Portal, email: string): Promise<void> {
  await remember(
    openDb(env.DB),
    "recover:" + portal + ":" + crypto.randomUUID(),
    normalizeEmail(email),
    env.now() + REQUEST_MS,
  ).run();
}

interface RequestRow {
  id: string;
  identifier: string;
  userId: string;
  hasPassword: number;
}

async function prepare(db: Db, env: ApiEnv, row: RequestRow): Promise<void> {
  const portal: Portal = row.identifier.startsWith("recover:admin:") ? "admin" : "members";
  const done = db.delete(verification).where(eq(verification.id, row.id));
  if ((await rolesFor(env.DB, row.userId, portal)).roles.length === 0) {
    await done.run();
    return;
  }
  const token = randomToken();
  const id = crypto.randomUUID();
  const now = env.now();
  const expiresAt = now + RESET_MS;
  const purpose: RecoveryPurpose =
    row.hasPassword === 1 ? `reset:${portal}` : `google-help:${portal}`;
  const [identifier, ciphertext] = await Promise.all([
    row.hasPassword === 1 ? resetId(portal, token) : Promise.resolve(null),
    seal(env.MAIL_SECRET, id, token),
  ]);
  await db.batch([
    done,
    // Anyone can ask for an email, so this must not end a link that Ines has passed on.
    ...dropResets(db, row.userId, isEmailed(db)),
    ...(identifier === null ? [] : [remember(db, identifier, row.userId, expiresAt, id)]),
    // The unique delivery key undoes all of this if another run got here first.
    queueRecovery(db, {
      id,
      requestId: row.id,
      userId: row.userId,
      purpose,
      ciphertext,
      now,
      expiresAt,
    }),
  ]);
}

export async function prepareRecoveries(env: ApiEnv): Promise<void> {
  const db = openDb(env.DB);
  const isRequest = like(verification.identifier, "recover:%");
  // First, so that addresses without an account take no places from people who have one.
  await db
    .delete(verification)
    .where(
      and(
        isRequest,
        notExists(db.select({ id: user.id }).from(user).where(eq(user.email, verification.value))),
      ),
    )
    .run();
  const rows = await db
    .select({
      id: verification.id,
      identifier: verification.identifier,
      userId: user.id,
      hasPassword: sql`EXISTS (
        SELECT 1 FROM ${account}
        WHERE ${account.userId}=${user.id} AND ${account.providerId}='credential'
      )`.mapWith(Number),
    })
    .from(verification)
    .innerJoin(user, eq(user.email, verification.value))
    .where(and(isRequest, gt(verification.expiresAt, new Date(env.now()))))
    .orderBy(asc(verification.createdAt))
    .limit(BATCH)
    .all();
  await Promise.all(rows.map((row) => prepare(db, env, row)));
}

// Makes a reset link for Ines to send herself. It replaces every earlier one.
export async function createResetLink(
  env: ApiEnv,
  actor: Me,
  studentId: string,
): Promise<ResetLink> {
  requireAdmin(actor);
  const db = openDb(env.DB);
  const student = await db
    .select({
      status: students.status,
      userId: students.userId,
      hasPassword: sql`EXISTS (
        SELECT 1 FROM ${account}
        WHERE ${account.userId}=${students.userId} AND ${account.providerId}='credential'
      )`.mapWith(Number),
    })
    .from(students)
    .where(eq(students.id, studentId))
    .get();
  if (!student) throw new Failure("NotFound");
  if (student.status !== "active" || student.userId === null || student.hasPassword === 0)
    throw new Failure("Conflict");
  const token = randomToken();
  const now = env.now();
  const expiresAt = now + HANDED_RESET_MS;
  const identifier = await resetId("members", token);
  await commitChange(db, {
    actor,
    action: "account.reset-link",
    target: studentId,
    key: crypto.randomUUID(),
    input: null,
    reason: "Reset link made by the administrator",
    now,
    writes: [remember(db, identifier, student.userId, expiresAt)],
    cleanup: dropResets(db, student.userId, ne(verification.identifier, identifier)),
  });
  return {
    link: env.ORIGINS.members + "/reset#" + token,
    expiresAt,
  };
}

export async function completeRecovery(
  env: ApiEnv,
  portal: Portal,
  token: string,
  password: string,
): Promise<void> {
  const db = openDb(env.DB);
  const identifier = await resetId(portal, token);
  const now = env.now();
  const nowDate = new Date(now);
  const found = await db
    .select({ userId: verification.value })
    .from(verification)
    .where(and(eq(verification.identifier, identifier), gt(verification.expiresAt, nowDate)))
    .get();
  if (!found) throw new Failure("NotFound");
  const { userId } = found;
  const hashed = await hashPassword(env, password);
  await commitChange(db, {
    actor: { userId },
    action: "account.recover",
    target: userId,
    key: crypto.randomUUID(),
    input: null,
    reason: "Reset link used",
    now,
    writes: [
      db
        .delete(verification)
        .where(and(eq(verification.identifier, identifier), gt(verification.expiresAt, nowDate))),
      db
        .update(account)
        .set({ password: hashed, updatedAt: nowDate })
        .where(and(eq(account.userId, userId), eq(account.providerId, "credential"))),
    ],
    cleanup: [db.delete(session).where(eq(session.userId, userId)), ...dropResets(db, userId)],
  });
}
