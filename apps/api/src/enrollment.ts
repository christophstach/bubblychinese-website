import type { Portal } from "@bubblychinese/contracts";
import { accept } from "./acceptance";
import { requireAttempt } from "./attempts";
import { Failure } from "./failure";
import type { ApiEnv } from "./index";
import { limitSignIn } from "./limits";
import { hashPassword, verifyPassword } from "./passwords";

interface Existing {
  id: string;
  pending: string | null;
  password: string | null;
}

// Accepts an invitation with a password. The opened link has already proved the address.
// The account and its access are written together, so there is no half-finished account.
export async function enrollWithPassword(
  request: Request,
  env: ApiEnv,
  portal: Portal,
  input: { password: string; name?: string },
): Promise<void> {
  const attempt = await requireAttempt(env, request.headers, portal);
  await limitSignIn(request, env, attempt.email);
  const existing = await env.DB.prepare(
    `SELECT u.id,u.pending_attempt_id AS pending,a.password FROM user u
     LEFT JOIN account a ON a.user_id=u.id AND a.provider_id='credential' WHERE u.email=?`,
  )
    .bind(attempt.email)
    .first<Existing>();
  if (existing && existing.pending === null) {
    // Someone with an account must prove it is theirs. The link alone is not enough.
    if (existing.password === null) throw new Failure("Conflict");
    if ((await verifyPassword(env, input.password, existing.password)) === "invalid")
      throw new Failure("Unauthenticated");
    await accept(env, attempt, existing.id);
    return;
  }
  const name =
    (await env.DB.prepare(
      "SELECT s.name FROM invitations i JOIN students s ON s.id=i.student_id WHERE i.id=?",
    )
      .bind(attempt.invitationId)
      .first<string>("name")) ?? input.name;
  if (name === undefined) throw new Failure("Validation");
  const userId = crypto.randomUUID();
  const now = env.now();
  const password = await hashPassword(env, input.password);
  if (existing)
    // Left over from a trip to Google that never gained access.
    await env.DB.prepare("DELETE FROM user WHERE id=? AND pending_attempt_id IS NOT NULL")
      .bind(existing.id)
      .run();
  await accept(env, attempt, userId, [
    env.DB.prepare(
      `INSERT INTO user (id,name,email,email_verified,created_at,updated_at)
       VALUES (?1,?2,?3,1,?4,?4)`,
    ).bind(userId, name, attempt.email, now),
    env.DB.prepare(
      `INSERT INTO account (id,account_id,provider_id,user_id,password,created_at,updated_at)
       VALUES (?1,?2,'credential',?2,?3,?4,?4)`,
    ).bind(crypto.randomUUID(), userId, password, now),
  ]);
}
