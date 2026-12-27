import {
  AuthGroup,
  GuestGroup,
  GuestLessonGroup,
  InvitationGroup,
  NavigationGroup,
} from "@bubblychinese/contracts";
import type { D1Database } from "@cloudflare/workers-types";
import { and, eq, gt, lt, lte, or, sql } from "drizzle-orm";
import { FindMyWay } from "effect/http";
import { normalizeEmail, openDb, type Db } from "./db";
import { Failure } from "./failure";
import type { ApiEnv } from "./index";
import { tagOf, reportNow } from "./report";
import { rateLimits } from "./schema/academy";

const WINDOW_MS = 10 * 60_000;
export const DAY_MS = 24 * 60 * 60_000;
// Within one window.
const MAX_ATTEMPTS = 10;
// The same on every stage. Each stage has its own database, so they count apart.
const MAILS_A_DAY = 50;
const MAIL_DAY = "mail:day";

export async function digest(value: string): Promise<string> {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

// Keys are digested so addresses never reach the table in readable form.
const keyOf = async (scope: string, key: string) => scope + ":" + (await digest(key));

// Counts one more, or starts again once the window is over. With a max it never counts further.
function countUp(db: Db, key: string, now: number, windowMs: number, max?: number) {
  const over = lte(rateLimits.expiresAt, now);
  const hasRoom = max === undefined ? undefined : or(over, lt(rateLimits.count, max));
  return db
    .insert(rateLimits)
    .values({ key, count: 1, expiresAt: now + windowMs })
    .onConflictDoUpdate({
      target: rateLimits.key,
      set: {
        count: sql`CASE WHEN ${over} THEN 1 ELSE ${rateLimits.count}+1 END`,
        expiresAt: sql`CASE WHEN ${over} THEN excluded.expires_at ELSE ${rateLimits.expiresAt} END`,
      },
      ...(hasRoom ? { setWhere: hasRoom } : {}),
    });
}

export async function limit(
  db: D1Database,
  scope: string,
  key: string,
  nowMs: number,
  max = MAX_ATTEMPTS,
  windowMs = WINDOW_MS,
): Promise<void> {
  const counted = await countUp(openDb(db), await keyOf(scope, key), nowMs, windowMs, max)
    .returning({ count: rateLimits.count })
    .get();
  if (!counted || counted.count > max) throw new Failure("Throttled");
}

// Counts only what is committed, within a day from the first one. The count is a write of the same
// commit, which it fails as a Conflict once there are max.
export async function dailyLimit(
  env: ApiEnv,
  scope: string,
  key: string,
  max: number,
): Promise<{
  write: ReturnType<typeof countUp>;
  // Says that it is this limit, before the work and if the commit fails.
  guard: <T>(commit: () => Promise<T>) => Promise<T>;
}> {
  const id = await keyOf(scope + ":day", key);
  const now = env.now();
  const db = openDb(env.DB);
  const check = async () => {
    const counted = await db
      .select({ count: rateLimits.count })
      .from(rateLimits)
      .where(and(eq(rateLimits.key, id), gt(rateLimits.expiresAt, now)))
      .get();
    if (counted && counted.count >= max) throw new Failure("Throttled");
  };
  return {
    write: countUp(db, id, now, DAY_MS, max),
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

// Emails cost money, so each day has a fixed number of them. Attempts count and not successes,
// because an email that failed or timed out may still have arrived. Takes one more place in the
// day that ends at `until`, and says whether there was room.
export async function takeMail(db: Db, now: number, until: number): Promise<boolean> {
  const taken = await countUp(db, MAIL_DAY, now, until - now, MAILS_A_DAY)
    .returning({ count: rateLimits.count })
    .get();
  return taken !== undefined;
}

// Leaves no room until `until`. A late answer about yesterday must not end or fill the new day.
export const fillMailDay = (db: Db, until: number) =>
  db
    .insert(rateLimits)
    .values({ key: MAIL_DAY, count: MAILS_A_DAY, expiresAt: until })
    .onConflictDoUpdate({
      target: rateLimits.key,
      set: { count: MAILS_A_DAY, expiresAt: until },
      setWhere: lte(rateLimits.expiresAt, until),
    });

export async function mailUsedUp(db: Db, now: number): Promise<boolean> {
  const counted = await db
    .select({ count: rateLimits.count })
    .from(rateLimits)
    .where(and(eq(rateLimits.key, MAIL_DAY), gt(rateLimits.expiresAt, now)))
    .get();
  return (counted?.count ?? 0) >= MAILS_A_DAY;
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

// Everything a stranger may ask that is counted in the database or finishes sign-in. The router
// decides which one a request means, because it accepts other spellings of the same path too.
const openRoutes = FindMyWay.make<string>();
for (const { method, path, identifier } of [
  ...Object.values(GuestGroup.endpoints),
  ...Object.values(GuestLessonGroup.endpoints),
  InvitationGroup.endpoints.exchange,
  AuthGroup.endpoints.signInWithPassword,
  AuthGroup.endpoints.signInWithGoogle,
  AuthGroup.endpoints.enrollWithGoogle,
  AuthGroup.endpoints.enrollWithPassword,
  AuthGroup.endpoints.requestRecovery,
  AuthGroup.endpoints.completeRecovery,
  NavigationGroup.endpoints.googleReturn,
])
  openRoutes.on(method, path, identifier);

// Stops a flood from one network before it costs a write. Cloudflare counts roughly and in each
// location by itself, so this only stands in front of the exact limits.
export async function isFlood(request: Request, env: ApiEnv): Promise<boolean> {
  // The API answers HEAD like GET.
  const method = request.method === "HEAD" ? "GET" : request.method;
  const { pathname } = new URL(request.url);
  // oxlint-disable-next-line unicorn/no-array-callback-reference -- a router, not a list
  const route = openRoutes.find(method, pathname);
  if (route === undefined) return false;
  try {
    const key = route.handler + ":" + sourceOf(request);
    return !(await env.REQUEST_LIMIT.limit({ key })).success;
  } catch (error) {
    reportNow("RequestLimit.check", tagOf(error));
    return false;
  }
}
