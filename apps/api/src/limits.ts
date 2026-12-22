import type { D1Database } from "@cloudflare/workers-types";
import { normalizeEmail } from "./db";
import { Failure } from "./failure";
import type { ApiEnv } from "./index";

const WINDOW_MS = 10 * 60_000;
const MAX_ATTEMPTS = 10;

export async function digest(value: string): Promise<string> {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

// Keys are digested so addresses never reach the table in readable form.
export async function limit(
  db: D1Database,
  scope: string,
  key: string,
  nowMs: number,
): Promise<void> {
  const count = await db
    .prepare(
      `INSERT INTO rate_limits (key,count,expires_at) VALUES (?1,1,?2)
       ON CONFLICT(key) DO UPDATE SET
         count=CASE WHEN expires_at<=?3 THEN 1 ELSE count+1 END,
         expires_at=CASE WHEN expires_at<=?3 THEN ?2 ELSE expires_at END
       RETURNING count`,
    )
    .bind(scope + ":" + (await digest(key)), nowMs + WINDOW_MS, nowMs)
    .first<number>("count");
  if (count === null || count > MAX_ATTEMPTS) throw new Failure("Throttled");
}

export const limitSource = (request: Request, env: ApiEnv, scope: string): Promise<void> =>
  limit(env.DB, scope + ":source", request.headers.get("x-academy-source") ?? "unknown", env.now());

// Counts every password check, wherever it happens, by caller and by address.
export async function limitSignIn(request: Request, env: ApiEnv, email: string): Promise<void> {
  await limitSource(request, env, "sign-in");
  await limit(env.DB, "sign-in:target", normalizeEmail(email), env.now());
}
