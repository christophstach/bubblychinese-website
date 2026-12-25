import { asc, eq, sql } from "drizzle-orm";
import { expect, test } from "vitest";
import { openDb } from "../src/db";
import { audit } from "../src/schema/academy";
import { settlements } from "../src/schema/lessons";
import {
  DOWN,
  firstLesson,
  office,
  PAYMENT,
  readAdminLesson,
  statuses,
  verdict,
  WAIVER,
} from "./classroom";

type Office = Awaited<ReturnType<typeof office>>;
const RESERVED = { package_id: "p", kind: "reserve", lessons: -1 };
const USED = { package_id: "p", kind: "consume", lessons: 0 };

// Mei with five lessons for the next 30 days, one of them booked in three days.
async function withLesson() {
  const c = await office();
  await c.pack("p", 0, 30);
  return { ...c, lesson: await c.booked(c.at(3, "10:00")) };
}
// The same, with a lesson that nothing covers yet.
async function owing() {
  const c = await office();
  const lesson = await firstLesson(await c.bookFor(c.at(3, "10:00"), ["no-lesson"]));
  await c.pack("p", 0, 30);
  return { ...c, id: lesson.id, lesson };
}
const inPackage = (packageId = "p") => ({ kind: "package", packageId });
const openRest = (c: Office) =>
  c.f.db.batch([
    c.f.db.prepare("UPDATE lessons SET series_id='series'"),
    c.f.db.prepare(
      `INSERT INTO calendar_jobs (id,kind,series_id,payload,next_attempt,deadline,created_at)
       VALUES ('rest','rest','series','{}',9e15,9e15,0)`,
    ),
  ]);

test("a lesson can be marked from its start on", async () => {
  const c = await withLesson();
  const { id, startsAt } = c.lesson;
  await c.until(startsAt - 1);
  expect((await c.mark(id, "attended")).status).toBe(409);
  expect(await c.entries()).toEqual([RESERVED]);
  await c.until(startsAt);
  const marked = readAdminLesson(await (await c.mark(id, "attended")).json());
  expect(marked).toMatchObject({ state: "booked", outcome: "attended", covered: "package" });
  expect((await c.mark("nothing", "attended")).status).toBe(404);
  expect((await c.mark(id, "late")).status).toBe(400);
});

test.each(["attended", "missed"])(
  "%s uses the reserved lesson once, also corrected",
  async (first) => {
    const c = await withLesson();
    const { id, startsAt } = c.lesson;
    await c.until(startsAt);
    const mark = () => c.mark(id, first, "same-key-1");
    expect(statuses([await mark(), await mark()])).toEqual([200, 200]);
    expect(await c.balances()).toEqual({ p: 4 });
    expect(await c.entries()).toEqual([RESERVED, USED]);
    const other = first === "attended" ? "missed" : "attended";
    expect((await c.mark(id, other)).status).toBe(200);
    expect(await c.lessonOf(id)).toMatchObject({ outcome: other });
    expect((await c.mark(id, first)).status).toBe(200);
    expect(await c.balances()).toEqual({ p: 4 });
    expect(await c.entries()).toEqual([RESERVED, USED]);
    expect(
      await openDb(c.f.db)
        .select({ reason: audit.reason })
        .from(audit)
        .where(eq(audit.action, "lesson.mark"))
        .orderBy(asc(sql`rowid`))
        .all(),
    ).toEqual([first, other, first].map((outcome) => ({ reason: "Marked as " + outcome })));
  },
);

test("an unmarked lesson stays reserved after its package has expired", async () => {
  const c = await withLesson();
  await c.until(c.at(60, "10:00"));
  await c.minutes(1);
  expect(await c.entries()).toEqual([RESERVED]);
  expect((await c.today()).toMark.items).toMatchObject([{ id: c.lesson.id, outcome: null }]);
  expect((await c.mark(c.lesson.id, "attended")).status).toBe(200);
  expect(await c.entries()).toEqual([RESERVED, USED]);
  expect((await c.today()).toMark.items).toEqual([]);
});

test("marking an outstanding lesson, a trial or a call writes nothing into a package", async () => {
  const c = await owing();
  await c.f.seedContact("c-lena");
  await c.put("trial", c.at(3, "12:00"), { kind: "trial", who: "c-lena" });
  await c.put("call", c.at(3, "14:00"), { kind: "call", who: "c-lena" });
  await c.until(c.at(3, "14:00"));
  const marked = readAdminLesson(await (await c.mark(c.id, "missed")).json());
  expect(marked).toMatchObject({ outcome: "missed", outstanding: true });
  expect((await c.mark("trial", "attended")).status).toBe(200);
  expect(await c.lessonOf("trial")).toMatchObject({ outcome: "attended", outstanding: true });
  expect((await c.mark("call", "attended")).status).toBe(200);
  expect(await c.lessonOf("call")).toMatchObject({ outstanding: false, covered: null });
  expect(await c.entries()).toEqual([]);
});

