import { expect, test } from "vitest";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import type { D1Database } from "@cloudflare/workers-types";
import { fixture } from "./fixture";
import { migrate } from "./migrate";
import { commitOnce } from "../src/operations";

const op = { actor: "actor", action: "claim", target: "s", key: "key", fingerprint: "digest" };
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
test("a failed precondition rolls back the batch", async ({ onTestFinished }) => {
  const f = await fixture();
  onTestFinished(f.dispose);
  await f.seedStudent("s");
  const activate = (id: string) =>
    f.db.prepare("UPDATE students SET status='active' WHERE id=? AND status='pending'").bind(id);
  await expect(commitOnce(f.db, op, [activate("s"), activate("missing")], "s")).rejects.toThrow();
  expect(await f.db.prepare("SELECT status FROM students").first("status")).toBe("pending");
  expect(await commitOnce(f.db, op, [activate("s")], "s")).toBe("s");
});
test("repeat operations return the first result", async ({ onTestFinished }) => {
  const f = await fixture();
  onTestFinished(f.dispose);
  const submit = (result: string, fingerprint = op.fingerprint) =>
    commitOnce(
      f.db,
      { ...op, fingerprint },
      [
        f.db.prepare(
          "INSERT INTO audit (id,actor,action,target,reason,created_at) VALUES ('event','actor','claim','s','test',0)",
        ),
      ],
      result,
    );
  const results = await Promise.all([submit("a"), submit("b")]);
  expect(results[1]).toBe(results[0]);
  expect(await f.db.prepare("SELECT count(*) FROM audit").first("count(*)")).toBe(1);
  await expect(submit("c", "different")).rejects.toMatchObject({ tag: "Conflict" });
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
