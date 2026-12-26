import { expect, test } from "vitest";
import { academy } from "./academy";
import { DOWN, firstLesson, office, PAYMENT } from "./classroom";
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
  const { f, mei, ines, count } = await rooms();
  expect((await mei("/member/profile")).status).toBe(200);
  expect((await ines(remove, "POST", undefined, "delete-mei-1")).status).toBe(204);
  expect((await mei("/member/profile")).status).toBe(401);
  expect((await ines("/admin/students/s-mei")).status).toBe(404);
  expect(await count("user", "id='mei'")).toBe(0);
  expect(await count("account", "user_id='mei'")).toBe(0);
  expect(await count("roles", "user_id='mei'")).toBe(0);
  expect(await count("audit", "action='student.delete' AND target='s-mei'")).toBe(1);
  expect((await ines(remove, "POST", undefined, "delete-mei-1")).status).toBe(204);
  expect(await count("audit", "action='student.delete' AND target='s-mei'")).toBe(1);
  expect(
    (
      await f.db
        .prepare("SELECT result FROM operations WHERE action='student.delete' AND target='s-mei'")
        .all()
    ).results,
  ).toEqual([{ result: "s-mei" }]);
  expect((await ines(remove, "POST")).status).toBe(404);
  expect((await ines("/admin/students/s-tom")).status).toBe(200);
});

