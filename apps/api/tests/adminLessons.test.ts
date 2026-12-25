import { WARNINGS, type Me } from "@bubblychinese/contracts";
import { expect, test } from "vitest";
import {
  adminLesson,
  adminTimes,
  bookForStudent,
  lessonsBetween,
  today,
} from "../src/adminLessons";
import { markLesson, settleLesson } from "../src/attendance";
import { cancelLesson, moveLesson } from "../src/lessonChanges";
import { resolveAttention } from "../src/resolutions";
import {
  DAY,
  DOWN,
  firstLesson,
  holdCommits,
  HOUR,
  MINUTE,
  NO,
  office,
  PAYMENT,
  readAdminLesson,
  statuses,
  verdict,
  WAIVER,
  ZOOM,
} from "./classroom";

type Office = Awaited<ReturnType<typeof office>>;
const ALL = [...WARNINGS];
const allDay = { weekly: Array.from({ length: 7 }, () => [{ from: "00:00", to: "24:00" }]) };
const statusOf = (c: Office, value: string) =>
  c.run("UPDATE students SET status=? WHERE id='s-mei'", value);
const reasons = (c: Office, action: string) =>
  c.rows(`SELECT actor,reason FROM audit WHERE action='${action}' ORDER BY rowid`);
async function withLesson() {
  const c = await office();
  await c.pack("p", 0, 30);
  return { ...c, lesson: await c.booked(c.at(3, "10:00")) };
}

test("Ines books for a student, who sees the lesson like one of her own", async () => {
  const c = await office();
  await c.pack("p", 0, 30);
  const startsAt = c.at(3, "10:00");
  const lesson = await firstLesson(await c.bookFor(startsAt));
  expect(lesson).toMatchObject({
    kind: "lesson",
    startsAt,
    state: "booked",
    covered: "package",
    outstanding: false,
    zoomUrl: ZOOM,
    studentId: "s-mei",
    contactId: null,
    name: "Test",
    email: "s-mei@example.test",
    suspended: false,
    packageId: "p",
    paymentMethod: null,
    instructions: "",
  });
  expect(await c.balances()).toEqual({ p: 4 });
  expect(await c.lessons()).toMatchObject([{ id: lesson.id, covered: "package" }]);
  expect(c.calls()).toEqual(["POST freeBusy", expect.stringMatching(/^POST .*events$/u)]);
  expect(await reasons(c, "lesson.book")).toEqual([
    { actor: "ines", reason: "Booked by the administrator" },
  ]);
});

test("each rule Ines goes against is a warning until she accepts it", async () => {
  const c = await office();
  await c.pack("p", 0, 200, 50);
  const soon = Math.ceil((c.f.env.now() + HOUR) / (5 * MINUTE)) * 5 * MINUTE;
  c.appointment("dentist", c.at(4, "09:00"), c.at(4, "11:00"));
  const cases: [number, string][] = [
    [c.at(3, "19:15"), "outside-hours"],
    [c.at(4, "10:00"), "appointment"],
    // Students keep 15 minutes from her appointments too.
    [c.at(4, "11:10"), "appointment"],
    [c.at(113, "10:00"), "horizon"],
  ];
  for (const [startsAt, warning] of cases) {
    // One after another, because each uses up the next answer.
    // oxlint-disable-next-line no-await-in-loop
    expect(await verdict(await c.bookFor(startsAt))).toEqual([409, [warning]]);
    // oxlint-disable-next-line no-await-in-loop
    if (startsAt !== c.at(4, "11:10")) await firstLesson(await c.bookFor(startsAt, [warning]));
  }
  await c.rules(allDay);
  expect(await verdict(await c.bookFor(soon))).toEqual([409, ["notice"]]);
  await firstLesson(await c.bookFor(soon, ["notice"]));
  expect((await reasons(c, "lesson.book")).at(-1)).toEqual({
    actor: "ines",
    reason: "Booked by the administrator despite: notice",
  });
});

