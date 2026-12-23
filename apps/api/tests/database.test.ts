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
  await f.seedContact("c");
  const claim = (id: string) =>
    f.db
      .prepare("UPDATE contacts SET student_id=? WHERE id=? AND student_id IS NULL")
      .bind("s", id);
  await expect(commitOnce(f.db, op, [claim("c"), claim("missing")], "s")).rejects.toThrow();
  expect(
    await f.db
      .prepare("SELECT count(*) FROM contacts WHERE student_id IS NOT NULL")
      .first("count(*)"),
  ).toBe(0);
  expect(await commitOnce(f.db, op, [claim("c")], "s")).toBe("s");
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
test("the orders migration keeps accounts that already exist", async ({ onTestFinished }) => {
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
  await migrate(db, 0, 1);
  await db
    .prepare("INSERT INTO students (id,name,email,created_at) VALUES ('s','Mei','mei@a.test',1)")
    .run();
  const before = await db.prepare("SELECT * FROM students").all();
  await migrate(db, 1);
  expect((await db.prepare("SELECT * FROM students").all()).results).toEqual(before.results);
  expect(await db.prepare("SELECT count(*) AS n FROM orders").first("n")).toBe(0);
});