test("only a booked lesson without an open change can be marked", async () => {
  const c = await withLesson();
  await c.put("holding", c.at(4, "08:00"), { state: "holding" });
  await c.put("failed", c.at(4, "10:00"), { state: "failed" });
  await c.put("cancelled", c.at(4, "12:00"), { state: "cancelled" });
  await c.put("late", c.at(4, "14:00"), { state: "cancelled", outcome: "late" });
  await c.put("leaving", c.at(4, "16:00"));
  c.google.revoke();
  await c.until(c.at(4, "15:50"));
  expect((await c.cancelFor("leaving")).status).toBe(200);
  await c.until(c.at(4, "16:30"));
  const answers = await Promise.all(
    ["holding", "failed", "cancelled", "late", "leaving"].map((id) => c.mark(id, "attended")),
  );
  expect(answers.map(({ status }) => status)).toEqual([409, 409, 409, 409, 409]);
  await openRest(c);
  expect((await c.mark(c.lesson.id, "attended")).status).toBe(409);
});

test("of a cancellation and a mark around the start, one counts", async () => {
  const c = await withLesson();
  const { id, startsAt } = c.lesson;
  await c.until(startsAt - 1);
  c.beforeCommit(async () => {
    c.f.advance(1);
    expect((await c.mark(id, "attended")).status).toBe(200);
  });
  expect((await c.cancelFor(id)).status).toBe(409);
  expect(await c.entries()).toEqual([RESERVED, USED]);
});

test("two marks at once use the lesson once", async () => {
  const c = await withLesson();
  const { id, startsAt } = c.lesson;
  await c.until(startsAt);
  c.beforeCommit(async () => {
    expect((await c.mark(id, "missed")).status).toBe(200);
  });
  expect((await c.mark(id, "attended")).status).toBe(409);
  expect(await c.lessonOf(id)).toMatchObject({ outcome: "missed" });
  expect(await c.entries()).toEqual([RESERVED, USED]);
  // Without a package, no entry would stop the second one.
  await c.put("owed", c.at(2, "10:00"));
  c.beforeCommit(async () => {
    expect((await c.mark("owed", "missed")).status).toBe(200);
  });
  expect((await c.mark("owed", "attended")).status).toBe(409);
});

test.each([
  [PAYMENT, "payment"],
  [WAIVER, "waiver"],
  [inPackage(), "package"],
])("an outstanding lesson is settled once (%s)", async (settlement, covered) => {
  const c = await owing();
  const settle = () => c.settle(c.id, settlement, "same-key-1");
  const settled = readAdminLesson(await (await settle()).json());
  const { amountCents, currency, method, receivedOn } = PAYMENT;
  const receipt = { amountCents, currency, method, receivedOn };
  const payment = covered === "payment" ? receipt : null;
  expect(settled).toMatchObject({ outstanding: false, covered, payment });
  expect((await settle()).status).toBe(200);
  for (const again of [PAYMENT, WAIVER, inPackage()])
    // One after another, so that each is refused for its own reason.
    // oxlint-disable-next-line no-await-in-loop
    expect((await c.settle(c.id, again)).status).toBe(409);
  expect(await c.balances()).toEqual({ p: covered === "package" ? 4 : 5 });
  const db = openDb(c.f.db);
  expect(
    await db
      .select({
        kind: settlements.kind,
        amountCents: settlements.amountCents,
        receivedOn: settlements.receivedOn,
        reason: settlements.reason,
      })
      .from(settlements)
      .all(),
  ).toEqual(
    covered === "package"
      ? []
      : [
          covered === "payment"
            ? { kind: "payment", amountCents: 4500, receivedOn: "2027-01-04", reason: null }
            : { kind: "waiver", amountCents: null, receivedOn: null, reason: WAIVER.reason },
        ],
  );
  expect(
    await db
      .select({ actor: audit.actor })
      .from(audit)
      .where(eq(audit.action, "lesson.settle"))
      .all(),
  ).toEqual([{ actor: "ines" }]);
});

test("a lesson settled with a package goes back into it like any other", async () => {
  const c = await owing();
  await c.settle(c.id, inPackage());
  expect((await c.cancel(c.id)).status).toBe(200);
  expect(await c.balances()).toEqual({ p: 5 });
  expect(await c.concerns()).toEqual([]);
});

