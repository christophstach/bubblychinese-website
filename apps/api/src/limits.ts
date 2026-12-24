import type { D1Database, D1PreparedStatement } from "@cloudflare/workers-types";
import { normalizeEmail } from "./db";
import { Failure } from "./failure";
import type { ApiEnv } from "./index";

const WINDOW_MS = 10 * 60_000;
const DAY_MS = 24 * 60 * 60_000;
// Within one window.
const MAX_ATTEMPTS = 10;

export async function digest(value: string): Promise<string> {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

// Keys are digested so addresses never reach the table in readable form.
const keyOf = async (scope: string, key: string) => scope + ":" + (await digest(key));

export async function limit(
  db: D1Database,
  scope: string,
  key: string,
  nowMs: number,
  max = MAX_ATTEMPTS,
): Promise<void> {
  const count = await db
    .prepare(
      `INSERT INTO rate_limits (key,count,expires_at) VALUES (?1,1,?2)
       ON CONFLICT(key) DO UPDATE SET
         count=CASE WHEN expires_at<=?3 THEN 1 ELSE count+1 END,
         expires_at=CASE WHEN expires_at<=?3 THEN ?2 ELSE expires_at END
       RETURNING count`,
    )
    .bind(await keyOf(scope, key), nowMs + WINDOW_MS, nowMs)
    .first<number>("count");
  if (count === null || count > max) throw new Failure("Throttled");
}

// Counts only what is committed, within a day from the first one. The count is a write of the same
// commit, which it fails as a Conflict once there are max.
export async function dailyLimit(
  env: ApiEnv,
  scope: string,
  key: string,
  max: number,
): Promise<{
  write: D1PreparedStatement;
  // Says that it is this limit, before the work and if the commit fails.
  guard: <T>(commit: () => Promise<T>) => Promise<T>;
}> {
  const id = await keyOf(scope + ":day", key);
  const now = env.now();
  const check = async () => {
    const count = await env.DB.prepare("SELECT count FROM rate_limits WHERE key=? AND expires_at>?")
      .bind(id, now)
      .first<number>("count");
    if (count !== null && count >= max) throw new Failure("Throttled");
  };
  return {
    write: env.DB.prepare(
      `INSERT INTO rate_limits (key,count,expires_at) VALUES (?1,1,?2)
       ON CONFLICT(key) DO UPDATE SET
         count=CASE WHEN expires_at<=?3 THEN 1 ELSE count+1 END,
         expires_at=CASE WHEN expires_at<=?3 THEN ?2 ELSE expires_at END
       WHERE expires_at<=?3 OR count<?4`,
    ).bind(id, now + DAY_MS, now, max),
    guard: async (commit) => {
      await check();
      try {
        return await commit();
      } catch (error) {
        await check();
        throw error;
      }
    },
  };
}

export const sourceOf = (request: Request): string =>
  request.headers.get("x-academy-source") ?? "unknown";
export const limitSource = (
  request: Request,
  env: ApiEnv,
  scope: string,
  max?: number,
): Promise<void> => limit(env.DB, scope + ":source", sourceOf(request), env.now(), max);

// Counts every password check, wherever it happens, by caller and by address.
export async function limitSignIn(request: Request, env: ApiEnv, email: string): Promise<void> {
  await limitSource(request, env, "sign-in");
  await limit(env.DB, "sign-in:target", normalizeEmail(email), env.now());
}
