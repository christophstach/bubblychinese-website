import { and, eq } from "drizzle-orm";
import { DrizzleQueryError } from "drizzle-orm/errors";
import { sqliteTable, text } from "drizzle-orm/sqlite-core";
import { describe, expect, test, vi } from "vitest";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import type { D1Database, D1PreparedStatement } from "@cloudflare/workers-types";
import { fixture } from "./fixture";
import { migrate } from "./migrate";
import * as typed from "../src/batch";
import { openDb } from "../src/db";
import * as raw from "../src/operations";
import { audit, operations, students, writeGuard } from "../src/schema/academy";

const op = { actor: "actor", action: "claim", target: "s", key: "key", fingerprint: "digest" };
const change = {
  actor: { userId: "actor" },
  action: "claim",
  target: "s",
  key: "key",
  input: { id: "s", lessons: 1 },
  reason: "test",
  now: 1,
};
const failed = (message: string) =>
  new DrizzleQueryError("insert", undefined, new Error("D1_ERROR", { cause: new Error(message) }));
const nowhere = sqliteTable("nowhere", { id: text("id") });

interface Writes<W> {
  activate: (id: string) => W;
  remove: (id: string) => W;
  record: () => W;
  broken: () => W;
}
type Choose = <W>(from: Writes<W>) => W[];

