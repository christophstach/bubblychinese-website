import { sql } from "drizzle-orm";
import type { Db } from "./db";
import { Failure } from "./failure";
import { firstResult, operationOf, type Change, type Operation } from "./operations";
import { audit, operations, writeGuard } from "./schema/academy";

export type Write = Parameters<Db["batch"]>[0][number];
export type TypedChange = Omit<Change, "writes" | "cleanup"> & {
  writes: Write[];
  cleanup?: Write[];
};

// Drizzle and D1 may each wrap the error that SQLite reported.
function isConstraintFailure(error: unknown): boolean {
  return (
    error instanceof Error &&
    (/constraint failed/iu.test(error.message) || isConstraintFailure(error.cause))
  );
}

// Callers supply a canonical payload digest and a nonsecret resource ID.
// Each statement in writes must change at least one row. Include audit in writes.
// Statements in cleanup may match nothing.
export async function commitOnce(
  db: Db,
  op: Operation,
  writes: Write[],
  result: string,
  cleanup: Write[] = [],
): Promise<string> {
  // changes() counts the rows of the statement just before, so a guard directly follows its write.
  const guard = db.insert(writeGuard).values({ affected: sql`changes()` });
  try {
    await db.batch([
      db.insert(operations).values({ ...op, result, createdAt: Date.now() }),
      ...writes.flatMap((write) => [write, guard]),
      db.delete(writeGuard),
      ...cleanup,
    ]);
    return result;
  } catch (error) {
    const prior = await firstResult(db, op);
    if (prior !== null) return prior;
    if (isConstraintFailure(error)) throw new Failure("Conflict");
    throw error;
  }
}

// Commits one audited, replay-safe change made by a known person or the schedule.
export async function commitChange(db: Db, change: TypedChange): Promise<string> {
  const { actor, action, target, reason, now } = change;
  const entry = db.insert(audit).values({
    id: crypto.randomUUID(),
    actor: actor.userId,
    action,
    target,
    reason,
    createdAt: now,
  });
  return commitOnce(
    db,
    await operationOf(change),
    [...change.writes, entry],
    change.result ?? target,
    change.cleanup,
  );
}
