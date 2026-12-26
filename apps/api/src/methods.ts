import type { Methods } from "@bubblychinese/contracts";
import { aliasedTable, and, eq, exists, ne } from "drizzle-orm";
import { commitChange } from "./batch";
import { openDb } from "./db";
import { Failure } from "./failure";
import type { ApiEnv } from "./index";
import { hashPassword } from "./passwords";
import { dropResets } from "./recovery";
import { account, session } from "./schema/auth";
import type { Current } from "./session";

const RECENT_MS = 5 * 60_000;
const PROVIDERS = { google: "google", password: "credential" } as const;

// Changing how someone signs in needs a sign-in from the last five minutes.
export function requireRecent(env: ApiEnv, { createdAt }: Current): void {
  if (env.now() - createdAt > RECENT_MS) throw new Failure("Forbidden");
}

export async function methodsOf(env: ApiEnv, userId: string): Promise<Methods> {
  const rows = await openDb(env.DB)
    .select({ providerId: account.providerId })
    .from(account)
    .where(eq(account.userId, userId))
    .all();
  const has = (provider: string) => rows.some((row) => row.providerId === provider);
  return { google: has(PROVIDERS.google), password: has(PROVIDERS.password) };
}

export async function setPassword(env: ApiEnv, current: Current, password: string): Promise<void> {
  const { userId } = current.me;
  const db = openDb(env.DB);
  const now = env.now();
  const updatedAt = new Date(now);
  const hashed = await hashPassword(env, password);
  await commitChange(db, {
    actor: { userId },
    action: "account.password",
    target: userId,
    key: crypto.randomUUID(),
    input: null,
    reason: "Set by the account holder",
    now,
    writes: [
      db
        .insert(account)
        .values({
          id: crypto.randomUUID(),
          accountId: userId,
          providerId: PROVIDERS.password,
          userId,
          password: hashed,
          createdAt: updatedAt,
          updatedAt,
        })
        .onConflictDoUpdate({
          target: [account.providerId, account.accountId],
          set: { password: hashed, updatedAt },
        }),
    ],
    cleanup: [
      db.delete(session).where(and(eq(session.userId, userId), ne(session.id, current.sessionId))),
      ...dropResets(db, userId),
    ],
  });
}

// One conditional statement, so two removals at once cannot take away both methods.
export async function unlink(
  env: ApiEnv,
  userId: string,
  method: keyof typeof PROVIDERS,
): Promise<void> {
  const db = openDb(env.DB);
  const provider = PROVIDERS[method];
  const other = aliasedTable(account, "other");
  await commitChange(db, {
    actor: { userId },
    action: "account.unlink",
    target: userId,
    key: crypto.randomUUID(),
    input: { method },
    reason: "Removed " + method,
    now: env.now(),
    writes: [
      db.delete(account).where(
        and(
          eq(account.userId, userId),
          eq(account.providerId, provider),
          exists(
            db
              .select({ id: other.id })
              .from(other)
              .where(and(eq(other.userId, userId), ne(other.providerId, provider))),
          ),
        ),
      ),
    ],
    cleanup: method === "password" ? dropResets(db, userId) : [],
  });
}
