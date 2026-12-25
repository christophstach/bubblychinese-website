import type { Exchange, Portal } from "@bubblychinese/contracts";
import { and, eq, gt, inArray, isNull, sql } from "drizzle-orm";
import { Context, type Effect, Layer } from "effect";
import { openDb } from "./db";
import { Failure } from "./failure";
import type { ApiEnv } from "./index";
import { digest, limitSource } from "./limits";
import { named } from "./runtime";
import { attempts, invitations, students } from "./schema/academy";
import { randomToken } from "./secrets";

const ATTEMPT_MS = 10 * 60_000;

export interface Attempt {
  id: string;
  invitationId: string;
  version: number;
  email: string;
  oauthDigest: string | null;
}

const cookieName = (portal: Portal) => "__Host-" + portal + ".attempt";

// Student invitations open the members portal. The admin invitation has no student.
const usable = (portal: Portal, now: number) =>
  and(
    isNull(invitations.revokedAt),
    isNull(invitations.acceptedAt),
    gt(invitations.expiresAt, now),
    portal === "members"
      ? inArray(students.status, ["pending", "active"])
      : isNull(invitations.studentId),
  );

export async function exchange(
  env: ApiEnv,
  request: Request,
  portal: Portal,
  token: string,
): Promise<{ exchange: Exchange; cookie: string }> {
  const now = env.now();
  await limitSource(request, env, "exchange");
  const secret = randomToken();
  const [tokenDigest, browserDigest] = await Promise.all([digest(token), digest(secret)]);
  const db = openDb(env.DB);
  // One statement, so a link replaced at the same moment cannot produce an attempt.
  const created = await db
    .insert(attempts)
    .select((qb) =>
      qb
        .select({
          id: sql`${crypto.randomUUID()}`.mapWith(attempts.id).as("id"),
          invitationId: invitations.id,
          version: invitations.version,
          portal: sql`${portal}`.mapWith(attempts.portal).as("portal"),
          browserDigest: sql`${browserDigest}`.mapWith(attempts.browserDigest).as("browser_digest"),
          createdAt: sql`${now}`.mapWith(attempts.createdAt).as("created_at"),
          expiresAt: sql`min(${invitations.expiresAt},${now + ATTEMPT_MS})`
            .mapWith(attempts.expiresAt)
            .as("expires_at"),
        })
        .from(invitations)
        .leftJoin(students, eq(students.id, invitations.studentId))
        .where(and(eq(invitations.digest, tokenDigest), usable(portal, now))),
    )
    .returning({ invitationId: attempts.invitationId, expiresAt: attempts.expiresAt })
    .get();
  if (!created) throw new Failure("NotFound");
  const found = await db
    .select({ email: invitations.email })
    .from(invitations)
    .where(eq(invitations.id, created.invitationId))
    .get();
  if (!found) throw new Failure("NotFound");
  const maxAge = Math.floor((created.expiresAt - now) / 1000);
  return {
    exchange: { email: found.email, expiresAt: created.expiresAt },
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
  const now = env.now();
  const row = await openDb(env.DB)
    .select({
      id: attempts.id,
      invitationId: attempts.invitationId,
      version: attempts.version,
      email: invitations.email,
      oauthDigest: attempts.oauthDigest,
    })
    .from(attempts)
    .innerJoin(
      invitations,
      and(eq(invitations.id, attempts.invitationId), eq(invitations.version, attempts.version)),
    )
    .leftJoin(students, eq(students.id, invitations.studentId))
    .where(
      and(
        eq(attempts.browserDigest, await digest(secret)),
        eq(attempts.portal, portal),
        isNull(attempts.consumedAt),
        gt(attempts.expiresAt, now),
        usable(portal, now),
      ),
    )
    .get();
  if (!row) throw new Failure("NotFound");
  return row;
}

// Ties one trip to Google to this attempt. The callback must return the same state.
export async function bindState(env: ApiEnv, attempt: Attempt, state: string): Promise<void> {
  await openDb(env.DB)
    .update(attempts)
    .set({ oauthDigest: await digest(state) })
    .where(and(eq(attempts.id, attempt.id), isNull(attempts.consumedAt)))
    .run();
}

interface AttemptsOperations {
  readonly exchange: (
    request: Request,
    portal: Portal,
    token: string,
  ) => Effect.Effect<{ exchange: Exchange; cookie: string }, Failure>;
}
export class Attempts extends Context.Service<Attempts, AttemptsOperations>()("academy/Attempts") {
  static layer(env: ApiEnv): Layer.Layer<Attempts> {
    return Layer.succeed(Attempts, {
      exchange: (request, portal, token) =>
        named("Attempts.exchange", () => exchange(env, request, portal, token)),
    });
  }
}