test("without a lesson left the booking becomes outstanding, whatever the student may do", async () => {
  const c = await office();
  await c.pack("empty", 0, 30, 1);
  await firstLesson(await c.bookFor(c.at(3, "10:00")));
  expect(await verdict(await c.bookFor(c.at(4, "10:00")))).toEqual([409, ["no-lesson"]]);
  expect(await verdict(await c.bookFor(c.at(40, "10:00")))).toEqual([409, ["no-lesson"]]);
  const lesson = await firstLesson(await c.bookFor(c.at(4, "10:00"), ["no-lesson"]));
  expect(lesson).toMatchObject({ outstanding: true, covered: null, packageId: null });
  expect(await c.balances()).toEqual({ empty: 0 });
  // It is as open for students who may book without a lesson.
  await c.run("UPDATE students SET enforce_credits=0");
  expect(await verdict(await c.bookFor(c.at(5, "10:00")))).toEqual([409, ["no-lesson"]]);
});

test("all warnings come at once, and one that Ines hasn't seen isn't covered", async () => {
  const c = await office();
  const startsAt = c.at(120, "22:00");
  const three = ["outside-hours", "horizon", "no-lesson"];
  expect(await verdict(await c.bookFor(startsAt))).toEqual([409, three]);
  c.appointment("concert", startsAt, startsAt + HOUR);
  const four = ["outside-hours", "horizon", "appointment", "no-lesson"];
  expect(await verdict(await c.bookFor(startsAt, three))).toEqual([409, four]);
  expect(await c.rows("SELECT id FROM lessons")).toEqual([]);
  expect((await c.bookFor(startsAt, four)).status).toBe(200);
});

test("no warning covers the gap to another lesson", async () => {
  const c = await withLesson();
  const end = c.lesson.endsAt;
  expect(await verdict(await c.bookFor(end + 10 * MINUTE, ALL))).toEqual([409]);
  expect(await verdict(await c.bookFor(end + 10 * MINUTE))).toEqual([409]);
  const next = await firstLesson(await c.bookFor(end + 15 * MINUTE));
  expect(await verdict(await c.moveFor(next.id, end + 5 * MINUTE, ALL))).toEqual([409]);
  // Also if it appears while Google is asked.
  let other: Promise<unknown> | undefined;
  c.google.arrived = () => {
    other ??= c.put("late", c.at(6, "10:30"));
  };
  expect(await verdict(await c.bookFor(c.at(6, "10:00"), ALL))).toEqual([409]);
  await other;
});

test("a time that is over, off the grid, or not on a day of the weekly rule can't be booked", async () => {
  const c = await office();
  await c.pack("p", 0, 30);
  expect(await verdict(await c.bookFor(c.at(-1, "10:00"), ALL))).toEqual([400]);
  expect(await verdict(await c.bookFor(c.at(3, "10:00") + MINUTE, ALL))).toEqual([400]);
  const weekly = { weekdays: [2], time: "10:00", firstDay: c.day(3), end: { count: 1 } };
  const body = { timezone: "Europe/Berlin", starts: [c.at(3, "10:00")], acceptedWarnings: [] };
  const book = (change: object) => c.post("/students/s-mei/lessons", { ...body, ...change });
  expect((await book({ weekly })).status).toBe(400);
  expect((await book({ weekly: null, timezone: "Mars/Base" })).status).toBe(400);
  expect((await book({ weekly: null, acceptedWarnings: ["anything"] })).status).toBe(400);
  expect((await book({ weekly: null })).status).toBe(200);
});

test("suspended students get no lesson, those without an account yet do", async () => {
  const c = await office();
  await c.pack("p", 0, 30);
  await statusOf(c, "suspended");
  expect(await verdict(await c.bookFor(c.at(3, "10:00"), ALL))).toEqual([409]);
  await statusOf(c, "active");
  c.beforeCommit(() => statusOf(c, "suspended"));
  expect(await verdict(await c.bookFor(c.at(3, "10:00"), ALL))).toEqual([409]);
  expect(await c.balances()).toEqual({ p: 5 });
  expect((await c.bookFor(c.at(3, "10:00"), [], "s-nobody")).status).toBe(404);
  const lesson = await firstLesson(await c.bookFor(c.at(3, "10:00"), ["no-lesson"], "s-tom"));
  expect(lesson).toMatchObject({ studentId: "s-tom", outstanding: true });
});