// The same writes for both ways to commit, until the last caller has left the raw one.
const rawProtocol = (db: D1Database) => {
  const writes: Writes<D1PreparedStatement> = {
    activate: (id: string) =>
      db.prepare("UPDATE students SET status='active' WHERE id=? AND status='pending'").bind(id),
    remove: (id: string) => db.prepare("DELETE FROM students WHERE id=?").bind(id),
    record: () =>
      db
        .prepare(
          "INSERT INTO audit (id,actor,action,target,reason,created_at) VALUES (?,'actor','claim','s','test',0)",
        )
        .bind(crypto.randomUUID()),
    broken: () => db.prepare("DELETE FROM nowhere"),
  };
  return {
    once: (by: typeof op, pick: Choose, result: string, cleanup?: Choose) =>
      raw.commitOnce(db, by, pick(writes), result, cleanup?.(writes)),
    change: (pick: Choose, result: string) =>
      raw.commitChange(db, { ...change, writes: pick(writes), result }),
  };
};
const typedProtocol = (db: D1Database) => {
  const orm = openDb(db);
  const writes: Writes<typed.Write> = {
    activate: (id: string) =>
      orm
        .update(students)
        .set({ status: "active" })
        .where(and(eq(students.id, id), eq(students.status, "pending"))),
    remove: (id: string) => orm.delete(students).where(eq(students.id, id)),
    record: () =>
      orm.insert(audit).values({
        id: crypto.randomUUID(),
        actor: "actor",
        action: "claim",
        target: "s",
        reason: "test",
        createdAt: 0,
      }),
    broken: () => orm.delete(nowhere),
  };
  return {
    once: (by: typeof op, pick: Choose, result: string, cleanup?: Choose) =>
      typed.commitOnce(orm, by, pick(writes), result, cleanup?.(writes)),
    change: (pick: Choose, result: string) =>
      typed.commitChange(orm, { ...change, writes: pick(writes), result }),
  };
};
test("one user cannot own two students", async ({ onTestFinished }) => {
  const f = await fixture();
  onTestFinished(f.dispose);
  await f.seedUser("u");
  await f.seedStudent("s", "u");
  await expect(f.seedStudent("other", "u")).rejects.toHaveProperty(
    "cause.message",
    expect.stringContaining("UNIQUE constraint failed: students.user_id"),
  );
});
test("a test starts empty, and an ended one cannot write anymore", async ({ onTestFinished }) => {
  const ended = await fixture();
  await ended.seedStudent("s");
  await ended.dispose();
  const f = await fixture();
  onTestFinished(f.dispose);
  expect(() => ended.db.prepare("DELETE FROM students")).toThrow("revoked");
  expect(await f.db.prepare("SELECT count(*) AS n FROM students").first("n")).toBe(0);
});
describe.each([
  { name: "raw", protocol: rawProtocol },
  { name: "typed", protocol: typedProtocol },
])("$name batch", ({ protocol }) => {
  const start = async (onTestFinished: (dispose: () => Promise<void>) => void) => {
    const f = await fixture();
    onTestFinished(f.dispose);
    await f.seedStudent("s");
    return { orm: openDb(f.db), commit: protocol(f.db) };
  };
  test("a failed precondition rolls back the batch", async ({ onTestFinished }) => {
    const { orm, commit } = await start(onTestFinished);
    await expect(
      commit.once(op, (w) => [w.activate("s"), w.activate("missing")], "s"),
    ).rejects.toMatchObject({ tag: "Conflict" });
    expect(await orm.select({ status: students.status }).from(students)).toEqual([
      { status: "pending" },
    ]);
    expect(await commit.once(op, (w) => [w.activate("s")], "s")).toBe("s");
  });
  test("a losing write records no audit", async ({ onTestFinished }) => {
    const { orm, commit } = await start(onTestFinished);
    await expect(commit.change((w) => [w.activate("missing")], "s")).rejects.toMatchObject({
      tag: "Conflict",
    });
    expect(await orm.select().from(audit)).toEqual([]);
    expect(await orm.select().from(operations)).toEqual([]);
    expect(await orm.select().from(writeGuard)).toEqual([]);
  });
  test("a change leaves one operation, one audit entry and no guards", async ({
    onTestFinished,
  }) => {
    const { orm, commit } = await start(onTestFinished);
    expect(await commit.change((w) => [w.activate("s")], "done")).toBe("done");
    const { actor, action, target, key, fingerprint } = await raw.operationOf(change);
    const done = { actor, action, target };
    expect(await orm.select().from(operations)).toMatchObject([
      { ...done, key, fingerprint, result: "done" },
    ]);
    expect(await orm.select().from(audit)).toMatchObject([
      { ...done, reason: "test", createdAt: 1 },
    ]);
    expect(await orm.select().from(writeGuard)).toEqual([]);
  });
  test("repeat operations return the first result", async ({ onTestFinished }) => {
    const { orm, commit } = await start(onTestFinished);
    const submit = (result: string, fingerprint = op.fingerprint) =>
      commit.once({ ...op, fingerprint }, (w) => [w.record()], result);
    const results = await Promise.all([submit("a"), submit("b")]);
    expect(results[1]).toBe(results[0]);
    expect(await orm.$count(audit)).toBe(1);
    await expect(submit("c", "different")).rejects.toMatchObject({ tag: "Conflict" });
  });
  test("cleanup may match nothing", async ({ onTestFinished }) => {
    const { orm, commit } = await start(onTestFinished);
    const cleanup = commit.once(
      op,
      (w) => [w.activate("s")],
      "s",
      (w) => [w.remove("missing"), w.remove("s")],
    );
    expect(await cleanup).toBe("s");
    expect(await orm.$count(students)).toBe(0);
  });
  test("an unexpected error is not a conflict", async ({ onTestFinished }) => {
    const { orm, commit } = await start(onTestFinished);
    const error: unknown = await commit
      .once(op, (w) => [w.activate("s"), w.broken()], "s")
      .catch((reason: unknown) => reason);
    expect(error).toBeInstanceOf(Error);
    expect(error).not.toHaveProperty("tag");
    expect(await orm.$count(operations)).toBe(0);
  });
});
test("both batches recognise what the other one committed", async ({ onTestFinished }) => {
  const f = await fixture();
  onTestFinished(f.dispose);
  await f.seedStudent("s");
  await f.seedStudent("t");
  const [first, second] = [rawProtocol(f.db), typedProtocol(f.db)];
  expect(await first.change((w) => [w.activate("s")], "raw")).toBe("raw");
  expect(await second.change((w) => [w.activate("s")], "typed")).toBe("raw");
  expect(await second.once(op, (w) => [w.activate("t")], "typed").catch(String)).toMatch(
    /Conflict/u,
  );
  const other = { ...op, key: "other" };
  expect(await second.once(other, (w) => [w.activate("t")], "typed")).toBe("typed");
  expect(await first.once(other, (w) => [w.activate("t")], "raw")).toBe("typed");
});
test("a constraint failure inside a wrapped error is a conflict", async ({ onTestFinished }) => {
  const f = await fixture();
  onTestFinished(f.dispose);
  const orm = openDb(f.db);
  const batch = vi.spyOn(orm, "batch");
  batch.mockRejectedValueOnce(failed("CHECK constraint failed: write_matched"));
  await expect(typed.commitOnce(orm, op, [], "s")).rejects.toMatchObject({ tag: "Conflict" });
  const lost = failed("Network connection lost");
  batch.mockRejectedValueOnce(lost);
  await expect(typed.commitOnce(orm, op, [], "s")).rejects.toBe(lost);
});
test("contacts can share a search key and retain their original address", async ({
  onTestFinished,
}) => {
  const f = await fixture();
  onTestFinished(f.dispose);
  await f.seedContact("a", " Example@example.test ");
  await f.seedContact("b", "example@example.test");
  expect(
    (
      await f.db
        .prepare("SELECT email FROM contacts WHERE email_key='example@example.test' ORDER BY id")
        .all()
    ).results,
  ).toEqual([{ email: " Example@example.test " }, { email: "example@example.test" }]);
});
test("sessions cannot switch audience or reset their creation time", async ({ onTestFinished }) => {
  const f = await fixture();
  onTestFinished(f.dispose);
  await f.seedUser("u");
  await f.db
    .prepare(
      "INSERT INTO session (id,user_id,audience,created_at,updated_at,expires_at,token) VALUES ('s','u','members',0,0,1,?)",
    )
    .bind(crypto.randomUUID())
    .run();
  await expect(f.db.prepare("UPDATE session SET audience='admin'").run()).rejects.toThrow(
    /immutable/u,
  );
  await expect(f.db.prepare("UPDATE session SET created_at=1").run()).rejects.toThrow(/immutable/u);
});
async function emptyD1(onTestFinished: (dispose: () => Promise<void>) => void) {
  const mf = new Miniflare(
    convertV4MiniflareOptions({
      modules: true,
      script: "export default {}",
      d1Databases: ["DB"],
      compatibilityDate: "2026-12-01",
    }),
  );
  onTestFinished(() => mf.dispose());
  // oxlint-disable-next-line typescript/no-unsafe-class-instance-assignment
  const db: D1Database = await mf.getD1Database("DB");
  const rows = async (sql: string) => (await db.prepare(sql).all()).results;
  return { db, rows };
}
test("the orders migration keeps accounts that already exist", async ({ onTestFinished }) => {
  const { db, rows } = await emptyD1(onTestFinished);
  await migrate(db, 0, 1);
  await db
    .prepare("INSERT INTO students (id,name,email,created_at) VALUES ('s','Mei','mei@a.test',1)")
    .run();
  const before = await rows("SELECT * FROM students");
  await migrate(db, 1, 2);
  expect(await rows("SELECT * FROM students")).toEqual(before);
  expect(await rows("SELECT * FROM orders")).toEqual([]);
});
test("removing unused columns keeps every record and what protects it", async ({
  onTestFinished,
}) => {
  const { db, rows } = await emptyD1(onTestFinished);
  await migrate(db, 0, 4);
  await db.batch(
    [
      "user (id,name,email,email_verified,created_at,updated_at) VALUES ('mei','Mei','mei@a.test',1,0,0)",
      "students (id,user_id,name,email,status,created_at) VALUES ('s','mei','Mei','mei@a.test','active',1)",
      "contacts (id,name,email,email_key,created_at) VALUES ('c','Bo','bo@a.test','bo@a.test',2)",
      "invitations (id,student_id,purpose,email,version,digest,created_at,expires_at) VALUES ('i','s','member','mei@a.test',1,'d',0,1)",
      "orders (id,reference,name,email,offer_id,lessons,weeks,amount_cents,method,state,student_id,created_at) VALUES ('o','R','Mei','mei@a.test','pack-10',10,12,40000,'wise','paid','s',0)",
      "packages (id,student_id,starts_on,last_day,expires_at,created_at) VALUES ('p','s','2027-01-01','2027-02-01',9,0)",
      "credit_entries (id,package_id,kind,lessons,reason,actor,created_at) VALUES ('g','p','grant',5,'x','ines',0)",
      "lessons (id,kind,student_id,starts_at,ends_at,timezone,cutoff_hours,event_id,state,created_at) VALUES ('l','lesson','s',10,20,'UTC',24,'e','booked',0)",
      "lessons (id,kind,contact_id,starts_at,ends_at,timezone,cutoff_hours,event_id,state,created_at) VALUES ('v','call','c',30,40,'UTC',24,'e2','booked',0)",
      "slots (lesson_id,starts_at,ends_at) VALUES ('l',10,20)",
      "settlements (id,lesson_id,kind,reason,created_at) VALUES ('w','l','waiver','Gift',0)",
    ].map((insert) => db.prepare("INSERT INTO " + insert)),
  );
  const kept = async () => ({
    students: await rows("SELECT id,user_id,name,email,status,created_at FROM students"),
    contacts: await rows("SELECT id,name,email,email_key,created_at FROM contacts"),
    settlements: await rows(
      `SELECT id,lesson_id,kind,amount_cents,currency,method,received_on,reason,voided_at,created_at
       FROM settlements`,
    ),
    invitations: await rows("SELECT * FROM invitations"),
    orders: await rows("SELECT * FROM orders"),
    packages: await rows("SELECT * FROM packages"),
    entries: await rows("SELECT * FROM credit_entries"),
    lessons: await rows("SELECT * FROM lessons ORDER BY id"),
    slots: await rows("SELECT * FROM slots"),
  });
  const triggers = () => rows("SELECT name,sql FROM sqlite_master WHERE type='trigger' ORDER BY 1");
  const before = await kept();
  const guards = await triggers();
  await migrate(db, 4, 5);
  expect(await kept()).toEqual(before);
  expect(await triggers()).toEqual(guards);
  expect(await rows("PRAGMA foreign_key_check")).toEqual([]);
  await Promise.all(
    ["students", "contacts"].map((table) =>
      expect(db.prepare("DELETE FROM " + table).run()).rejects.toThrow(/FOREIGN KEY/u),
    ),
  );
});
