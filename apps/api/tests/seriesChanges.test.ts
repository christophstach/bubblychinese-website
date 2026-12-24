import type { AdminLesson, Weekly } from "@bubblychinese/contracts";
import { expect, test } from "vitest";
import { compactTime, instanceId } from "../src/calendar/events";
import { DAY, DOWN, HOUR, MINUTE, NO, PAYMENT, verdict, WAIVER } from "./classroom";
import { adminLessonsIn, nth, planner, queriesOf, type Planner } from "./planner";

const WEEK = 7 * DAY;

// Mei's weekly lessons at 10:00 from day 3 on, in a package with more to spare.
async function weekly(
  count = 4,
  prepare: (c: Planner) => Promise<unknown> = (c) => c.pack("p", 0, 110, 10),
) {
  const c = await planner();
  await prepare(c);
  const dates = c.weeks(3, "10:00", count);
  const lessons = await c.bookedWeekly(c.rule(3, "10:00", count), dates);
  const [event] = await c.rows("SELECT DISTINCT event_id AS id FROM lessons");
  c.google.requests.length = 0;
  return { ...c, old: String(event?.id), dates, ids: lessons.map(({ id }) => id) };
}
type Series = Awaited<ReturnType<typeof weekly>>;
// The rule that moves everything from the second lesson on to 14:00, and its starts.
const later = (c: Series, count = c.dates.length - 1, change: Partial<Weekly> = {}) => ({
  rule: c.rule(10, "14:00", count, change),
  starts: c.weeks(10, "14:00", count),
});
const changeAll = (c: Series, options?: Parameters<Planner["rest"]>[3]) =>
  c.rest(nth(c.ids, 1), later(c).rule, later(c).starts, options);
const idsAt = (lessons: readonly AdminLesson[]) =>
  lessons.map(({ id, startsAt, state }) => [id, startsAt, state]);
const attention = (c: Series) => c.concerns();
const openJobs = (c: Series) =>
  c.rows("SELECT kind FROM calendar_jobs WHERE state IN ('queued','unclear') ORDER BY rowid");
// Google is out of reach until every job is unclear.
const lose = async (c: Series) => {
  c.google.revoke();
  await c.minutes(16);
};
const answer = async (c: Series, choice: "done" | "undone") => {
  const { items } = (await c.today()).attention;
  const entry = items.find(({ kind }) => kind === "unclear-event");
  const doubt = entry?.doubts[0];
  if (!entry || !doubt) throw new Error("Nothing is unclear");
  return (await c.resolve(entry.id, { job: doubt.job, answer: choice })).status;
};

test("all later lessons move to a new event, and earlier ones keep theirs", async () => {
  const c = await weekly();
  const { starts } = later(c);
  const lessons = await adminLessonsIn(await changeAll(c));
  expect(idsAt(lessons)).toEqual(starts.map((start, index) => [c.ids[index + 1], start, "booked"]));
  // The new event exists before the old one ends.
  expect(c.calls().filter((call) => call !== "POST freeBusy")).toEqual([
    expect.stringMatching(/^GET calendars\/[^/]+\/events$/u),
    expect.stringMatching(/^POST calendars\/[^/]+\/events$/u),
    expect.stringMatching(new RegExp("^GET .*/events/" + c.old, "u")),
    expect.stringMatching(new RegExp("^PATCH .*/events/" + c.old, "u")),
  ]);
  expect(c.inGoogle()).toEqual([c.dates[0], ...starts]);
  expect(c.google.read(c.old)?.recurrence?.[0]).toContain(
    "UNTIL=" + compactTime(nth(c.dates, 1) - 1000),
  );
  expect(await c.held()).toEqual(
    [c.dates[0], ...starts].map((start, index) => [c.ids[index], start]),
  );
  expect(await c.rows("SELECT occurrence_at AS at FROM lessons ORDER BY starts_at")).toEqual(
    [c.dates[0], ...starts].map((at) => ({ at })),
  );
  expect(await c.rows("SELECT DISTINCT series_id FROM lessons")).toHaveLength(1);
  expect(await c.balances()).toEqual({ p: 6 });
  expect((await c.rows("SELECT reason FROM audit ORDER BY rowid DESC LIMIT 1"))[0]).toEqual({
    reason: "New job",
  });
  expect(await openJobs(c)).toEqual([]);
});