test("without an answer from her calendar Ines books nothing", async () => {
  const c = await office();
  await c.pack("p", 0, 30);
  c.google.failNext(DOWN);
  expect((await c.bookFor(c.at(3, "10:00"), ALL)).status).toBe(503);
  await c.rules({ zoomUrl: "" });
  expect((await c.bookFor(c.at(3, "10:00"), ALL)).status).toBe(503);
  await c.rules();
  c.google.revoke();
  expect((await c.bookFor(c.at(3, "10:00"), ALL)).status).toBe(503);
  expect(await c.rows("SELECT id FROM lessons")).toEqual([]);
});

test("a repeated booking or change of Ines happens once", async () => {
  const c = await office();
  await c.pack("p", 0, 30);
  const book = () => c.bookFor(c.at(3, "10:00"), [], "s-mei", "same-key-1");
  const [one, two] = await Promise.all([book(), book()]);
  const { id } = await firstLesson(one);
  expect((await firstLesson(two)).id).toBe(id);
  const move = () => c.moveFor(id, c.at(4, "10:00"), [], null, "same-key-1");
  expect(statuses([await move(), await move()])).toEqual([200, 200]);
  const cancel = () => c.cancelFor(id, false, "same-key-1");
  expect(statuses([await cancel(), await cancel()])).toEqual([200, 200]);
  expect((await c.cancelFor(id, true, "same-key-1")).status).toBe(409);
  expect(await c.balances()).toEqual({ p: 5 });
});

test("Ines isn't limited to a few bookings in ten minutes", async () => {
  const c = await office();
  await c.pack("p", 0, 30, 20);
  for (let day = 3; day < 15; day += 1)
    // One after another, as she would.
    // oxlint-disable-next-line no-await-in-loop
    expect((await c.bookFor(c.at(day, "10:00"))).status).toBe(200);
});

test("Ines moves a lesson with the same warnings as a booking", async () => {
  const c = await withLesson();
  const { id } = c.lesson;
  const moved = readAdminLesson(await (await c.moveFor(id, c.at(4, "10:00"))).json());
  expect(moved).toMatchObject({ startsAt: c.at(4, "10:00"), covered: "package", name: "Test" });
  c.appointment("dentist", c.at(5, "20:00"), c.at(5, "21:00"));
  const both = ["outside-hours", "appointment"];
  expect(await verdict(await c.moveFor(id, c.at(5, "20:00")))).toEqual([409, both]);
  expect((await c.moveFor(id, c.at(5, "20:00"), both)).status).toBe(200);
  expect(await verdict(await c.moveFor(id, c.at(5, "20:00"), ALL))).toEqual([400]);
  expect((await c.moveFor("nothing", c.at(5, "10:00"))).status).toBe(404);
  expect(await c.balances()).toEqual({ p: 4 });
  expect(await reasons(c, "lesson.move")).toEqual([
    { actor: "ines", reason: "Moved by the administrator" },
    {
      actor: "ines",
      reason: "Moved by the administrator despite: outside-hours, appointment",
    },
  ]);
});

test("a move past every package makes the lesson outstanding, after a warning", async () => {
  const c = await withLesson();
  const { id } = c.lesson;
  expect(await verdict(await c.moveFor(id, c.at(40, "10:00")))).toEqual([409, ["no-lesson"]]);
  const moved = await c.moveFor(id, c.at(40, "10:00"), ["no-lesson"]);
  expect(readAdminLesson(await moved.json())).toMatchObject({ outstanding: true, packageId: null });
  expect(await c.balances()).toEqual({ p: 5 });
  // It owed a lesson before, so there is nothing new to warn about.
  expect((await c.moveFor(id, c.at(41, "10:00"))).status).toBe(200);
  // And back on a day with a package it takes one.
  expect((await c.moveFor(id, c.at(5, "10:00"))).status).toBe(200);
  expect(await c.balances()).toEqual({ p: 4 });
});

