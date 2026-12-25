import { LessonPackageSchema } from "@bubblychinese/contracts";
import { eq } from "drizzle-orm";
import { Schema } from "effect";
import { expect, test } from "vitest";
import { creditEntry, packagesOf, releaseLessons } from "../src/packages";
import { audit, operations } from "../src/schema/academy";
import { creditEntries, packages, payments } from "../src/schema/orders";
import { BUYER, RECEIPT, shop } from "./shop";
import { anyText } from "./matchers";

const confirmed = Schema.decodeUnknownSync(Schema.Struct({ studentId: Schema.String }));
const lessonPackages = Schema.decodeUnknownSync(Schema.Array(LessonPackageSchema));

test("confirming a payment adds the student, the payment and the lessons", async () => {
  const { db, ines, place, list } = await shop();
  const order = await place();
  const answer = await ines("/admin/orders/" + order.id + "/confirm", "POST", RECEIPT, "confirm-1");
  expect(answer.status).toBe(200);
  const { studentId } = confirmed(await answer.json());
  expect(await (await ines("/admin/students/" + studentId)).json()).toMatchObject({
    name: "Lena Koch",
    email: "Lena@Example.test",
    status: "pending",
  });
  expect(await (await ines("/admin/students/" + studentId + "/packages")).json()).toEqual([
    {
      id: anyText(),
      reference: order.reference,
      granted: 10,
      available: 10,
      startsOn: "2027-01-05",
      lastDay: "2027-03-15",
      expired: false,
    },
  ]);
  expect((await list())[0]?.state).toBe("paid");
  const replay = await ines("/admin/orders/" + order.id + "/confirm", "POST", RECEIPT, "confirm-1");
  expect(replay.status).toBe(200);
  expect(confirmed(await replay.json())).toEqual({ studentId });
  const storedPayments = await db
    .select({
      amountCents: payments.amountCents,
      currency: payments.currency,
      method: payments.method,
    })
    .from(payments)
    .all();
  expect(storedPayments).toEqual([{ amountCents: 40_000, currency: "USD", method: "wise" }]);
  const storedEntries = await db
    .select({ kind: creditEntries.kind, lessons: creditEntries.lessons })
    .from(creditEntries)
    .all();
  expect(storedEntries).toEqual([{ kind: "grant", lessons: 10 }]);
  const expiry = await db.select({ expiresAt: packages.expiresAt }).from(packages).get();
  // Midnight in Taipei after 15 March.
  expect(expiry?.expiresAt).toBe(Date.parse("2027-03-15T16:00:00Z"));
  const confirmAudits = await db
    .select({ action: audit.action, target: audit.target, reason: audit.reason })
    .from(audit)
    .where(eq(audit.action, "order.confirm"))
    .all();
  expect(confirmAudits).toEqual([
    {
      action: "order.confirm",
      target: order.id,
      reason: "Payment received for " + order.reference,
    },
  ]);
});

test("two confirmations at once grant the lessons once", async () => {
  const { db, ines, place, count } = await shop();
  const order = await place();
  const confirm = (key?: string) =>
    ines("/admin/orders/" + order.id + "/confirm", "POST", RECEIPT, key);
  const answers = await Promise.all([confirm("same-key-1"), confirm("same-key-1"), confirm()]);
  const good = answers.filter((answer) => answer.status === 200);
  const bodies = new Set(await Promise.all(good.map((answer) => answer.text())));
  expect(bodies.size).toBe(1);
  expect(answers.every((answer) => [200, 409].includes(answer.status))).toBe(true);
  expect((await confirm()).status).toBe(409);
  const counts = await Promise.all(
    (["payments", "packages", "credit_entries"] as const).map((table) => count(table)),
  );
  expect(counts).toEqual([1, 1, 1]);
  expect(await count("students")).toBe(3);
  expect(
    await db
      .select({
        amountCents: payments.amountCents,
        currency: payments.currency,
        method: payments.method,
      })
      .from(payments)
      .all(),
  ).toEqual([{ amountCents: 40_000, currency: "USD", method: "wise" }]);
  expect(
    await db
      .select({ kind: creditEntries.kind, lessons: creditEntries.lessons })
      .from(creditEntries)
      .all(),
  ).toEqual([{ kind: "grant", lessons: 10 }]);
  expect(
    await db
      .select({ action: audit.action, target: audit.target })
      .from(audit)
      .where(eq(audit.action, "order.confirm"))
      .all(),
  ).toEqual([{ action: "order.confirm", target: order.id }]);
});

