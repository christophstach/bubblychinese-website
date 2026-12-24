import { expect, test } from "vitest";
import { academy } from "./academy";
import { office } from "./classroom";
import { begin, mailbox, tokenIn } from "./mailbox";
import { deliverDue } from "../src/mail";

const remove = "/admin/students/s-mei/delete";
const removeTom = "/admin/students/s-tom/delete";

async function rooms() {
  const base = await academy();
  const count = (table: string, where = "1") =>
    base.f.db.prepare(`SELECT count(*) AS n FROM ${table} WHERE ${where}`).first("n");
  return { ...base, count };
}

test("deleting a student also ends their sign-in, and a retry gets the same answer", async () => {
  const { mei, ines, count } = await rooms();
  expect((await mei("/member/profile")).status).toBe(200);
  expect((await ines(remove, "POST", undefined, "delete-mei-1")).status).toBe(204);
  expect((await mei("/member/profile")).status).toBe(401);
  expect((await ines("/admin/students/s-mei")).status).toBe(404);
  expect(await count("user", "id='mei'")).toBe(0);
  expect(await count("account", "user_id='mei'")).toBe(0);
  expect(await count("roles", "user_id='mei'")).toBe(0);
  expect(await count("audit", "action='student.delete' AND target='s-mei'")).toBe(1);
  expect((await ines(remove, "POST", undefined, "delete-mei-1")).status).toBe(204);
  expect((await ines(remove, "POST")).status).toBe(404);
  expect((await ines("/admin/students/s-tom")).status).toBe(200);
});

test("an invited student goes with every invitation, and the open link stops working", async () => {
  const { f, ines, count } = await rooms();
  f.env.STAGE = "production";
  await f.seedContact("c-one", "tom@example.test");
  const { messages, send } = mailbox();
  await ines("/admin/students/s-tom/invitations", "POST", {
    email: "tom@example.test",
    contactIds: ["c-one"],
    reason: "New student",
  });
  await deliverDue(f.env, send);
  const trip = await begin(f, "members", tokenIn(messages.at(-1)));
  expect((await ines(removeTom, "POST")).status).toBe(204);
  await trip.finish({ id: "tom" });
  expect(await count("invitations")).toBe(0);
  expect(await count("attempts")).toBe(0);
  expect(await count("outbox")).toBe(0);
  expect(await count("roles", "user_id NOT IN ('mei','ines')")).toBe(0);
  // Nobody had claimed the visitor's record yet.
  expect(await count("contacts")).toBe(1);
});

test("an activated student goes with their claimed record", async () => {
  const { f, ines, count } = await rooms();
  f.env.STAGE = "production";
  await f.seedContact("c-one", "tom@example.test");
  const { messages, send } = mailbox();
  await ines("/admin/students/s-tom/invitations", "POST", {
    email: "tom@example.test",
    contactIds: ["c-one"],
    reason: "New student",
  });
  await deliverDue(f.env, send);
  await (await begin(f, "members", tokenIn(messages.at(-1)))).finish({ id: "tom" });
  expect(await count("user")).toBe(3);
  expect((await ines(removeTom, "POST")).status).toBe(204);
  expect(await count("user")).toBe(2);
  expect(await count("contacts")).toBe(0);
  expect(await count("invitations")).toBe(0);
});

test("Ines keeps her own sign-in when she deletes herself as a student", async () => {
  const { f, ines, count } = await rooms();
  await f.seedStudent("s-ines", "ines");
  await f.seedRole("ines", "member");
  expect((await ines("/admin/students/s-ines/delete", "POST")).status).toBe(204);
  expect((await ines("/admin/students")).status).toBe(200);
  expect(await count("roles", "user_id='ines'")).toBe(1);
});

test("only Ines can delete", async () => {
  const { mei, count } = await rooms();
  expect((await mei(remove, "POST")).status).toBe(403);
  expect(await count("students")).toBe(2);
});

test.each(["order", "package", "lesson", "visit"])("a student with a %s stays", async (kind) => {
  const { f, ines, run, put } = await office();
  const now = f.env.now();
  await f.seedStudent("s-new");
  if (kind === "order")
    await run(
      `INSERT INTO orders (id,reference,name,email,offer_id,lessons,weeks,amount_cents,method,state,student_id,created_at)
       VALUES ('o-new','REF-NEW','Test','new@example.test','pack-10',10,12,40000,'wise','paid','s-new',?)`,
      now,
    );
  if (kind === "package")
    expect(
      (
        await ines("/admin/students/s-new/packages", "POST", {
          lessons: 5,
          startsOn: "2027-01-05",
          lastDay: "2027-12-31",
          reason: "Paid before",
        })
      ).status,
    ).toBe(200);
  if (kind === "lesson") await put("l-new", now - 7_200_000, { who: "s-new", state: "cancelled" });
  if (kind === "visit") {
    await f.seedContact("c-new");
    await run("UPDATE contacts SET student_id='s-new' WHERE id='c-new'");
    await put("l-new", now - 7_200_000, { kind: "call", who: "c-new", state: "cancelled" });
  }
  expect((await ines("/admin/students/s-new/delete", "POST")).status).toBe(409);
  const student = await ines("/admin/students/s-new");
  expect(await student.json()).toMatchObject({ status: "pending" });
});