test("a late move needs a reason, uses no lesson, and is over once the lesson begins", async () => {
  const c = await withLesson();
  const { id, freeUntil } = c.lesson;
  await c.until(freeUntil + 1);
  const later = c.at(6, "10:00");
  expect(await verdict(await c.moveFor(id, later, [], "Ill"))).toEqual([409, ["late"]]);
  expect(await verdict(await c.moveFor(id, later, ["late"]))).toEqual([400]);
  expect((await c.moveFor(id, later, ["late"], "Ill")).status).toBe(200);
  expect((await reasons(c, "lesson.move")).at(-1)?.reason).toBe("Ill (despite: late)");
  expect(await c.balances()).toEqual({ p: 4 });
  await c.until(later);
  expect(await verdict(await c.moveFor(id, c.at(8, "10:00"), ALL, "Ill"))).toEqual([409]);
  expect(await verdict(await c.cancelFor(id))).toEqual([409]);
});

test("Ines moves and cancels lessons of suspended students and visitors", async () => {
  const c = await withLesson();
  await c.f.seedContact("c-lena");
  await c.put("trial", c.at(5, "10:00"), { kind: "trial", who: "c-lena" });
  c.appointment("eventtrial", c.at(5, "10:00"), c.at(5, "10:50"));
  await statusOf(c, "suspended");
  expect((await c.moveFor(c.lesson.id, c.at(4, "10:00"))).status).toBe(200);
  expect((await c.cancelFor(c.lesson.id)).status).toBe(200);
  expect(await c.balances()).toEqual({ p: 5 });
  // A trial has nothing to do with packages.
  expect((await c.moveFor("trial", c.at(40, "10:00"))).status).toBe(200);
  const cancelled = readAdminLesson(await (await c.cancelFor("trial")).json());
  expect(cancelled).toMatchObject({ state: "cancelled", outstanding: false, contactId: "c-lena" });
});

test("Ines's cancellation gives the lesson back, however late, unless she uses it", async () => {
  const c = await withLesson();
  const used = await c.booked(c.at(5, "10:00"));
  // Long before the end of the window, because she says so.
  const answer = await c.cancelFor(used.id, true);
  expect(readAdminLesson(await answer.json())).toMatchObject({
    state: "cancelled",
    outcome: "late",
  });
  expect(await c.balances()).toEqual({ p: 3 });
  await c.until(c.lesson.freeUntil + 1);
  const given = readAdminLesson(await (await c.cancelFor(c.lesson.id)).json());
  expect(given).toMatchObject({ state: "cancelled", outcome: null });
  expect(await c.balances()).toEqual({ p: 4 });
  expect((await c.entries()).filter(({ kind }) => kind !== "reserve")).toEqual([
    { package_id: "p", kind: "consume", lessons: 0 },
    { package_id: "p", kind: "release", lessons: 1 },
  ]);
  expect(await reasons(c, "lesson.cancel")).toEqual([
    { actor: "ines", reason: "Agreed by phone" },
    { actor: "ines", reason: "Agreed by phone" },
  ]);
  const without = { useLesson: false, reason: " " };
  expect((await c.post("/lessons/" + used.id + "/cancel", without)).status).toBe(400);
});

test("Ines and the student cancel at once, and one of them does", async () => {
  const c = await withLesson();
  const { id, freeUntil } = c.lesson;
  await c.until(freeUntil + 1);
  let waiting = 2;
  let go: (() => void) | undefined;
  const ready = new Promise<void>((resolve) => {
    go = resolve;
  });
  const stop = holdCommits(c.f, async () => {
    waiting -= 1;
    if (waiting === 0) go?.();
    await ready;
  });
  const [ines, mei] = await Promise.all([c.cancelFor(id), c.cancel(id, true)]);
  stop();
  expect(statuses([ines, mei])).toEqual([200, 409]);
  expect(await c.balances()).toEqual({ p: ines.status === 200 ? 5 : 4 });
  expect((await c.entries()).filter(({ kind }) => kind !== "reserve")).toHaveLength(1);
});

