import type { D1Database } from "@cloudflare/workers-types";
import { and, eq } from "drizzle-orm";
import type { Write } from "./batch";
import { openDb, type Db } from "./db";
import { Failure } from "./failure";
import { digest } from "./limits";
import { operations } from "./schema/academy";

export interface Operation {
  actor: string;
  action: string;
  target: string;
  key: string;
  fingerprint: string;
}

// Null if the key is new. The same key for something else is a mistake.
export async function firstResult(db: Db, op: Operation): Promise<string | null> {
  const prior = await db
    .select({ fingerprint: operations.fingerprint, result: operations.result })
    .from(operations)
    .where(
      and(
        eq(operations.actor, op.actor),
        eq(operations.action, op.action),
        eq(operations.target, op.target),
        eq(operations.key, op.key),
      ),
    )
    .get();
  if (prior && prior.fingerprint !== op.fingerprint) throw new Failure("Conflict");
  return prior?.result ?? null;
}

// Whoever does something on the website has no account.
export const GUEST = { userId: "guest" } as const;

export interface Change {
  actor: { userId: string };
  action: string;
  target: string;
  key: string;
  input: unknown;
  reason: string;
  now: number;
  writes: Write[];
  cleanup?: Write[];
  result?: string;
}

export const operationOf = async (
  request: Pick<Change, "actor" | "action" | "target" | "key" | "input">,
): Promise<Operation> => ({
  actor: request.actor.userId,
  action: request.action,
  target: request.target,
  key: request.key,
  fingerprint: await digest(JSON.stringify(request.input)),
});

// For changes that are checked before they are committed. A repeated request gets its first result,
// even if what it did is the reason why it would be refused now.
export async function replaySafe(
  db: D1Database,
  request: Parameters<typeof operationOf>[0],
  change: () => Promise<string>,
): Promise<string> {
  const op = await operationOf(request);
  const orm = openDb(db);
  const prior = await firstResult(orm, op);
  if (prior !== null) return prior;
  try {
    return await change();
  } catch (error) {
    // The first request may have finished in the meantime.
    const result = error instanceof Failure ? await firstResult(orm, op) : null;
    if (result !== null) return result;
    throw error;
  }
}