test("the preview lists what was moved before, what each lesson becomes, and writes nothing", async () => {
  const c = await weekly();
  const { rule, starts } = later(c);
  // The third is moved, and the last one already has an event of its own.
  await c.moveFor(nth(c.ids, 2), nth(c.dates, 2) + DAY);
  c.appointment("dentist", nth(starts, 1), nth(starts, 1) + HOUR);
  await c.put("tom", nth(starts, 2) - HOUR, { who: "s-tom" });
  const before = await c.snapshot();
  const plan = await c.plannedRest(nth(c.ids, 1), rule);
  expect(plan.lessons).toEqual([
    {
      id: c.ids[1],
      startsAt: c.dates[1],
      originalAt: c.dates[1],
      moved: false,
      becomes: starts[0],
    },
    {
      id: c.ids[2],
      startsAt: nth(c.dates, 2) + DAY,
      originalAt: c.dates[2],
      moved: true,
      becomes: starts[1],
    },
    {
      id: c.ids[3],
      startsAt: c.dates[3],
      originalAt: c.dates[3],
      moved: false,
      becomes: starts[2],
    },
  ]);
  expect(plan.dates.map(({ status, warnings }) => [status, warnings])).toEqual([
    ["free", []],
    ["taken", ["appointment"]],
    ["taken", []],
  ]);
  // One lesson fewer: the one that is furthest away has to go.
  const fewer = await c.plannedRest(nth(c.ids, 1), rule, starts.slice(0, 2));
  expect(fewer.lessons.map(({ becomes }) => becomes)).toEqual([starts[0], starts[1], null]);
  expect(fewer.dates.map(({ status }) => status)).toEqual(["free", "taken", "skipped"]);
  // On another weekday, skipping the middle week drops the lesson of that week.
  const wednesday = c.rule(11, "10:00", 3);
  const others = [c.at(11, "10:00"), c.at(25, "10:00")];
  const skipped = await c.plannedRest(nth(c.ids, 1), wednesday, others);
  expect(skipped.lessons.map(({ becomes }) => becomes)).toEqual([others[0], null, others[1]]);
  expect(await c.snapshot()).toEqual(before);
});

test("the series' own old times don't count as taken", async () => {
  const c = await weekly();
  const rule = c.rule(10, "10:30", 3);
  const plan = await c.plannedRest(nth(c.ids, 1), rule);
  expect(plan.dates.map(({ status }) => status)).toEqual(["free", "free", "free"]);
  const starts = c.weeks(10, "10:30", 3);
  expect((await c.rest(nth(c.ids, 1), rule, starts)).status).toBe(200);
  expect(c.inGoogle()).toEqual([c.dates[0], ...starts]);
});

test("dates that keep their time stay with their lesson", async () => {
  const c = await weekly();
  const starts = [nth(c.dates, 1), nth(c.dates, 2) + 4 * HOUR, nth(c.dates, 3)];
  // A kept date is not measured against the rules again.
  await c.rules({ exceptions: [{ day: c.day(10), hours: [] }] });
  const lessons = await adminLessonsIn(await c.rest(nth(c.ids, 1), c.rule(10, "10:00", 3), starts));
  expect(idsAt(lessons)).toEqual(starts.map((start, index) => [c.ids[index + 1], start, "booked"]));
  expect(c.inGoogle()).toEqual([c.dates[0], ...starts]);
  expect(await c.held()).toHaveLength(4);
  // And again, now that some have an event of their own.
  const again = starts.map((start) => start + HOUR);
  expect(
    (await c.rest(nth(c.ids, 1), c.rule(10, "11:00", 3), again, { accepted: ["outside-hours"] }))
      .status,
  ).toBe(200);
  expect(c.inGoogle()).toEqual([c.dates[0], ...again]);
  expect(await c.balances()).toEqual({ p: 6 });
});

test("lessons moved past or ahead of the change belong to it, wherever they are now", async () => {
  const c = await weekly(5);
  // The first goes behind the change, and the fourth before it.
  await c.moveFor(nth(c.ids, 0), nth(c.dates, 2) + DAY);
  await c.moveFor(nth(c.ids, 3), nth(c.dates, 0) + DAY);
  const { rule, starts } = later(c, 5);
  const plan = await c.plannedRest(nth(c.ids, 1), rule);
  expect(plan.lessons.map(({ id }) => id)).toEqual([3, 1, 2, 0, 4].map((index) => c.ids[index]));
  expect((await c.rest(nth(c.ids, 1), rule, starts)).status).toBe(200);
  expect(c.inGoogle()).toEqual(starts);
  expect((await c.held()).map((slot) => slot[1])).toEqual(starts);
});

test("starting with a lesson that was moved ahead takes everything after it", async () => {
  const c = await weekly();
  await c.moveFor(nth(c.ids, 3), nth(c.dates, 1) + DAY);
  const { rule, starts } = later(c, 2, {});
  const plan = await c.plannedRest(nth(c.ids, 3), rule, starts);
  expect(plan.lessons.map(({ id }) => id)).toEqual([c.ids[3], c.ids[2]]);
});

