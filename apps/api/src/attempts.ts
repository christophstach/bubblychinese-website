import type { Exchange, Portal } from "@bubblychinese/contracts";
import { Failure } from "./failure";
import type { ApiEnv } from "./index";
import { digest, limit } from "./limits";
import { randomToken } from "./secrets";

const ATTEMPT_MS = 10 * 60_000;

export interface Attempt {
  id: string;
  invitationId: string;
  version: number;
  email: string;
  oauthDigest: string | null;
  portal: Portal;
  expiresAt: number;
}

const cookieName = (portal: Portal) => "__Host-" + portal + ".attempt";

// Student invitations open the members portal. The admin invitation has no student.
const USABLE = `i.revoked_at IS NULL AND i.accepted_at IS NULL AND i.expires_at>?2
  AND ((?3='members' AND s.status IN ('pending','active')) OR (?3='admin' AND i.student_id IS NULL))`;

export async function exchange(
  env: ApiEnv,
  request: Request,
  portal: Portal,
  token: string,
): Promise<{ exchange: Exchange; cookie: string }> {
  const now = env.now();
  await limit(env.DB, "exchange:source", request.headers.get("x-academy-source") ?? "unknown", now);
  const secret = randomToken();
  // One statement, so a link replaced at the same moment cannot produce an attempt.
  const created = await env.DB.prepare(
    `INSERT INTO attempts (id,invitation_id,version,portal,browser_digest,created_at,expires_at)
     SELECT ?4,i.id,i.version,?3,?5,?2,min(i.expires_at,?6)
     FROM invitations i LEFT JOIN students s ON s.id=i.student_id
     WHERE i.digest=?1 AND ${USABLE}
     RETURNING invitation_id,expires_at`,
  )
    .bind(
      await digest(token),
      now,
      portal,
      crypto.randomUUID(),
      await digest(secret),
      now + ATTEMPT_MS,
    )
    .first<{ invitation_id: string; expires_at: number }>();
  if (!created) throw new Failure("NotFound");
  const email = await env.DB.prepare("SELECT email FROM invitations WHERE id=?")
    .bind(created.invitation_id)
    .first<string>("email");
  if (email === null) throw new Failure("NotFound");
  const maxAge = Math.floor((created.expires_at - now) / 1000);
  return {
    exchange: { email, expiresAt: created.expires_at },
    cookie: `${cookieName(portal)}=${secret}; Path=/; Max-Age=${maxAge}; Secure; HttpOnly; SameSite=Lax`,
  };
}

export async function requireAttempt(
  env: ApiEnv,
  headers: Headers,
  portal: Portal,
): Promise<Attempt> {
  const prefix = cookieName(portal) + "=";
  const secret = headers
    .get("cookie")
    ?.split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(prefix))
    ?.slice(prefix.length);
  if (!secret) throw new Failure("NotFound");
  const row = await env.DB.prepare(
    `SELECT a.id,a.invitation_id AS invitationId,a.version,i.email,a.oauth_digest AS oauthDigest,a.portal,a.expires_at AS expiresAt
     FROM attempts a JOIN invitations i ON i.id=a.invitation_id AND i.version=a.version
     LEFT JOIN students s ON s.id=i.student_id
     WHERE a.browser_digest=?1 AND a.portal=?3 AND a.consumed_at IS NULL AND a.expires_at>?2 AND ${USABLE}`,
  )
    .bind(await digest(secret), env.now(), portal)
    .first<Attempt>();
  if (!row) throw new Failure("NotFound");
  return row;
}

// Ties one trip to Google to this attempt. The callback must return the same state.
export async function bindState(env: ApiEnv, attempt: Attempt, state: string): Promise<void> {
  await env.DB.prepare("UPDATE attempts SET oauth_digest=? WHERE id=? AND consumed_at IS NULL")
    .bind(await digest(state), attempt.id)
    .run();
}