test.each(["mei", "ines"])(
  "a paid lesson that %s cancels is on Ines's list at once",
  async (who) => {
    const c = await office();
    const { id } = await firstLesson(await c.bookFor(c.at(3, "10:00"), ["no-lesson"]));
    expect((await c.settle(id, PAYMENT)).status).toBe(200);
    expect(await c.lessons()).toMatchObject([{ covered: "payment", outstanding: false }]);
    // A cancellation that doesn't happen is none.
    c.beforeCommit(() =>
      c.run("UPDATE lessons SET cutoff_hours=cutoff_hours,starts_at=starts_at+1"),
    );
    const cancel = () => (who === "mei" ? c.cancel(id) : c.cancelFor(id));
    expect((await cancel()).status).toBe(409);
    await c.run("UPDATE lessons SET starts_at=starts_at-1");
    expect(await c.concerns()).toEqual([]);
    c.google.failNext(DOWN);
    expect((await cancel()).status).toBe(200);
    // It counts although Google hasn't answered yet.
    const raised = [{ kind: "paid-cancellation", lesson_id: id }];
    expect(await c.concerns()).toEqual(raised);
    await c.minutes(1);
    expect(await c.lessonOf(id)).toMatchObject({ state: "cancelled", covered: "payment" });
    expect(await c.concerns()).toEqual(raised);
    expect(await c.entries()).toEqual([]);
  },
);

test("a paid lesson that was used up is listed too, a waived one never", async () => {
  const c = await office();
  const paid = await firstLesson(await c.bookFor(c.at(3, "10:00"), ["no-lesson"]));
  const waived = await firstLesson(await c.bookFor(c.at(4, "10:00"), ["no-lesson"]));
  await c.settle(paid.id, PAYMENT);
  await c.settle(waived.id, WAIVER);
  await c.cancelFor(paid.id, true);
  await c.cancelFor(waived.id);
  expect(await c.concerns()).toEqual([{ kind: "paid-cancellation", lesson_id: paid.id }]);
  expect(await c.rows("SELECT details FROM attention")).toEqual([
    { details: expect.stringContaining("used up") as unknown },
  ]);
});

test("a payment recorded right before a cancellation is noticed", async () => {
  const c = await office();
  const { id } = await firstLesson(await c.bookFor(c.at(3, "10:00"), ["no-lesson"]));
  c.beforeCommit(async () => {
    expect((await c.settle(id, PAYMENT)).status).toBe(200);
  });
  expect((await c.cancelFor(id)).status).toBe(200);
  expect(await c.concerns()).toEqual([{ kind: "paid-cancellation", lesson_id: id }]);
});

const ids = ({ items }: { items: readonly { id: string }[] }) => items.map(({ id }) => id);

test("today's list has names, groups and what a message needs", async () => {
  const c = await office();
  await c.f.seedContact("c-lena");
  await c.run("INSERT INTO settings (key,value) VALUES ('wise','Wise tag: @ines')");
  await c.until(c.at(1, "12:00"));
  await c.put("yesterday", c.at(0, "23:00"));
  await c.put("early", c.at(1, "00:30"), { outcome: "attended" });
  await c.put("trial", c.at(1, "11:30"), { kind: "trial", who: "c-lena" });
  await c.put("last", c.at(1, "23:30"));
  await c.put("tomorrow", c.at(2, "01:00"), { who: "s-tom" });
  await c.put("gone", c.at(1, "15:00"), { state: "cancelled" });
  await c.put("missed-window", c.at(1, "17:00"), { state: "cancelled", outcome: "late" });
  await c.put("free", c.at(5, "10:00"), { kind: "call", who: "c-lena" });
  await c.put("refused", c.at(6, "10:00"), { kind: "trial", who: "c-lena", state: "failed" });
  await c.put("new", c.at(7, "10:00"), { state: "holding" });
  await c.run("UPDATE students SET status='suspended' WHERE id='s-tom'");
  await c.run(
    "INSERT INTO attention (id,kind,lesson_id,details,seen_at) VALUES ('a','failed-booking','refused','No.',5)",
  );
  await c.run(
    "INSERT INTO attention (id,kind,details,seen_at,resolved_at) VALUES ('b','overlap','',4,5)",
  );
  const shown = await c.today();
  expect(shown.timezone).toBe("UTC");
  expect(ids(shown.lessons)).toEqual(["early", "trial", "last"]);
  expect(ids(shown.toMark)).toEqual(["yesterday", "trial"]);
  expect(ids(shown.unpaidTrials)).toEqual(["trial"]);
  expect(ids(shown.outstanding)).toEqual([
    "yesterday",
    "early",
    "missed-window",
    "last",
    "tomorrow",
  ]);
  expect(ids(shown.suspended)).toEqual(["tomorrow"]);
  expect(shown.unpaidTrials.items[0]).toMatchObject({
    kind: "trial",
    name: "Test",
    email: "c-lena@example.test",
    goals: "Order food",
    paymentMethod: "wise",
    instructions: "Wise tag: @ines",
    outstanding: true,
  });
  expect(shown.attention).toEqual({
    items: [
      {
        id: "a",
        kind: "failed-booking",
        details: "No.",
        seenAt: 5,
        doubts: [],
        lesson: expect.objectContaining({
          id: "refused",
          kind: "trial",
          startsAt: c.at(6, "10:00"),
          name: "Test",
          email: "c-lena@example.test",
          paymentMethod: "wise",
          outstanding: false,
        }) as unknown,
      },
    ],
    more: false,
  });
});