test("dropped lessons are cancelled as if Ines had done it one by one", async () => {
  const c = await weekly(6, async (o) => {
    await o.pack("p", 0, 25, 4);
    await o.run("UPDATE students SET enforce_credits=0");
  });
  // The last two are outstanding. One of them is paid, the other isn't.
  const [paid, owed] = [nth(c.ids, 4), nth(c.ids, 5)];
  expect((await c.settle(paid, PAYMENT)).status).toBe(200);
  const starts = [nth(c.dates, 2), nth(c.dates, 3)];
  const lessons = await adminLessonsIn(await c.rest(nth(c.ids, 1), c.rule(17, "10:00", 2), starts));
  // The second and the last two are gone.
  expect(lessons.map(({ id, state, outstanding }) => [id, state, outstanding])).toEqual([
    [c.ids[1], "cancelled", false],
    [c.ids[2], "booked", false],
    [c.ids[3], "booked", false],
    [paid, "cancelled", false],
    [owed, "cancelled", false],
  ]);
  expect(c.inGoogle()).toEqual([c.dates[0], ...starts]);
  expect(await c.held()).toHaveLength(3);
  expect(await c.balances()).toEqual({ p: 1 });
  expect(await attention(c)).toEqual([{ kind: "paid-cancellation", lesson_id: paid }]);
  expect(await openJobs(c)).toEqual([]);
});

test("a lesson that a dropped date gives back pays for another in the same change", async () => {
  const c = await weekly(3, async (o) => {
    await o.pack("p", 0, 30, 2);
    await o.run("UPDATE students SET enforce_credits=0");
    await o.pack("short", 0, 4, 1);
  });
  // short pays the first, p the others. The third becomes outstanding when p loses one.
  expect(await c.balances()).toEqual({ p: 0, short: 0 });
  await c.run("DELETE FROM rate_limits");
  const plan = await c.plannedRest(nth(c.ids, 0), c.rule(4, "10:00", 2));
  expect(plan.lessons.map(({ becomes }) => becomes === null)).toEqual([false, false, true]);
  // Day 4 is still covered by short, day 11 by p.
  expect(plan.dates.map(({ outstanding }) => outstanding)).toEqual([false, false]);
  const far = await c.plannedRest(nth(c.ids, 0), c.rule(5, "10:00", 2));
  // Nothing covers day 5 but p, whose dropped lesson is free again.
  expect(far.dates.map(({ status, outstanding }) => [status, outstanding])).toEqual([
    ["free", false],
    ["free", false],
  ]);
  expect((await c.rest(nth(c.ids, 0), c.rule(5, "10:00", 2), c.weeks(5, "10:00", 2))).status).toBe(
    200,
  );
  expect(await c.balances()).toEqual({ p: 0, short: 1 });
});

test("more dates than lessons are booked in an event of their own", async () => {
  const c = await weekly(3);
  const { rule, starts } = later(c, 4);
  const lessons = await adminLessonsIn(await c.rest(nth(c.ids, 1), rule, starts));
  expect(lessons.map(({ startsAt, state }) => [startsAt, state])).toEqual(
    starts.map((start) => [start, "booked"]),
  );
  expect(c.inGoogle()).toEqual([c.dates[0], ...starts]);
  expect(await c.balances()).toEqual({ p: 5 });
  expect(await c.rows("SELECT DISTINCT series_id FROM lessons")).toHaveLength(1);
  expect(await c.rows("SELECT DISTINCT event_id FROM lessons")).toHaveLength(3);
  // The next change takes both events together again.
  const next = c.weeks(10, "16:00", 4);
  expect((await c.rest(nth(c.ids, 1), c.rule(10, "16:00", 4), next)).status).toBe(200);
  expect(c.inGoogle()).toEqual([c.dates[0], ...next]);
  expect(await c.rows("SELECT DISTINCT event_id FROM lessons")).toHaveLength(2);
});

test("a repeated change returns the same lessons and changes nothing more", async () => {
  const c = await weekly(3);
  const { rule, starts } = later(c, 3);
  const change = () => c.rest(nth(c.ids, 1), rule, starts, { key: "same-key" });
  const first = await adminLessonsIn(await change());
  expect(first).toHaveLength(3);
  const before = await c.snapshot();
  expect(await adminLessonsIn(await change())).toEqual(first);
  expect(await c.snapshot()).toEqual(before);
});

