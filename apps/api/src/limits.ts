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

const groupsIn = (text = "") => (text === "" ? [] : text.split(":"));
// One connection can use every address of its IPv6 network, so all of them count as one.
function networkOf(address: string): string {
  if (!/^[\da-f:.]*:[\da-f:.]*$/iu.test(address)) return address;
  // Shortened, in lower case, and without an IPv4 address in it.
  const short = URL.parse(`http://[${address}]`)?.hostname.slice(1, -1);
  if (short === undefined) return address;
  const [head = "", tail] = short.split("::");
  const [before, after] = [groupsIn(head), groupsIn(tail)];
  const zeros = Array.from({ length: 8 - before.length - after.length }, () => "0");
  const groups = [...before, ...zeros, ...after];
  if (groups.slice(0, 6).join(":") !== "0:0:0:0:0:ffff")
    return groups.slice(0, 4).join(":") + "::/64";
  return groups
    .slice(6)
    .flatMap((group) => {
      const value = Number.parseInt(group, 16);
      return [Math.floor(value / 256), value % 256];
    })
    .join(".");
}

export const sourceOf = (request: Request): string =>
  networkOf(request.headers.get("x-academy-source") ?? "unknown");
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