test("today is a day in Ines's timezone", async () => {
  const c = await office();
  await c.run("UPDATE settings SET value='Asia/Taipei' WHERE key='timezone'");
  await c.until(c.at(1, "17:00"));
  await c.put("before", c.at(1, "14:00"));
  await c.put("first", c.at(1, "16:00"));
  await c.put("last", c.at(2, "15:55"));
  await c.put("next", c.at(2, "17:00"));
  const { lessons } = await c.today();
  expect(lessons.items.map(({ id }) => id)).toEqual(["first", "last"]);
});

test("today says when a list is cut", async () => {
  const c = await office();
  for (let index = 0; index < 31; index += 1)
    // One after another is fine for a test database.
    // oxlint-disable-next-line no-await-in-loop
    await c.put("l" + index, c.at(-40 + index, "10:00"));
  const before = await c.today();
  expect(before.toMark).toMatchObject({ more: true });
  expect(before.toMark.items).toHaveLength(30);
  expect(before.toMark.items[0]?.id).toBe("l0");
  await c.run("UPDATE lessons SET outcome='attended' WHERE id='l0'");
  expect((await c.today()).toMark).toMatchObject({ more: false });
});

test("today names lessons that expire within two weeks", async () => {
  const c = await office();
  await c.f.seedStudent("s-out");
  await c.run("UPDATE students SET status='suspended' WHERE id='s-out'");
  await c.run("UPDATE students SET name='Mei Chen' WHERE id='s-mei'");
  await c.run("UPDATE students SET name='Tom Weber' WHERE id='s-tom'");
  expect((await c.today()).expiring).toEqual({ items: [], more: false });
  await c.pack("ends-today", -30, 0, 1);
  await c.pack("in-14-days", -30, 14, 3, "s-tom");
  await c.pack("in-15-days", -30, 15, 4);
  await c.pack("expired", -30, -1, 5);
  await c.pack("used-up", -30, 7, 1);
  await c.run(
    `INSERT INTO credit_entries (id,package_id,kind,lessons,reason,actor,created_at)
     VALUES ('x','used-up','correct',-1,'','ines',0)`,
  );
  await c.pack("suspended", -30, 5, 6, "s-out");
  expect((await c.today()).expiring).toEqual({
    items: [
      { studentId: "s-mei", name: "Mei Chen", lessons: 1, lastDay: c.day(0) },
      { studentId: "s-tom", name: "Tom Weber", lessons: 3, lastDay: c.day(14) },
    ],
    more: false,
  });
});

test("lessons of one student that expire on the same day are counted together", async () => {
  const c = await office();
  await c.pack("one", -30, 5, 2);
  await c.pack("two", -10, 5, 3);
  await c.pack("other-day", -10, 6, 1);
  expect((await c.today()).expiring.items).toMatchObject([
    { studentId: "s-mei", lessons: 5, lastDay: c.day(5) },
    { studentId: "s-mei", lessons: 1, lastDay: c.day(6) },
  ]);
});