test("Ines can choose an existing student, who then sees the lessons", async () => {
  const { ines, mei, place, count } = await shop();
  const order = await place({ ...BUYER, email: "S-Mei@example.test" });
  expect(await (await ines("/admin/orders/" + order.id)).json()).toMatchObject({
    matches: [{ id: "s-mei", name: "Test", status: "active" }],
  });
  expect(await (await mei("/member/packages")).json()).toEqual([]);
  const receipt = { ...RECEIPT, studentId: "s-mei" };
  expect((await ines("/admin/orders/" + order.id + "/confirm", "POST", receipt)).status).toBe(200);
  expect(await (await mei("/member/packages")).json()).toMatchObject([{ available: 10 }]);
  expect(await count("students")).toBe(2);
});

test("a refused confirmation leaves nothing behind", async () => {
  const { f, db, ines, place, count } = await shop();
  await f.db.prepare("UPDATE students SET status='suspended' WHERE id='s-tom'").run();
  const order = await place();
  const confirm = (change: object) =>
    ines("/admin/orders/" + order.id + "/confirm", "POST", { ...RECEIPT, ...change });
  const answers = await Promise.all([
    confirm({ studentId: "s-tom" }),
    confirm({ studentId: "nobody" }),
    confirm({ amountCents: 0 }),
    confirm({ amountCents: 1.5 }),
    confirm({ startsOn: "2027-02-30" }),
    confirm({ currency: "usd" }),
  ]);
  expect(answers.map((answer) => answer.status)).toEqual([409, 409, 400, 400, 400, 400]);
  await f.db.prepare("ALTER TABLE credit_entries RENAME TO away").run();
  expect((await confirm({})).status).toBe(503);
  await f.db.prepare("ALTER TABLE away RENAME TO credit_entries").run();
  expect(
    await Promise.all(
      (["payments", "packages", "credit_entries", "students"] as const).map((table) =>
        count(table),
      ),
    ),
  ).toEqual([0, 0, 0, 2]);
  expect(
    await db
      .select({ action: audit.action })
      .from(audit)
      .where(eq(audit.action, "order.confirm"))
      .all(),
  ).toEqual([]);
  expect(
    await db
      .select({ action: operations.action })
      .from(operations)
      .where(eq(operations.action, "order.confirm"))
      .all(),
  ).toEqual([]);
  expect((await confirm({})).status).toBe(200);
});

test("a cancelled order can't be paid and a paid one can't be cancelled", async () => {
  const { ines, place, count } = await shop();
  const [first, second] = [await place(), await place()];
  const cancel = (id: string) =>
    ines("/admin/orders/" + id + "/cancel", "POST", { reason: "Changed their mind" });
  const confirm = (id: string) => ines("/admin/orders/" + id + "/confirm", "POST", RECEIPT);
  expect(await (await cancel(first.id)).json()).toMatchObject({ state: "cancelled" });
  expect((await confirm(first.id)).status).toBe(409);
  expect((await confirm(second.id)).status).toBe(200);
  expect((await cancel(second.id)).status).toBe(409);
  expect((await confirm("missing")).status).toBe(404);
  expect(await count("packages")).toBe(1);
});

test("Ines enters an existing student's lessons and corrects them with a reason", async () => {
  const { f, ines, mei } = await shop();
  const opening = {
    lessons: 5,
    startsOn: "2026-12-01",
    lastDay: "2027-06-30",
    reason: "Bought before",
  };
  const path = "/admin/students/s-mei/packages";
  const [added] = lessonPackages(await (await ines(path, "POST", opening)).json());
  const change = (body: object) =>
    ines("/admin/packages/" + added?.id + "/change", "POST", {
      lessons: 0,
      lastDay: "2027-06-30",
      reason: "Agreed",
      ...body,
    });
  // Both would fit alone. Together they would take more than there is.
  const race = await Promise.all([change({ lessons: -3 }), change({ lessons: -3 })]);
  expect(race.map((answer) => answer.status).toSorted((a, b) => a - b)).toEqual([200, 409]);
  expect((await change({ lessons: 1, lastDay: "2027-07-31" })).status).toBe(200);
  expect(await (await mei("/member/packages")).json()).toMatchObject([
    { reference: null, granted: 5, available: 3, lastDay: "2027-07-31" },
  ]);
  const refused = await Promise.all([
    change({ lessons: 1, reason: "" }),
    change({ lessons: 0, lastDay: "2027-07-31" }),
    change({ lastDay: "2026-11-30" }),
    ines(path, "POST", { ...opening, lastDay: "2026-11-30" }),
    ines("/admin/students/nobody/packages", "POST", opening),
    mei(path, "POST", opening),
  ]);
  expect(refused.map((answer) => answer.status)).toEqual([400, 400, 400, 400, 404, 403]);
  await expect(f.db.prepare("DELETE FROM credit_entries").run()).rejects.toThrow(/immutable/u);
  await expect(f.db.prepare("UPDATE credit_entries SET lessons=9").run()).rejects.toThrow(
    /immutable/u,
  );
});

