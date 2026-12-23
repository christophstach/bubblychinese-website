import type { Me, Portal, ResetLink } from "@bubblychinese/contracts";
import type { D1PreparedStatement } from "@cloudflare/workers-types";
import { normalizeEmail } from "./db";
import { requireAdmin } from "./directory";
import { Failure } from "./failure";
import type { ApiEnv } from "./index";
import { digest } from "./limits";
import { commitChange } from "./operations";
import { hashPassword } from "./passwords";
import { randomToken, seal } from "./secrets";
import { rolesFor } from "./session";

const REQUEST_MS = 60 * 60_000;
const RESET_MS = 30 * 60_000;
// Ines passes these on by hand, so they last longer than emailed ones.
const HANDED_RESET_MS = 24 * 60 * 60_000;
const BATCH = 5;

const resetId = async (portal: Portal, token: string) =>
  "reset:" + portal + ":" + (await digest(token));

const remember = (env: ApiEnv, identifier: string, value: string, lifetime: number) =>
  env.DB.prepare("INSERT INTO verification (id,identifier,value,expires_at) VALUES (?,?,?,?)").bind(
    crypto.randomUUID(),
    identifier,
    value,
    env.now() + lifetime,
  );

export const dropResets = (env: ApiEnv, userId: string): D1PreparedStatement[] => [
  env.DB.prepare("DELETE FROM verification WHERE value=? AND identifier LIKE 'reset:%'").bind(
    userId,
  ),
];

// Only notes the address. The schedule looks it up later, so neither the answer nor
// its timing shows whether an account exists.
export async function requestRecovery(env: ApiEnv, portal: Portal, email: string): Promise<void> {
  await remember(
    env,
    "recover:" + portal + ":" + crypto.randomUUID(),
    normalizeEmail(email),
    REQUEST_MS,
  ).run();
}

interface RequestRow {
  id: string;
  identifier: string;
  email: string;
  user_id: string | null;
  has_password: number;
}

async function prepare(env: ApiEnv, row: RequestRow): Promise<void> {
  const portal: Portal = row.identifier.startsWith("recover:admin:") ? "admin" : "members";
  const done = env.DB.prepare("DELETE FROM verification WHERE id=?").bind(row.id);
  if (row.user_id === null || (await rolesFor(env.DB, row.user_id, portal)).roles.length === 0) {
    await done.run();
    return;
  }
  const token = randomToken();
  const id = crypto.randomUUID();
  const now = env.now();
  await env.DB.batch([
    done,
    ...dropResets(env, row.user_id),
    ...(row.has_password === 1
      ? [remember(env, await resetId(portal, token), row.user_id, RESET_MS)]
      : []),
    // The unique delivery key undoes all of this if another run got here first.
    env.DB.prepare(
      `INSERT INTO outbox (id,delivery_key,user_id,purpose,version,ciphertext,next_attempt,created_at,expires_at)
       VALUES (?1,?2,?3,?4,1,?5,?6,?6,?7)`,
    ).bind(
      id,
      "recovery:" + row.id,
      row.user_id,
      (row.has_password === 1 ? "reset:" : "google-help:") + portal,
      await seal(env.MAIL_SECRET, id, token),
      now,
      now + RESET_MS,
    ),
  ]);
}

export async function prepareRecoveries(env: ApiEnv): Promise<void> {
  const { results } = await env.DB.prepare(
    `SELECT v.id,v.identifier,v.value AS email,u.id AS user_id,
       EXISTS (SELECT 1 FROM account a WHERE a.user_id=u.id AND a.provider_id='credential') AS has_password
     FROM verification v LEFT JOIN user u ON u.email=v.value
     WHERE v.identifier LIKE 'recover:%' AND v.expires_at>? ORDER BY v.created_at LIMIT ${BATCH}`,
  )
    .bind(env.now())
    .all<RequestRow>();
  await Promise.all(results.map((row) => prepare(env, row)));
}

// Makes a reset link for Ines to send herself. It replaces every earlier one.
export async function createResetLink(
  env: ApiEnv,
  actor: Me,
  studentId: string,
): Promise<ResetLink> {
  requireAdmin(actor);
  const student = await env.DB.prepare(
    `SELECT s.status,s.user_id,
       EXISTS (SELECT 1 FROM account a WHERE a.user_id=s.user_id AND a.provider_id='credential') AS has_password
     FROM students s WHERE s.id=?`,
  )
    .bind(studentId)
    .first<{ status: string; user_id: string | null; has_password: number }>();
  if (!student) throw new Failure("NotFound");
  if (student.status !== "active" || student.user_id === null || student.has_password === 0)
    throw new Failure("Conflict");
  const token = randomToken();
  const now = env.now();
  await env.DB.batch(dropResets(env, student.user_id));
  await commitChange(env.DB, {
    actor,
    action: "account.reset-link",
    target: studentId,
    key: crypto.randomUUID(),
    input: null,
    reason: "Reset link made by the administrator",
    now,
    writes: [remember(env, await resetId("members", token), student.user_id, HANDED_RESET_MS)],
  });
  return {
    link: env.ORIGINS.members + "/reset#" + token,
    expiresAt: now + HANDED_RESET_MS,
  };
}

export async function completeRecovery(
  env: ApiEnv,
  portal: Portal,
  token: string,
  password: string,
): Promise<void> {
  const identifier = await resetId(portal, token);
  const now = env.now();
  const userId = await env.DB.prepare(
    "SELECT value FROM verification WHERE identifier=? AND expires_at>?",
  )
    .bind(identifier, now)
    .first<string>("value");
  if (userId === null) throw new Failure("NotFound");
  await commitChange(env.DB, {
    actor: { userId },
    action: "account.recover",
    target: userId,
    key: crypto.randomUUID(),
    input: null,
    reason: "Reset link used",
    now,
    writes: [
      env.DB.prepare("DELETE FROM verification WHERE identifier=?").bind(identifier),
      env.DB.prepare(
        "UPDATE account SET password=?,updated_at=? WHERE user_id=? AND provider_id='credential'",
      ).bind(await hashPassword(env, password), now, userId),
    ],
    cleanup: [
      env.DB.prepare("DELETE FROM session WHERE user_id=?").bind(userId),
      ...dropResets(env, userId),
    ],
  });
}