test("the two weeks before lessons expire are counted in Ines's timezone", async () => {
  const c = await office();
  await c.run("UPDATE settings SET value='Asia/Taipei' WHERE key='timezone'");
  await c.pack("p", -30, 15, 2);
  await c.until(c.at(0, "15:59"));
  expect((await c.today()).expiring.items).toEqual([]);
  // Midnight in Taipei.
  await c.until(c.at(0, "16:00"));
  expect((await c.today()).expiring.items).toMatchObject([{ lessons: 2, lastDay: c.day(15) }]);
});

test("lessons between two moments come in order, whatever became of them", async () => {
  const c = await office();
  await c.put("b", c.at(4, "10:00"), { who: "s-tom" });
  await c.put("a", c.at(3, "10:00"), { state: "cancelled" });
  await c.put("later", c.at(9, "10:00"));
  const list = async (from: number, to: number): Promise<unknown> =>
    (await c.get(`/lessons?from=${from}&to=${to}`)).json();
  expect(await list(c.at(3, "10:00"), c.at(4, "10:00"))).toMatchObject({
    items: [{ id: "a" }, { id: "b", studentId: "s-tom" }],
    more: false,
  });
  expect((await c.get(`/lessons?from=5&to=4`)).status).toBe(400);
  expect(await c.lessonOf("later")).toMatchObject({ startsAt: c.at(9, "10:00") });
  expect((await c.get("/lessons/nothing")).status).toBe(404);
});

test("the lessons of one student leave out everyone else's", async () => {
  const c = await office();
  await c.put("mine", c.at(3, "10:00"));
  await c.put("theirs", c.at(4, "10:00"), { who: "s-tom" });
  const list = async (student: string): Promise<unknown> =>
    (await c.get(`/lessons?from=0&to=${c.at(9, "10:00")}&student=${student}`)).json();
  expect(await list("s-tom")).toMatchObject({ items: [{ id: "theirs" }], more: false });
  expect(await list("s-nobody")).toEqual({ items: [], more: false });
});

test("Ines sees the same free times as students, also for a lesson that moves", async () => {
  const c = await office();
  await c.f.seedContact("c-lena");
  await c.put("trial", c.at(3, "10:00"), { kind: "trial", who: "c-lena" });
  c.appointment("eventtrial", c.at(3, "10:00"), c.at(3, "10:50"));
  c.appointment("dentist", c.at(3, "15:00"), c.at(3, "20:00"));
  const range = `&from=${c.at(3, "00:00")}&to=${c.at(3, "23:55")}`;
  const times = (query: string) => c.get("/times?" + query + range);
  expect(await (await times("kind=lesson")).json()).toEqual([
    { from: c.at(3, "08:00"), to: c.at(3, "08:55") },
    { from: c.at(3, "11:05"), to: c.at(3, "13:55") },
  ]);
  expect(await (await times("kind=trial&moving=trial")).json()).toEqual([
    { from: c.at(3, "08:00"), to: c.at(3, "13:55") },
  ]);
  // The kind decides the length, so it has to be the lesson's own.
  expect((await times("kind=call&moving=trial")).status).toBe(400);
  expect((await times("kind=lesson&moving=nothing")).status).toBe(404);
  expect((await c.get(`/times?kind=lesson&from=0&to=${32 * DAY}`)).status).toBe(400);
  c.google.failNext(DOWN);
  expect((await times("kind=lesson")).status).toBe(503);
});

