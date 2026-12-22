import type { Me } from "@bubblychinese/contracts";
import type { D1Database, D1PreparedStatement } from "@cloudflare/workers-types";
import { Failure } from "./failure";
import { digest } from "./limits";

export interface Operation {
  actor: string;
  action: string;
  target: string;
  key: string;
  fingerprint: string;
}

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
  const scope = [op.actor, op.action, op.target, op.key];
  const insert = db
    .prepare(
      "INSERT INTO operations (actor,action,target,key,fingerprint,result,created_at) VALUES (?,?,?,?,?,?,?)",
    )
    .bind(...scope, op.fingerprint, result, Date.now());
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
    const prior = await db
      .prepare(
        "SELECT fingerprint,result FROM operations WHERE actor=? AND action=? AND target=? AND key=?",
      )
      .bind(...scope)
      .first<{ fingerprint: string; result: string }>();
    if (prior?.fingerprint === op.fingerprint) return prior.result;
    if (prior || (error instanceof Error && /constraint failed/iu.test(error.message)))
      throw new Failure("Conflict");
    throw error;
  }
}

export interface Change {
  actor: Me;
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

// Commits one audited, replay-safe change made by a signed-in person.
export async function commitChange(db: D1Database, change: Change): Promise<string> {
  const { actor, action, target, key, reason, now } = change;
  const audit = db
    .prepare("INSERT INTO audit (id,actor,action,target,reason,created_at) VALUES (?,?,?,?,?,?)")
    .bind(crypto.randomUUID(), actor.userId, action, target, reason, now);
  const fingerprint = await digest(JSON.stringify(change.input));
  return commitOnce(
    db,
    { actor: actor.userId, action, target, key, fingerprint },
    [...change.writes, audit],
    change.result ?? target,
    change.cleanup,
  );
}
