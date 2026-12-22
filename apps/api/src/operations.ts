import type { D1Database, D1PreparedStatement } from "@cloudflare/workers-types";
export interface Operation {
  actor: string;
  action: string;
  target: string;
  key: string;
  fingerprint: string;
}

// Callers supply a canonical payload digest and a nonsecret resource ID.
// Each statement must change at least one row. Include audit in writes.
export async function commitOnce(
  db: D1Database,
  op: Operation,
  writes: D1PreparedStatement[],
  result: string,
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
    ]);
    return result;
  } catch (error) {
    const prior = await db
      .prepare(
        "SELECT fingerprint,result FROM operations WHERE actor=? AND action=? AND target=? AND key=?",
      )
      .bind(...scope)
      .first<{ fingerprint: string; result: string }>();
    if (!prior) throw error;
    if (prior.fingerprint !== op.fingerprint)
      throw Object.assign(new Error("Operation key reused"), { _tag: "Conflict" });
    return prior.result;
  }
}