test("only Ines, in her own portal, reaches any of this", async () => {
  const c = await withLesson();
  await c.run("INSERT INTO attention (id,kind,details,seen_at) VALUES ('a','overlap','',0)");
  const { id } = c.lesson;
  const starts = [c.at(5, "10:00")];
  const table: [string, string, object?][] = [
    ["GET", "/admin/today"],
    ["GET", "/admin/lessons?from=0&to=1"],
    ["GET", "/admin/lessons/" + id],
    ["GET", "/admin/times?kind=lesson&from=0&to=1"],
    [
      "POST",
      "/admin/students/s-mei/lessons",
      { timezone: "Europe/Berlin", weekly: null, starts, acceptedWarnings: ALL },
    ],
    [
      "POST",
      "/admin/lessons/" + id + "/move",
      { startsAt: starts[0], acceptedWarnings: ALL, reason: "x" },
    ],
    ["POST", "/admin/lessons/" + id + "/cancel", { reason: "x", useLesson: false }],
    ["POST", "/admin/lessons/" + id + "/mark", { outcome: "attended" }],
    ["POST", "/admin/lessons/" + id + "/settle", WAIVER],
    ["POST", "/admin/attention/a/resolve", { doubt: null }],
  ];
  const visitor =
    (site: "members" | "admin" | "public") => (path: string, method: string, body?: object) =>
      c.f.request(
        "/api/v1" + path,
        {
          method,
          headers: { "content-type": "application/json", "idempotency-key": "some-key-1" },
          ...(body ? { body: JSON.stringify(body) } : {}),
        },
        site,
      );
  const refusals = () =>
    Promise.all(
      table.map(async ([method, path, body]) => (await c.mei(path, method, body)).status),
    );
  expect(await refusals()).toEqual(table.map(() => 403));
  // Even an administrator has to be in the right portal.
  await c.f.seedRole("mei", "admin");
  expect(await refusals()).toEqual(table.map(() => 403));
  const jobs = table.map(async ([method, path, body]) => [
    path,
    (await visitor("members")(path, method, body)).status,
    (await visitor("admin")(path, method, body)).status,
    (await visitor("public")(path, method, body)).status,
  ]);
  expect(await Promise.all(jobs)).toEqual(table.map(([, path]) => [path, 403, 401, 403]));
  expect(await c.lessons()).toEqual([c.lesson]);
  expect(await c.rows("SELECT id FROM attention WHERE resolved_at IS NULL")).toHaveLength(1);
});

// The sites already keep the paths apart. The functions don't rely on that.
test.each<[string, Me["portal"], Me["roles"], string | null]>([
  ["a member", "members", ["member"], "s-mei"],
  ["an administrator in the student portal", "members", ["admin"], null],
  ["someone without a role", "admin", [], null],
])("%s is refused by every function of Ines's side", async (_, portal, roles, studentId) => {
  const c = await withLesson();
  await c.run("INSERT INTO attention (id,kind,details,seen_at) VALUES ('a','overlap','',0)");
  const me: Me = { userId: "mei", portal, roles, studentId };
  const { env } = c.f;
  const { id } = c.lesson;
  const key = "some-key-1";
  const booking = {
    timezone: "Europe/Berlin",
    weekly: null,
    starts: [c.at(5, "10:00")],
    acceptedWarnings: ALL,
  };
  const move = { kind: "admin", me, acceptedWarnings: ALL, reason: "x" } as const;
  const cancel = { kind: "admin", me, useLesson: false, reason: "x" } as const;
  const results = await Promise.allSettled([
    today(env, me),
    lessonsBetween(env, me, { from: 0, to: 1 }),
    adminLesson(env, me, id),
    adminTimes(env, me, { kind: "lesson", from: 0, to: 1 }),
    bookForStudent(env, me, "s-mei", booking, key),
    moveLesson(env, move, id, c.at(5, "10:00"), key),
    cancelLesson(env, cancel, id, key),
    markLesson(env, me, id, "attended", key),
    settleLesson(env, me, id, { kind: "waiver", reason: "x" }, key),
    resolveAttention(env, me, "a", { doubt: null }, key),
  ]);
  expect(results).toEqual(
    results.map(() => ({
      status: "rejected",
      reason: expect.objectContaining({ tag: "Forbidden" }) as unknown,
    })),
  );
  expect(await c.lessons()).toEqual([c.lesson]);
});

test("a move of Ines that Google refuses keeps time and package", async () => {
  const c = await withLesson();
  c.google.failNext("none");
  c.google.failNext("none");
  c.google.failNext(NO);
  const answer = await c.moveFor(c.lesson.id, c.at(40, "10:00"), ["no-lesson"]);
  expect(readAdminLesson(await answer.json())).toMatchObject({
    startsAt: c.lesson.startsAt,
    covered: "package",
  });
  expect(await c.balances()).toEqual({ p: 4 });
  expect(await c.concerns()).toEqual([{ kind: "failed-move", lesson_id: c.lesson.id }]);
  expect(c.lesson.freeUntil).toBe(c.lesson.startsAt - DAY);
});