test("a lesson that left its package by a move can be settled again", async () => {
  const c = await owing();
  await c.settle(c.id, inPackage());
  expect((await c.moveFor(c.id, c.at(40, "10:00"), ["no-lesson"])).status).toBe(200);
  expect(await c.lessonOf(c.id)).toMatchObject({ outstanding: true });
  expect((await c.settle(c.id, WAIVER)).status).toBe(200);
  expect(await c.balances()).toEqual({ p: 5 });
});

test("a lesson marked before it is settled with a package is off the balance once", async () => {
  const c = await owing();
  await c.until(c.lesson.startsAt);
  await c.mark(c.id, "attended");
  expect((await c.settle(c.id, inPackage())).status).toBe(200);
  expect(await c.balances()).toEqual({ p: 4 });
  expect(await c.entries()).toEqual([RESERVED, USED]);
  expect((await c.mark(c.id, "missed")).status).toBe(200);
  expect(await c.entries()).toEqual([RESERVED, USED]);
});

test("a package has to be the student's, valid on that day, with a lesson left", async () => {
  const c = await owing();
  await c.pack("tom", 0, 30, 5, "s-tom");
  await c.pack("early", 0, 2);
  await c.pack("next", 4, 30);
  await c.pack("empty", 0, 30, 1);
  await firstLesson(await c.bookFor(c.at(4, "10:00")));
  const answers = await Promise.all(
    ["tom", "early", "next", "nothing"].map((id) => c.settle(c.id, inPackage(id))),
  );
  expect(answers.map(({ status }) => status)).toEqual([400, 400, 400, 400]);
  expect((await c.settle(c.id, inPackage("empty"))).status).toBe(409);
  expect(await c.balances()).toEqual({ p: 5, tom: 5, early: 5, next: 5, empty: 0 });
  // It ended earlier right before the commit.
  c.beforeCommit(async () => {
    const shorter = { lessons: 0, lastDay: c.day(2), reason: "Agreed" };
    expect((await c.post("/packages/p/change", shorter)).status).toBe(200);
  });
  expect((await c.settle(c.id, inPackage())).status).toBe(409);
  expect(await c.lessonOf(c.id)).toMatchObject({ outstanding: true });
});

test("the package's days are days in Ines's timezone", async () => {
  const c = await office();
  await c.run("UPDATE settings SET value='Asia/Taipei' WHERE key='timezone'");
  // Midnight of day 4 in Taipei.
  await c.put("before", c.at(3, "14:00"));
  await c.put("after", c.at(3, "16:00"));
  await c.pack("p", 4, 30);
  expect((await c.settle("before", inPackage())).status).toBe(400);
  expect((await c.settle("after", inPackage())).status).toBe(200);
});

test("nothing is settled that isn't owed", async () => {
  const c = await withLesson();
  await c.f.seedContact("c-lena");
  await c.put("call", c.at(5, "08:00"), { kind: "call", who: "c-lena" });
  await c.put("cancelled", c.at(5, "10:00"), { state: "cancelled" });
  await c.put("failed", c.at(5, "12:00"), { state: "failed" });
  await c.put("holding", c.at(5, "14:00"), { state: "holding" });
  const answers = await Promise.all(
    [c.lesson.id, "call", "cancelled", "failed", "holding"].map((id) => c.settle(id, WAIVER)),
  );
  expect(answers.map(({ status }) => status)).toEqual([409, 409, 409, 409, 409]);
  expect((await c.settle("nothing", WAIVER)).status).toBe(404);
  expect((await c.settle("call", { kind: "waiver", reason: "" })).status).toBe(400);
});

test("an outstanding lesson that was cancelled late is still owed and can be settled", async () => {
  const c = await owing();
  await c.cancelFor(c.id, true);
  expect(await c.lessonOf(c.id)).toMatchObject({ state: "cancelled", outstanding: true });
  expect((await c.settle(c.id, inPackage())).status).toBe(200);
  expect(await c.lessonOf(c.id)).toMatchObject({ outstanding: false, covered: "package" });
  expect(await c.entries()).toEqual([RESERVED, USED]);
});