test("until Google has both writes, lessons keep their old times and hold the new ones", async () => {
  const c = await weekly();
  const { starts } = later(c);
  // Reading the events, the new event, and then the old one.
  for (const mishap of ["none", "none", "none", DOWN] as const) c.google.failNext(mishap);
  const lessons = await adminLessonsIn(await changeAll(c));
  expect(lessons.map(({ startsAt, changing }) => [startsAt, changing])).toEqual(
    c.dates.slice(1).map((start) => [start, "move"]),
  );
  expect(await c.held()).toHaveLength(7);
  expect((await c.lessonOf(nth(c.ids, 0))).changing).toBeNull();
  await c.minutes(1);
  expect((await c.lessonOf(nth(c.ids, 1))).changing).toBeNull();
  expect((await c.held()).map((slot) => slot[1])).toEqual([c.dates[0], ...starts]);
});

// The first package ends between the third and the fourth lesson of the new times.
const twoPackages = async (c: Planner) => {
  await c.pack("p", 0, 25, 4);
  await c.pack("q", 0, 60, 4);
};
const toQ = (c: Series) => ({ rule: c.rule(18, "10:00", 2), starts: c.weeks(18, "10:00", 2) });
// The third and fourth lesson move by a day, or by a week and a day.
const byWeek = (c: Series) => ({ rule: c.rule(25, "10:00", 2), starts: c.weeks(25, "10:00", 2) });

test("a lesson changes its package only if the old one doesn't cover the new day", async () => {
  const c = await weekly(4, twoPackages);
  expect(await c.balances()).toEqual({ p: 0, q: 4 });
  const { rule, starts } = toQ(c);
  expect((await c.rest(nth(c.ids, 2), rule, starts)).status).toBe(200);
  expect(await c.balances()).toEqual({ p: 0, q: 4 });
  const next = byWeek(c);
  expect((await c.rest(nth(c.ids, 2), next.rule, next.starts)).status).toBe(200);
  expect(await c.balances()).toEqual({ p: 1, q: 3 });
  expect(await c.rows("SELECT package_id AS p FROM lessons ORDER BY starts_at")).toEqual(
    ["p", "p", "p", "q"].map((p) => ({ p })),
  );
});

test.each(["done", "refused"])(
  "two lessons change to two packages, and Google has it %s",
  async (end) => {
    const c = await weekly(4, async (o) => {
      await twoPackages(o);
      await o.pack("r", 0, 34, 1);
    });
    c.google.failNext("none");
    if (end === "refused") c.google.failNext(NO);
    const rule = c.rule(32, "10:00", 2);
    expect((await c.rest(nth(c.ids, 2), rule, c.weeks(32, "10:00", 2))).status).toBe(200);
    const isDone = end === "done";
    expect(await c.balances()).toEqual(isDone ? { p: 2, q: 3, r: 0 } : { p: 0, q: 4, r: 1 });
    expect(await c.rows("SELECT package_id AS p FROM lessons ORDER BY starts_at")).toEqual(
      (isDone ? ["p", "p", "r", "q"] : ["p", "p", "p", "p"]).map((p) => ({ p })),
    );
  },
);

test("a refused change to other packages leaves lessons, times and balances as they were", async () => {
  const c = await weekly(4, twoPackages);
  const before = await c.rows("SELECT * FROM lessons ORDER BY id");
  const held = await c.held();
  const { rule, starts } = byWeek(c);
  c.google.failNext("none");
  c.google.failNext(NO);
  const lessons = await adminLessonsIn(await c.rest(nth(c.ids, 2), rule, starts));
  expect(lessons.map(({ startsAt, changing }) => [startsAt, changing])).toEqual([
    [c.dates[2], null],
    [c.dates[3], null],
  ]);
  expect(await c.rows("SELECT * FROM lessons ORDER BY id")).toEqual(before);
  expect(await c.held()).toEqual(held);
  expect(await c.balances()).toEqual({ p: 0, q: 4 });
  expect(c.inGoogle()).toEqual(c.dates);
  expect(await attention(c)).toEqual([{ kind: "failed-move", lesson_id: c.ids[2] }]);
});

test.each(["done", "undone"] as const)(
  "after an unclear change, Ines's answer %s settles times and packages",
  async (choice) => {
    const c = await weekly(4, twoPackages);
    const { rule, starts } = byWeek(c);
    c.google.failNext("none");
    c.google.failNext("lost-after");
    await c.rest(nth(c.ids, 2), rule, starts);
    await lose(c);
    // While nobody knows, the fourth lesson is reserved in both packages.
    expect(await c.balances()).toEqual({ p: 0, q: 3 });
    const { items } = (await c.today()).attention;
    expect(items[0]?.doubts[0]).toMatchObject({ kind: "rest", answers: ["done", "undone"] });
    expect(await answer(c, choice)).toBe(200);
    expect(await c.balances()).toEqual(choice === "done" ? { p: 1, q: 3 } : { p: 0, q: 4 });
    expect((await c.held()).slice(2).map((slot) => slot[1])).toEqual(
      choice === "done" ? starts : c.dates.slice(2),
    );
    expect((await c.lessonOf(nth(c.ids, 3))).packageId).toBe(choice === "done" ? "q" : "p");
  },
);