test("lessons stop counting right after midnight in Ines's timezone", async () => {
  const { f, db, ines } = await shop();
  const today = new Date(f.env.now()).toISOString().slice(0, 10);
  await ines("/admin/students/s-tom/packages", "POST", {
    lessons: 2,
    startsOn: "2026-01-01",
    lastDay: today,
    reason: "Bought before",
  });
  const end = (await db.select({ expiresAt: packages.expiresAt }).from(packages).get())?.expiresAt;
  if (end === undefined) throw new Error("Package expiry is missing");
  const expired = async () => (await packagesOf(f.env, "s-tom")).map((entry) => entry.expired);
  f.advance(end - f.env.now() - 1);
  expect(await expired()).toEqual([false]);
  f.advance(1);
  expect(await expired()).toEqual([true]);
});

test("a reserved lesson lowers the balance once, and using it changes nothing more", async () => {
  const { f, ines } = await shop();
  await ines("/admin/students/s-tom/packages", "POST", {
    lessons: 2,
    startsOn: "2026-12-01",
    lastDay: "2027-06-30",
    reason: "Bought before",
  });
  await f.db
    .prepare(
      `INSERT INTO lessons (id,kind,student_id,starts_at,ends_at,timezone,cutoff_hours,event_id,created_at)
       VALUES ('a','lesson','s-tom',0,1,'UTC',24,'event-a',0)`,
    )
    .run();
  const [pack] = await packagesOf(f.env, "s-tom");
  const enter = (kind: "reserve" | "release" | "consume", lessons: number) =>
    creditEntry(f.env, {
      packageId: pack?.id ?? "",
      lessonId: "a",
      kind,
      lessons,
      reason: "",
      actor: "ines",
    }).run();
  const available = async () => (await packagesOf(f.env, "s-tom"))[0]?.available;
  await enter("reserve", -1);
  expect(await available()).toBe(1);
  await enter("consume", 0);
  expect(await available()).toBe(1);
  await enter("release", 1);
  expect(await available()).toBe(2);
});

test("releaseLessons gives back reserved lessons once, respecting consume and package filter", async () => {
  const { f, db, ines } = await shop();
  await ines("/admin/students/s-tom/packages", "POST", {
    lessons: 2,
    startsOn: "2026-12-01",
    lastDay: "2027-06-30",
    reason: "First",
  });
  await ines("/admin/students/s-tom/packages", "POST", {
    lessons: 1,
    startsOn: "2026-12-01",
    lastDay: "2027-07-31",
    reason: "Second",
  });
  const [secondPack, firstPack] = await packagesOf(f.env, "s-tom");
  if (!firstPack || !secondPack) throw new Error("Packages are missing");
  await f.db.batch(
    ["a", "b", "c"].map((id, index) =>
      f.db
        .prepare(
          `INSERT INTO lessons (id,kind,student_id,starts_at,ends_at,timezone,cutoff_hours,event_id,created_at)
           VALUES (?1,'lesson','s-tom',?2,?3,'UTC',24,?4,0)`,
        )
        .bind(id, index * 10, index * 10 + 1, "event-" + id),
    ),
  );
  await db.batch([
    creditEntry(f.env, {
      packageId: firstPack.id,
      lessonId: "a",
      kind: "reserve",
      lessons: -1,
      reason: "Hold a",
      actor: "ines",
    }),
    creditEntry(f.env, {
      packageId: firstPack.id,
      lessonId: "b",
      kind: "reserve",
      lessons: -1,
      reason: "Hold b",
      actor: "ines",
    }),
    creditEntry(f.env, {
      packageId: firstPack.id,
      lessonId: "b",
      kind: "consume",
      lessons: 0,
      reason: "Use b",
      actor: "ines",
    }),
    creditEntry(f.env, {
      packageId: secondPack.id,
      lessonId: "c",
      kind: "reserve",
      lessons: -1,
      reason: "Hold c",
      actor: "ines",
    }),
  ]);
  await releaseLessons(f.env, ["a", "b", "c"], "Cancelled", "ines", firstPack.id).run();
  await releaseLessons(f.env, ["a", "b", "c"], "Cancelled again", "ines", firstPack.id).run();
  const after = await packagesOf(f.env, "s-tom");
  expect(after.find((entry) => entry.id === firstPack.id)?.available).toBe(1);
  expect(after.find((entry) => entry.id === secondPack.id)?.available).toBe(0);
  await releaseLessons(f.env, ["c"], "Cancelled", "ines").run();
  expect(
    (await packagesOf(f.env, "s-tom")).find((entry) => entry.id === secondPack.id)?.available,
  ).toBe(1);
});