test("an invited student goes with every invitation, and the open link stops working", async () => {
  const { f, ines, count } = await rooms();
  f.env.STAGE = "production";
  const { messages, send } = mailbox();
  await ines("/admin/students/s-tom/invitations", "POST", {
    email: "tom@example.test",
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
});

test("an activated student goes with their account", async () => {
  const { f, ines, count } = await rooms();
  f.env.STAGE = "production";
  const { messages, send } = mailbox();
  await ines("/admin/students/s-tom/invitations", "POST", {
    email: "tom@example.test",
    reason: "New student",
  });
  await deliverDue(f.env, send);
  await (await begin(f, "members", tokenIn(messages.at(-1)))).finish({ id: "tom" });
  expect(await count("user")).toBe(3);
  expect((await ines(removeTom, "POST")).status).toBe(204);
  expect(await count("user")).toBe(2);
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

const removeNew = "/admin/students/s-new/delete";

// A student with everything that can hang on one: a paid order, lessons that were
// taught, paid and cancelled, and a series and a single lesson ahead.
async function history() {
  const o = await office();
  const { f, run, put, post, pack, at, bookFor, google, rows } = o;
  await f.seedStudent("s-new");
  await run(
    `INSERT INTO orders (id,reference,name,email,offer_id,lessons,weeks,amount_cents,method,state,student_id,created_at)
     VALUES ('o-new','REF-NEW','Test','new@example.test','pack-10',10,12,40000,'wise','paid','s-new',?)`,
    f.env.now(),
  );
  // One more, placed in the portal and not paid yet.
  await run(
    `INSERT INTO orders (id,reference,name,email,offer_id,lessons,weeks,amount_cents,method,ordered_by,created_at)
     VALUES ('o-open','REF-OPEN','Test','new@example.test','pack-10',10,12,40000,'wise','s-new',?)`,
    f.env.now(),
  );
  await run(
    `INSERT INTO payments (id,order_id,amount_cents,currency,method,received_on,created_at)
     VALUES ('pay-new','o-new',40000,'USD','wise','2027-01-01',0)`,
  );
  await pack("p-new", -30, 60, 10, "s-new");
  await run("UPDATE packages SET order_id='o-new' WHERE id='p-new'");
  await pack("p-mei", -30, 60);
  // A visitor with a call, who has nothing to do with the student.
  await f.seedContact("c-new");
  await put("l-call", at(-9, "10:00"), { kind: "call", who: "c-new", outcome: "attended" });
  await run("INSERT INTO introductions (email_key,kind,lesson_id) VALUES ('key','call','l-call')");
  await put("l-paid", at(-8, "10:00"), { who: "s-new" });
  expect((await post("/lessons/l-paid/mark", { outcome: "attended" })).status).toBe(200);
  expect((await post("/lessons/l-paid/settle", PAYMENT)).status).toBe(200);
  await run(
    "INSERT INTO attention (id,kind,lesson_id,details,seen_at) VALUES ('a-new','declined','l-paid','',0)",
  );
  const single = await firstLesson(await bookFor(at(3, "10:00"), [], "s-new"));
  const mine = await firstLesson(await bookFor(at(3, "14:00")));
  const count = async (table: string, where = "1") =>
    (await rows(`SELECT 1 FROM ${table} WHERE ${where}`)).length;
  const left = async () =>
    Object.fromEntries(
      await Promise.all(
        TABLES.map(async (table): Promise<[string, number]> => [table, await count(table)]),
      ),
    );
  const cancelled = () => google.requests.filter(({ method }) => method === "DELETE");
  return { ...o, single, mine, count, left, cancelled };
}
const TABLES = [
  "students",
  "contacts",
  "orders",
  "payments",
  "packages",
  "credit_entries",
  "lessons",
  "settlements",
  "slots",
  "calendar_jobs",
  "attention",
  "introductions",
];

test("a student goes with all orders, packages and lessons, and nobody else's", async () => {
  const { ines, rows, left, cancelled, single, mine, today } = await history();
  const events = await rows(`SELECT event_id FROM lessons WHERE id='${single.id}'`);
  expect((await ines(removeNew, "POST", undefined, "delete-new-1")).status).toBe(204);
  expect(await left()).toEqual({
    students: 2,
    contacts: 1,
    orders: 0,
    payments: 0,
    packages: 1,
    credit_entries: 2,
    lessons: 2,
    settlements: 0,
    slots: 2,
    calendar_jobs: 1,
    attention: 0,
    introductions: 1,
  });
  expect(await rows("SELECT id FROM lessons WHERE id<>'l-call'")).toEqual([{ id: mine.id }]);
  // Google tells the guests. What was taught stays in Ines's calendar.
  expect(cancelled()).toHaveLength(1);
  expect(cancelled()[0]?.url).toContain(String(events[0]?.event_id));
  expect(cancelled()[0]?.url).toContain("sendUpdates=all");
  expect((await ines(removeNew, "POST", undefined, "delete-new-1")).status).toBe(204);
  expect(cancelled()).toHaveLength(1);
  await today();
});

test("a repeating event is cancelled once", async () => {
  const { post, rows, at, day, ines, cancelled, count } = await history();
  const starts = [at(4, "16:00"), at(11, "16:00"), at(18, "16:00")];
  // 1 is Monday, 7 is Sunday.
  const weekday = new Date(starts[0] ?? 0).getUTCDay() || 7;
  const answer = await post("/students/s-new/lessons", {
    timezone: "UTC",
    weekly: { weekdays: [weekday], time: "16:00", firstDay: day(4), end: { count: 3 } },
    starts,
    acceptedWarnings: [],
  });
  expect(answer.status).toBe(200);
  expect(
    await rows("SELECT DISTINCT series_id FROM lessons WHERE series_id IS NOT NULL"),
  ).toHaveLength(1);
  expect((await ines(removeNew, "POST")).status).toBe(204);
  expect(cancelled()).toHaveLength(2);
  expect(await count("lessons", "student_id='s-new'")).toBe(0);
});

test("nothing is deleted while Google Calendar fails, and a retry finishes", async () => {
  const { ines, google, left } = await history();
  const before = await left();
  google.failNext(DOWN);
  expect((await ines(removeNew, "POST", undefined, "delete-new-1")).status).toBe(503);
  expect(await left()).toEqual(before);
  expect(await (await ines("/admin/students/s-new")).json()).toMatchObject({ status: "pending" });
  expect((await ines(removeNew, "POST", undefined, "delete-new-1")).status).toBe(204);
});

test("without a connection only a student with lessons ahead has to wait", async () => {
  const { ines, run, left, cancelFor, single } = await history();
  await run("UPDATE calendar_connection SET state='disconnected'");
  const before = await left();
  expect((await ines(removeNew, "POST")).status).toBe(503);
  expect(await left()).toEqual(before);
  await run("UPDATE calendar_connection SET state='connected'");
  expect((await cancelFor(single.id)).status).toBe(200);
  await run("UPDATE calendar_connection SET state='disconnected'");
  expect((await ines(removeNew, "POST")).status).toBe(204);
});

test.each(["queued", "unclear"])(
  "a student with a calendar change that is %s waits",
  async (state) => {
    const { ines, run, left, cancelled, single } = await history();
    await run("UPDATE calendar_jobs SET state=? WHERE lesson_id=?", state, single.id);
    const before = await left();
    expect((await ines(removeNew, "POST")).status).toBe(409);
    expect(await left()).toEqual(before);
    expect(cancelled()).toEqual([]);
  },
);

test("a lesson booked while the calendar is cleared isn't lost", async () => {
  const { ines, put, at, left, beforeCommit } = await history();
  const before = await left();
  beforeCommit(() => put("l-late", at(5, "10:00"), { who: "s-new" }));
  expect((await ines(removeNew, "POST")).status).toBe(409);
  expect(await left()).toEqual({
    ...before,
    lessons: Number(before.lessons) + 1,
    slots: Number(before.slots) + 1,
  });
  expect((await ines(removeNew, "POST")).status).toBe(204);
});