test("without a time for every lesson, Ines can't answer that the change is done", async () => {
  const c = await weekly();
  c.google.failNext("none");
  c.google.failNext("lost-after");
  await changeAll(c);
  await c.run("DELETE FROM slots WHERE lesson_id=? AND change_id IS NOT NULL", nth(c.ids, 2));
  await lose(c);
  const { items } = (await c.today()).attention;
  expect(items[0]?.doubts[0]?.answers).toEqual(["undone"]);
  expect(await answer(c, "done")).toBe(409);
  expect(await answer(c, "undone")).toBe(200);
});

test("past every package a lesson becomes outstanding, after a warning", async () => {
  const c = await weekly(3, (o) => o.pack("p", 0, 25, 3));
  const rule = c.rule(24, "10:00", 2);
  const starts = c.weeks(24, "10:00", 2);
  const plan = await c.plannedRest(nth(c.ids, 1), rule);
  expect(
    plan.dates.map(({ status, warnings, outstanding }) => [status, warnings, outstanding]),
  ).toEqual([
    ["free", [], false],
    ["no-lesson", ["no-lesson"], true],
  ]);
  expect(await verdict(await c.rest(nth(c.ids, 1), rule, starts))).toEqual([409, ["no-lesson"]]);
  const lessons = await adminLessonsIn(
    await c.rest(nth(c.ids, 1), rule, starts, { accepted: ["no-lesson"] }),
  );
  expect(lessons.map(({ outstanding }) => outstanding)).toEqual([false, true]);
  expect(await c.balances()).toEqual({ p: 1 });
  // Back within the package, it takes a lesson again. Staying outstanding would need no warning.
  await c.rest(nth(c.ids, 1), c.rule(10, "10:00", 2), c.weeks(10, "10:00", 2));
  expect(await c.balances()).toEqual({ p: 0 });
  expect(await c.rows("SELECT id FROM lessons WHERE package_id IS NULL")).toEqual([]);
});

test("a settled lesson never takes one from a package, even if settled right before", async () => {
  const c = await weekly(3, async (o) => {
    await o.run("UPDATE students SET enforce_credits=0");
  });
  await c.settle(nth(c.ids, 1), WAIVER);
  await c.pack("p", 0, 60, 5);
  const { rule, starts } = later(c);
  c.beforeCommit(() => c.settle(nth(c.ids, 2), WAIVER));
  expect((await c.rest(nth(c.ids, 1), rule, starts)).status).toBe(409);
  expect((await c.rest(nth(c.ids, 1), rule, starts)).status).toBe(200);
  expect(await c.balances()).toEqual({ p: 5 });
});

test("a lesson that gets a package right before the commit takes no other one", async () => {
  const c = await weekly(3, async (o) => {
    await o.run("UPDATE students SET enforce_credits=0");
  });
  await c.pack("soon", 0, 30, 1);
  await c.pack("q", 0, 60, 5);
  const { rule, starts } = later(c);
  c.beforeCommit(() => c.settle(nth(c.ids, 2), { kind: "package", packageId: "q" }));
  expect((await c.rest(nth(c.ids, 1), rule, starts)).status).toBe(409);
  expect(await c.balances()).toEqual({ soon: 1, q: 4 });
});

test("a package that ends or empties right before the commit changes nothing", async () => {
  const c = await weekly(4, twoPackages);
  const { rule, starts } = byWeek(c);
  const before = await c.snapshot();
  c.beforeCommit(() => c.run("UPDATE packages SET expires_at=? WHERE id='q'", c.at(30, "00:00")));
  expect((await c.rest(nth(c.ids, 2), rule, starts)).status).toBe(409);
  await c.run("UPDATE packages SET expires_at=? WHERE id='q'", c.at(61, "00:00"));
  expect(await c.snapshot()).toEqual(before);
});

test("a move past the student's window is a warning, like for a single lesson", async () => {
  const c = await weekly();
  await c.until(nth(c.dates, 1) - 3 * HOUR);
  expect(await verdict(await changeAll(c))).toEqual([409, ["notice", "late"]]);
  expect((await changeAll(c, { accepted: ["notice", "late"] })).status).toBe(200);
  expect((await c.rows("SELECT reason FROM audit ORDER BY rowid DESC LIMIT 1"))[0]).toEqual({
    reason: "New job despite: notice, late",
  });
});

