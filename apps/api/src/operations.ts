import type { D1Database, D1PreparedStatement } from "@cloudflare/workers-types";
import { and, eq } from "drizzle-orm";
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

// For callers that still write raw SQL. The others use batch.ts, which follows the same rules.
// Callers supply a canonical payload digest and a nonsecret resource ID.
// Each statement in writes must change at least one row. Include audit in writes.
// Statements in cleanup may match nothing.
export async function commitOnce(
  db: D1Database,
  op: Operation,
  writes: D1PreparedStatement[],
  result: string,
  cleanup: D1PreparedStatement[] = [],
): Promise<string> {
  const insert = db
    .prepare(
      "INSERT INTO operations (actor,action,target,key,fingerprint,result,created_at) VALUES (?,?,?,?,?,?,?)",
    )
    .bind(op.actor, op.action, op.target, op.key, op.fingerprint, result, Date.now());
  const guard = db.prepare("INSERT INTO write_guard (affected) VALUES (changes())");
  try {
    await db.batch([
      insert,
      ...writes.flatMap((write) => [write, guard]),
      db.prepare("DELETE FROM write_guard"),
      ...cleanup,
    ]);
    return result;
  } catch (error) {
    const prior = await firstResult(openDb(db), op);
    if (prior !== null) return prior;
    if (error instanceof Error && /constraint failed/iu.test(error.message))
      throw new Failure("Conflict");
    throw error;
  }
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
  writes: D1PreparedStatement[];
  cleanup?: D1PreparedStatement[];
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

// Like commitChange in batch.ts, for callers that still write raw SQL.
export async function commitChange(db: D1Database, change: Change): Promise<string> {
  const { actor, action, target, reason, now } = change;
  const audit = db
    .prepare("INSERT INTO audit (id,actor,action,target,reason,created_at) VALUES (?,?,?,?,?,?)")
    .bind(crypto.randomUUID(), actor.userId, action, target, reason, now);
  return commitOnce(
    db,
    await operationOf(change),
    [...change.writes, audit],
    change.result ?? target,
    change.cleanup,
  );
}
