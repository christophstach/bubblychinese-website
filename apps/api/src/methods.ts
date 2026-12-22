import type { Methods, Portal } from "@bubblychinese/contracts";
import { Failure } from "./failure";
import type { ApiEnv } from "./index";
import { commitChange } from "./operations";
import { hashPassword } from "./passwords";
import { dropResets } from "./recovery";
import { currentSession, type Current } from "./session";

const RECENT_MS = 5 * 60_000;
const PROVIDERS = { google: "google", password: "credential" } as const;

// Changing how someone signs in needs a sign-in from the last five minutes.
export async function requireRecent(
  request: Request,
  env: ApiEnv,
  portal: Portal,
): Promise<Current> {
  const current = await currentSession(request, env, portal);
  if (env.now() - current.createdAt > RECENT_MS) throw new Failure("Forbidden");
  return current;
}

export async function methodsOf(env: ApiEnv, userId: string): Promise<Methods> {
  const { results } = await env.DB.prepare("SELECT provider_id FROM account WHERE user_id=?")
    .bind(userId)
    .all<{ provider_id: string }>();
  const has = (provider: string) => results.some((row) => row.provider_id === provider);
  return { google: has(PROVIDERS.google), password: has(PROVIDERS.password) };
}

export async function setPassword(env: ApiEnv, current: Current, password: string): Promise<void> {
  const { userId } = current.me;
  const now = env.now();
  await commitChange(env.DB, {
    actor: { userId },
    action: "account.password",
    target: userId,
    key: crypto.randomUUID(),
    input: null,
    reason: "Set by the account holder",
    now,
    writes: [
      env.DB.prepare(
        `INSERT INTO account (id,account_id,provider_id,user_id,password,created_at,updated_at)
         VALUES (?1,?2,'credential',?2,?3,?4,?4)
         ON CONFLICT(provider_id,account_id) DO UPDATE SET password=?3,updated_at=?4`,
      ).bind(crypto.randomUUID(), userId, await hashPassword(env, password), now),
    ],
    cleanup: [
      env.DB.prepare("DELETE FROM session WHERE user_id=? AND id<>?").bind(
        userId,
        current.sessionId,
      ),
      ...dropResets(env, userId),
    ],
  });
}

// One conditional statement, so two removals at once cannot take away both methods.
export async function unlink(
  env: ApiEnv,
  userId: string,
  method: keyof typeof PROVIDERS,
): Promise<void> {
  await commitChange(env.DB, {
    actor: { userId },
    action: "account.unlink",
    target: userId,
    key: crypto.randomUUID(),
    input: { method },
    reason: "Removed " + method,
    now: env.now(),
    writes: [
      env.DB.prepare(
        `DELETE FROM account WHERE user_id=?1 AND provider_id=?2
           AND EXISTS (SELECT 1 FROM account other WHERE other.user_id=?1 AND other.provider_id<>?2)`,
      ).bind(userId, PROVIDERS[method]),
    ],
    cleanup: method === "password" ? dropResets(env, userId) : [],
  });
}