test("marked and past lessons are never touched", async () => {
  const c = await weekly();
  await c.until(nth(c.dates, 1) + HOUR);
  await c.mark(nth(c.ids, 0), "attended");
  const past = () => c.rows("SELECT * FROM lessons ORDER BY starts_at LIMIT 2");
  const before = await past();
  const starts = c.weeks(17, "14:00", 2);
  // A lesson that is over can't begin the change.
  expect((await c.rest(nth(c.ids, 1), c.rule(17, "14:00", 2), starts)).status).toBe(409);
  expect((await c.rest(nth(c.ids, 2), c.rule(17, "14:00", 2), starts)).status).toBe(200);
  expect(await past()).toEqual(before);
  expect(c.inGoogle()).toEqual([c.dates[0], c.dates[1], ...starts]);
});

test("while a lesson that belongs to the change is being taught, the change waits", async () => {
  const c = await weekly();
  // The last one was moved ahead, so ending the old event would remove it.
  await c.moveFor(nth(c.ids, 3), nth(c.dates, 0) + 2 * HOUR);
  const rule = c.rule(10, "14:00", 2);
  const starts = c.weeks(10, "14:00", 2);
  await c.until(nth(c.dates, 0) + 2 * HOUR + 10 * MINUTE);
  expect((await c.planRest(nth(c.ids, 1), rule)).status).toBe(409);
  expect((await c.rest(nth(c.ids, 1), rule, starts)).status).toBe(409);
  await c.until(nth(c.dates, 0) + 4 * HOUR);
  expect((await c.rest(nth(c.ids, 1), rule, starts)).status).toBe(200);
});

test("nothing else of the series may be open, and nothing changes meanwhile", async () => {
  const c = await weekly();
  const [first, second, third] = [nth(c.ids, 0), nth(c.ids, 1), nth(c.ids, 2)];
  // An open cancellation of an earlier lesson.
  c.google.failNext(DOWN);
  await c.cancelFor(first);
  expect((await changeAll(c)).status).toBe(409);
  expect((await c.planRest(second, later(c).rule)).status).toBe(409);
  await c.minutes(1);
  // An open move.
  c.google.failNext("none");
  c.google.failNext(DOWN);
  await c.moveFor(third, nth(c.dates, 2) + HOUR);
  expect((await changeAll(c)).status).toBe(409);
  await c.minutes(1);
  // An open change to the rest refuses single changes, and another one.
  c.google.failNext("none");
  c.google.failNext(DOWN);
  expect((await changeAll(c)).status).toBe(200);
  expect(await openJobs(c)).toEqual([{ kind: "rest" }]);
  expect((await c.moveFor(second, nth(c.dates, 1) + HOUR)).status).toBe(409);
  expect((await c.cancelFor(third)).status).toBe(409);
  expect((await c.cancel(third)).status).toBe(409);
  expect((await changeAll(c)).status).toBe(409);
  await c.minutes(1);
  expect(await openJobs(c)).toEqual([]);
  expect((await c.cancelFor(third)).status).toBe(200);
});

test("a lesson that begins while Google is asked stays where it is", async () => {
  const c = await weekly();
  await c.until(nth(c.dates, 1) - MINUTE);
  const before = await c.snapshot();
  c.google.arrived = () => {
    c.google.arrived = () => {};
    c.f.advance(2 * MINUTE);
  };
  expect((await changeAll(c, { accepted: ["notice", "late"] })).status).toBe(409);
  expect(await c.snapshot()).toEqual(before);
});

test("an open change to the rest also locks the lessons before it", async () => {
  const c = await weekly();
  const first = nth(c.ids, 0);
  c.google.failNext("none");
  c.google.failNext(DOWN);
  // The change comes right before the commit of a single one, and stays open.
  c.beforeCommit(() => changeAll(c));
  expect((await c.cancelFor(first)).status).toBe(409);
  expect((await c.lessonOf(first)).changing).toBeNull();
  expect((await c.moveFor(first, nth(c.dates, 0) + HOUR)).status).toBe(409);
  await c.minutes(1);
  expect((await c.cancelFor(first)).status).toBe(200);
});

test("while added dates aren't confirmed, the series can't change again", async () => {
  const c = await weekly(2);
  const { rule, starts } = later(c, 3);
  // Events, new event, old event read and ended, access for the second job, and its event.
  for (let count = 0; count < 4; count += 1) c.google.failNext("none");
  c.google.failNext(DOWN);
  await c.rest(nth(c.ids, 1), rule, starts);
  expect(await openJobs(c)).toEqual([{ kind: "create" }]);
  const next = c.weeks(10, "16:00", 3);
  expect((await c.rest(nth(c.ids, 1), c.rule(10, "16:00", 3), next)).status).toBe(409);
  await c.minutes(1);
  expect((await c.rest(nth(c.ids, 1), c.rule(10, "16:00", 3), next)).status).toBe(200);
  expect(c.inGoogle()).toEqual([c.dates[0], ...next]);
});