test("a trial is paid or waived once, and never taken from a package", async () => {
  const c = await office();
  await c.f.seedContact("c-lena");
  await c.pack("p", 0, 30);
  await c.put("trial", c.at(3, "10:00"), { kind: "trial", who: "c-lena" });
  expect((await c.today()).unpaidTrials.items).toHaveLength(1);
  expect((await c.settle("trial", inPackage())).status).toBe(400);
  const paid = await c.settle("trial", { ...PAYMENT, amountCents: 2000 });
  expect(readAdminLesson(await paid.json())).toMatchObject({
    covered: "payment",
    outstanding: false,
    instructions: "",
  });
  expect((await c.settle("trial", WAIVER)).status).toBe(409);
  expect((await c.today()).unpaidTrials.items).toEqual([]);
  expect((await c.cancelFor("trial")).status).toBe(200);
  expect(await c.concerns()).toEqual([{ kind: "paid-cancellation", lesson_id: "trial" }]);
});

test("two settlements at once leave one", async () => {
  const c = await owing();
  c.beforeCommit(async () => {
    expect((await c.settle(c.id, inPackage())).status).toBe(200);
  });
  expect((await c.settle(c.id, PAYMENT)).status).toBe(409);
  expect(await openDb(c.f.db).select({ kind: settlements.kind }).from(settlements).all()).toEqual(
    [],
  );
  const second = await firstLesson(await c.bookFor(c.at(40, "10:00"), ["no-lesson"]));
  await c.pack("q", 35, 50);
  c.beforeCommit(async () => {
    expect((await c.settle(second.id, WAIVER)).status).toBe(200);
  });
  expect((await c.settle(second.id, inPackage("q"))).status).toBe(409);
  expect(await c.balances()).toEqual({ p: 4, q: 5 });
});

test("a lesson isn't settled while it moves, is cancelled, or its series changes", async () => {
  const c = await owing();
  const settleAll = async () =>
    statuses([
      await c.settle(c.id, PAYMENT),
      await c.settle(c.id, WAIVER),
      await c.settle(c.id, inPackage()),
    ]);
  // Its move into a package starts right before the settlement is committed.
  c.beforeCommit(async () => {
    c.google.failNext("none");
    c.google.failNext("none");
    c.google.failNext(DOWN);
    expect((await c.moveFor(c.id, c.at(4, "10:00"))).status).toBe(200);
  });
  expect((await c.settle(c.id, PAYMENT)).status).toBe(409);
  expect(await settleAll()).toEqual([409, 409, 409]);
  await c.minutes(1);
  expect(await c.lessonOf(c.id)).toMatchObject({ covered: "package", outstanding: false });
  expect(await c.balances()).toEqual({ p: 4 });
  expect(await openDb(c.f.db).select({ id: settlements.id }).from(settlements).all()).toEqual([]);

  const other = await firstLesson(await c.bookFor(c.at(40, "10:00"), ["no-lesson"]));
  c.beforeCommit(() => openRest(c));
  expect((await c.settle(other.id, WAIVER)).status).toBe(409);
  await c.run("UPDATE calendar_jobs SET state='failed' WHERE id='rest'");
  c.beforeCommit(async () => {
    c.google.failNext(DOWN);
    expect((await c.cancelFor(other.id, true)).status).toBe(200);
  });
  expect((await c.settle(other.id, WAIVER)).status).toBe(409);
  expect(await verdict(await c.settle(other.id, WAIVER))).toEqual([409]);
  await c.minutes(1);
  expect((await c.settle(other.id, WAIVER)).status).toBe(200);
});

test("a settlement right before a move leaves the lesson out of its package", async () => {
  const c = await owing();
  c.beforeCommit(async () => {
    expect((await c.settle(c.id, PAYMENT)).status).toBe(200);
  });
  expect((await c.moveFor(c.id, c.at(4, "10:00"))).status).toBe(409);
  expect((await c.moveFor(c.id, c.at(4, "10:00"))).status).toBe(200);
  expect(await c.balances()).toEqual({ p: 5 });
  expect(await c.lessonOf(c.id)).toMatchObject({ covered: "payment" });
});

test("a mark and a settlement at once still use the lesson once", async () => {
  const c = await owing();
  await c.until(c.lesson.startsAt);
  c.beforeCommit(async () => {
    expect((await c.settle(c.id, inPackage())).status).toBe(200);
  });
  expect((await c.mark(c.id, "attended")).status).toBe(409);
  expect((await c.mark(c.id, "attended")).status).toBe(200);
  expect(await c.entries()).toEqual([RESERVED, USED]);

  await c.put("second", c.at(2, "10:00"));
  c.beforeCommit(async () => {
    expect((await c.mark("second", "attended")).status).toBe(200);
  });
  expect((await c.settle("second", inPackage())).status).toBe(409);
  expect((await c.settle("second", inPackage())).status).toBe(200);
  expect(await c.balances()).toEqual({ p: 3 });
  expect(await c.entries()).toEqual([RESERVED, USED, RESERVED, USED]);
});