test.each([
  [
    "a move is queued",
    (c: Series) => {
      c.google.failNext("none");
      c.google.failNext(DOWN);
      return c.moveFor(nth(c.ids, 0), nth(c.dates, 0) + HOUR);
    },
  ],
  ["a lesson has moved", (c: Series) => c.moveFor(nth(c.ids, 2), nth(c.dates, 2) + HOUR)],
  ["a lesson has moved in", (c: Series) => c.moveFor(nth(c.ids, 0), nth(c.dates, 2) + DAY)],
  ["a lesson is cancelled", (c: Series) => c.cancelFor(nth(c.ids, 3))],
  // Next to the new time of the second lesson, which the database allows within a series.
  [
    "an earlier lesson has come close",
    (c: Series) => c.moveFor(nth(c.ids, 0), nth(c.dates, 1) - DAY + 5 * HOUR),
  ],
] as const)("if %s right before the commit, nothing changes", async (_, meanwhile) => {
  const c = await weekly();
  const start = nth(c.dates, 1) - DAY + 4 * HOUR;
  const starts = [start, nth(c.dates, 2) + 4 * HOUR];
  const rule = c.rule(9, "14:00", 3, {
    weekdays: [c.weekday(9), c.weekday(10)],
    end: { lastDay: c.day(17) },
  });
  let after: unknown;
  c.beforeCommit(async () => {
    expect((await meanwhile(c)).status).toBe(200);
    after = await c.snapshot();
  });
  expect((await c.rest(nth(c.ids, 1), rule, starts)).status).toBe(409);
  expect(await c.snapshot()).toEqual(after);
});

test("new times keep 15 minutes from dates that stay and from each other", async () => {
  const c = await weekly();
  await c.moveFor(nth(c.ids, 0), nth(c.dates, 1) - 2 * HOUR);
  const rule = c.rule(10, "09:00", 3);
  const starts = c.weeks(10, "09:00", 3);
  // The first lesson, now at 08:00, was moved from before the change, so it belongs to it only
  // if it lies behind the first date to replace.
  const plan = await c.plannedRest(nth(c.ids, 1), rule);
  expect(plan.lessons.map(({ id }) => id)).toEqual(c.ids.slice(1));
  expect(plan.dates.map(({ status, warnings }) => [status, warnings])).toEqual([
    ["lesson", []],
    ["free", []],
    ["free", []],
  ]);
  expect(await verdict(await c.rest(nth(c.ids, 1), rule, starts))).toEqual([409]);
  const apart = starts.map((start) => start + 5 * MINUTE);
  expect((await c.rest(nth(c.ids, 1), c.rule(10, "09:05", 3), apart)).status).toBe(200);
});

test("a change that changes nothing, or isn't about a series, is refused", async () => {
  const c = await weekly();
  const same = [c.rule(10, "10:00", 3), c.dates.slice(1)] as const;
  expect((await c.rest(nth(c.ids, 1), ...same)).status).toBe(400);
  const single = await c.booked(c.at(4, "10:00"));
  expect((await c.rest(single.id, ...same)).status).toBe(400);
  expect((await c.rest("nobody", ...same)).status).toBe(404);
  const { rule, starts } = later(c);
  const body = { timezone: "UTC", weekly: rule, starts, acceptedWarnings: [], reason: "x" };
  const path = "/lessons/" + nth(c.ids, 1) + "/rest";
  for (const change of [
    { weekly: null },
    { reason: "" },
    { starts: [] },
    { starts: [starts[0], nth(starts, 0) + DAY] },
  ])
    // oxlint-disable-next-line no-await-in-loop -- one after another
    expect((await c.post(path, { ...body, ...change })).status).toBe(400);
  expect((await c.mei("/admin" + path, "POST", body)).status).toBe(403);
  expect((await c.mei("/admin" + path + "/plan", "POST", body)).status).toBe(403);
  expect(c.inGoogle()).toEqual([...c.dates, single.startsAt].toSorted((a, b) => a - b));
});

test("lessons of a suspended student can move and go, but none are added", async () => {
  const c = await weekly(3);
  await c.run("UPDATE students SET status='suspended'");
  const more = later(c, 3);
  expect((await c.rest(nth(c.ids, 1), more.rule, more.starts)).status).toBe(409);
  expect((await changeAll(c)).status).toBe(200);
});