test("a settlement taken back is ignored across reads, resettling, moves, and cancellations", async () => {
  const c = await owing();
  expect((await c.settle(c.id, PAYMENT)).status).toBe(200);
  expect((await c.undo(c.id)).status).toBe(200);
  expect(await c.lessonOf(c.id)).toMatchObject({ outstanding: true, covered: null });
  expect((await c.today()).outstanding.items).toMatchObject([{ id: c.id }]);
  // Moving into a valid package works again now that the payment is taken back.
  expect((await c.moveFor(c.id, c.at(4, "10:00"))).status).toBe(200);
  expect(await c.lessonOf(c.id)).toMatchObject({ outstanding: false, covered: "package" });
  expect((await c.cancelFor(c.id)).status).toBe(200);
  expect(await c.concerns()).toEqual([]);

  const second = await firstLesson(await c.bookFor(c.at(40, "10:00"), ["no-lesson"]));
  expect((await c.settle(second.id, PAYMENT)).status).toBe(200);
  expect((await c.undo(second.id)).status).toBe(200);
  expect((await c.settle(second.id, WAIVER)).status).toBe(200);
  expect(await c.lessonOf(second.id)).toMatchObject({ outstanding: false, covered: "waiver" });
});

test.each([PAYMENT, WAIVER])(
  "a settlement is taken back once and stays on record (%s)",
  async (as) => {
    const c = await owing();
    expect((await c.settle(c.id, as)).status).toBe(200);
    const undo = () => c.undo(c.id, "Entered twice", "same-key-1");
    const open = readAdminLesson(await (await undo()).json());
    expect(open).toMatchObject({ outstanding: true, covered: null, payment: null });
    // Entered again. Repeating the first request must not take that back too.
    expect((await c.settle(c.id, as)).status).toBe(200);
    expect((await undo()).status).toBe(200);
    expect(await c.lessonOf(c.id)).toMatchObject({ outstanding: false, covered: as.kind });
    const db = openDb(c.f.db);
    expect(
      await db
        .select({
          kind: settlements.kind,
          counts: sql<number>`${settlements.voidedAt} IS NULL`.mapWith(Number),
        })
        .from(settlements)
        .orderBy(asc(sql`rowid`))
        .all(),
    ).toEqual([
      { kind: as.kind, counts: 0 },
      { kind: as.kind, counts: 1 },
    ]);
    expect(
      await db
        .select({ actor: audit.actor, reason: audit.reason })
        .from(audit)
        .where(eq(audit.action, "lesson.settle.undo"))
        .all(),
    ).toEqual([{ actor: "ines", reason: "Entered twice" }]);
  },
);

test("only a payment or waiver can be taken back, with a reason", async () => {
  const c = await owing();
  expect((await c.undo(c.id)).status).toBe(409);
  expect((await c.undo("nothing")).status).toBe(404);
  await c.settle(c.id, inPackage());
  expect((await c.undo(c.id)).status).toBe(409);
  expect(await c.lessonOf(c.id)).toMatchObject({ covered: "package" });
  const second = await firstLesson(await c.bookFor(c.at(40, "10:00"), ["no-lesson"]));
  await c.settle(second.id, PAYMENT);
  expect((await c.undo(second.id, " ")).status).toBe(400);
  expect(await c.lessonOf(second.id)).toMatchObject({ covered: "payment" });
});

test("nothing is taken back while the lesson changes", async () => {
  const c = await owing();
  await c.settle(c.id, PAYMENT);
  await openRest(c);
  expect((await c.undo(c.id)).status).toBe(409);
  expect(await c.lessonOf(c.id)).toMatchObject({ covered: "payment" });
  await c.run("UPDATE calendar_jobs SET state='done'");
  expect((await c.undo(c.id)).status).toBe(200);
});

test.each([true, false])(
  "taking back the payment of a cancelled lesson closes the note about it (used up: %s)",
  async (used) => {
    const c = await owing();
    await c.settle(c.id, PAYMENT);
    expect((await c.cancelFor(c.id, used)).status).toBe(200);
    expect(await c.concerns()).toEqual([{ kind: "paid-cancellation", lesson_id: c.id }]);
    expect((await c.undo(c.id)).status).toBe(200);
    expect(await c.concerns()).toEqual([]);
    // Only a lesson that is used up still has to be paid.
    expect(await c.lessonOf(c.id)).toMatchObject({ outstanding: used, covered: null });
  },
);