test("the lessons take on the timezone of the new rule", async () => {
  const c = await weekly(3);
  const { starts } = later(c);
  const rule = { ...later(c).rule, time: "23:00" };
  // 14:00 UTC is 23:00 in Tokyo.
  expect((await c.rest(nth(c.ids, 1), rule, starts, { timezone: "Asia/Tokyo" })).status).toBe(200);
  expect((await c.lessonOf(nth(c.ids, 0))).timezone).toBe("UTC");
  expect((await c.lessonOf(nth(c.ids, 1))).timezone).toBe("Asia/Tokyo");
  expect(c.inGoogle()).toEqual([c.dates[0], ...starts]);
});

test("a change of 24 dates, many moved before, goes on in the next run", async () => {
  const c = await weekly(24, async (o) => {
    await o.rules({ weeksAhead: 30 });
    await o.pack("p", 0, 200, 24);
  });
  // Every third was moved by itself, and the change gives 20 lessons a time of their own.
  for (let index = 0; index < 24; index += 3)
    // oxlint-disable-next-line no-await-in-loop -- one after another
    expect((await c.moveFor(nth(c.ids, index), nth(c.dates, index) + DAY)).status).toBe(200);
  const starts = c.dates.map((start, index) => start + (index < 4 ? 4 : 6 + (index % 2)) * HOUR);
  const rule = c.rule(3, "14:00", 24);
  c.google.requests.length = 0;
  const first = await adminLessonsIn(await c.rest(nth(c.ids, 0), rule, starts));
  expect(c.google.requests.length).toBeLessThanOrEqual(45);
  expect(first).toHaveLength(24);
  // And once more, now with 20 old events that have to go one by one.
  const again = starts.map((start) => start - HOUR);
  c.google.requests.length = 0;
  let second: readonly AdminLesson[] = [];
  const queries = await queriesOf(c, async () => {
    second = await adminLessonsIn(await c.rest(nth(c.ids, 0), c.rule(3, "13:00", 24), again));
  });
  expect(queries).toBeLessThanOrEqual(50);
  expect(c.google.requests.length).toBeLessThanOrEqual(45);
  expect(second.every(({ changing }) => changing === "move")).toBe(true);
  c.google.requests.length = 0;
  await c.minutes(0);
  expect(c.google.requests.length).toBeLessThanOrEqual(40);
  await c.minutes(0);
  expect(await openJobs(c)).toEqual([]);
  expect(c.inGoogle()).toEqual(again);
  expect((await c.held()).map((slot) => slot[1])).toEqual(again);
  expect(await c.balances()).toEqual({ p: 0 });
}, 30_000);

test("dropping many lessons continues with the schedule", async () => {
  const c = await weekly(24, async (o) => {
    await o.rules({ weeksAhead: 30 });
    await o.pack("p", 0, 200, 24);
  });
  const queries = await queriesOf(c, () =>
    c.rest(nth(c.ids, 0), c.rule(3, "14:00", 1), c.weeks(3, "14:00", 1)),
  );
  expect(queries).toBeLessThanOrEqual(50);
  expect(c.google.requests.length).toBeLessThanOrEqual(45);
  // The balance is right at once, whatever Google still has to do.
  expect(await c.balances()).toEqual({ p: 23 });
  expect(c.inGoogle()).toEqual(c.weeks(3, "14:00", 1));
  for (let count = 0; count < 6; count += 1) {
    // oxlint-disable-next-line no-await-in-loop -- one run after another
    expect(await queriesOf(c, () => c.minutes(1))).toBeLessThanOrEqual(50);
  }
  expect(await openJobs(c)).toEqual([]);
  expect(await c.held()).toHaveLength(1);
}, 30_000);

test("if new times fail, cancelled and added dates still count by themselves", async () => {
  const c = await weekly(4);
  c.google.failNext("none");
  c.google.failNext(NO);
  const starts = c.weeks(10, "14:00", 1);
  await c.rest(nth(c.ids, 1), c.rule(10, "14:00", 1), starts);
  expect(await attention(c)).toEqual([{ kind: "failed-move", lesson_id: c.ids[1] }]);
  expect(c.inGoogle()).toEqual(c.dates.slice(0, 2));
  expect(await c.balances()).toEqual({ p: 8 });
  expect((await c.held()).map((slot) => slot[1])).toEqual(c.dates.slice(0, 2));
});

test("the event of a moved date stays gone after the change", async () => {
  const c = await weekly(3);
  await c.moveFor(nth(c.ids, 1), nth(c.dates, 1) + DAY);
  expect((await changeAll(c)).status).toBe(200);
  expect(c.google.read(instanceId(c.old, nth(c.dates, 1)))).toMatchObject({ status: "cancelled" });
  expect(c.google.read(instanceId(c.old, nth(c.dates, 0) + WEEK * 2))).toBeUndefined();
});
