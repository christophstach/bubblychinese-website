import type { Me } from "@bubblychinese/contracts";
import { expect, test } from "vitest";
import { instanceId } from "../src/calendar/events";
import { changePackage } from "../src/packages";
import { classroom, DAY, DOWN, MINUTE, NO, readLesson, statuses, holdCommits } from "./classroom";

type Classroom = Awaited<ReturnType<typeof classroom>>;

// Mei with five lessons for the next 30 days, one of them booked in three days.
async function withLesson() {
  const c = await classroom();
  await c.pack("p", 0, 30);
  const lesson = await c.booked(c.at(3, "10:00"));
  return { ...c, lesson };
}
const until = (c: Classroom, moment: number) => {
  c.f.advance(moment - c.f.env.now());
};
const entries = (c: Classroom) =>
  c.rows("SELECT package_id,kind,lessons FROM credit_entries WHERE kind<>'grant' ORDER BY rowid");
const eventId = async (c: Classroom) =>
  String((await c.rows("SELECT event_id FROM lessons"))[0]?.event_id);

test("exactly at the end of the window cancelling is still free", async () => {
  const c = await withLesson();
  until(c, c.lesson.freeUntil);
  const answer = await c.cancel(c.lesson.id);
  expect(answer.status).toBe(200);
  expect(readLesson(await answer.json())).toMatchObject({
    state: "cancelled",
    outcome: null,
    changing: null,
    zoomUrl: null,
  });
  expect(await c.balances()).toEqual({ p: 5 });
  expect(await c.rows("SELECT * FROM slots")).toEqual([]);
  expect(c.google.read(await eventId(c))).toMatchObject({ status: "cancelled" });
});

test("a millisecond later it uses up the lesson, once the member accepts that", async () => {
  const c = await withLesson();
  until(c, c.lesson.freeUntil + 1);
  expect((await c.cancel(c.lesson.id)).status).toBe(409);
  expect(await c.lessons()).toEqual([c.lesson]);
  const answer = await c.cancel(c.lesson.id, true);
  expect(readLesson(await answer.json())).toMatchObject({ state: "cancelled", outcome: "late" });
  expect(await entries(c)).toEqual([
    { package_id: "p", kind: "reserve", lessons: -1 },
    { package_id: "p", kind: "consume", lessons: 0 },
  ]);
  // It is used, so it no longer keeps the package from being shortened.
  const shorter = { lessons: 0, lastDay: c.day(1), reason: "Agreed" };
  // Her own session is over by now.
  const ines: Me = { userId: "ines", portal: "admin", roles: ["admin"], studentId: null };
  await changePackage(c.f.env, ines, "p", shorter, "some-key-1");
  expect(await c.rows("SELECT last_day FROM packages")).toEqual([{ last_day: c.day(1) }]);
});

test("accepting a late cancellation costs nothing while it is free", async () => {
  const c = await withLesson();
  const answer = await c.cancel(c.lesson.id, true);
  expect(readLesson(await answer.json())).toMatchObject({ state: "cancelled", outcome: null });
  expect(await c.balances()).toEqual({ p: 5 });
});

test("a member can't move a lesson late", async () => {
  const c = await withLesson();
  until(c, c.lesson.freeUntil);
  expect((await c.move(c.lesson.id, c.at(5, "10:00"))).status).toBe(200);
  const other = await c.booked(c.at(4, "15:00"));
  until(c, other.freeUntil + 1);
  expect((await c.move(other.id, c.at(6, "15:00"))).status).toBe(409);
});

test("a move takes the new time, in the calendar too, and frees the old one", async () => {
  const c = await withLesson();
  const later = c.at(8, "12:00");
  const answer = await c.move(c.lesson.id, later);
  expect(answer.status).toBe(200);
  expect(readLesson(await answer.json())).toEqual({
    ...c.lesson,
    startsAt: later,
    endsAt: later + 50 * MINUTE,
    freeUntil: later - DAY,
  });
  expect(await c.rows("SELECT starts_at FROM slots")).toEqual([{ starts_at: later }]);
  expect(await c.balances()).toEqual({ p: 4 });
  expect((await c.book(c.lesson.startsAt)).status).toBe(200);
});

test("a moved lesson may overlap its own old time, but no other", async () => {
  const c = await withLesson();
  const { id, startsAt } = c.lesson;
  expect((await c.move(id, startsAt + 10 * MINUTE)).status).toBe(200);
  await c.booked(c.at(3, "12:00"));
  c.appointment("dentist", c.at(3, "08:00"), c.at(3, "09:00"));
  expect((await c.move(id, c.at(3, "11:00"))).status).toBe(409);
  expect((await c.move(id, c.at(3, "09:10"))).status).toBe(409);
  // The same time, outside the hours, and inside the notice.
  expect((await c.move(id, startsAt + 10 * MINUTE)).status).toBe(400);
  expect((await c.move(id, c.at(4, "20:00"))).status).toBe(400);
  expect((await c.move(id, c.at(0, "10:00"))).status).toBe(400);
  expect((await c.move(id, c.at(3, "09:15"))).status).toBe(200);
});

test("a move past the package's last day takes the lesson from another one", async () => {
  const c = await classroom();
  await c.pack("short", 0, 5);
  const { id } = await c.booked(c.at(3, "10:00"));
  expect((await c.move(id, c.at(6, "10:00"))).status).toBe(400);
  await c.pack("empty", 0, 10, 1);
  await c.booked(c.at(7, "10:00"));
  expect((await c.move(id, c.at(6, "10:00"))).status).toBe(409);
  expect(await c.balances()).toEqual({ short: 4, empty: 0 });
  await c.pack("next", 6, 20);
  c.google.failNext("none");
  c.google.failNext("none");
  c.google.failNext(DOWN);
  const answer = await c.move(id, c.at(6, "10:00"));
  // Until Google has the new time, the lesson is held in both.
  expect(readLesson(await answer.json())).toMatchObject({
    startsAt: c.at(3, "10:00"),
    changing: "move",
  });
  expect(await c.balances()).toEqual({ short: 4, empty: 0, next: 4 });
  await c.minutes(1);
  expect(await c.balances()).toEqual({ short: 5, empty: 0, next: 4 });
  expect(await c.lessons()).toMatchObject([
    { id, startsAt: c.at(6, "10:00"), changing: null },
    { startsAt: c.at(7, "10:00") },
  ]);
  // From now on it belongs to the new package.
  expect((await c.cancel(id)).status).toBe(200);
  expect(await c.balances()).toEqual({ short: 5, empty: 0, next: 5 });
});

test("a move that Google refuses changes nothing in either package", async () => {
  const c = await classroom();
  await c.pack("short", 0, 5);
  await c.pack("next", 6, 20);
  const lesson = await c.booked(c.at(3, "10:00"));
  c.google.failNext("none");
  c.google.failNext("none");
  c.google.failNext(NO);
  const answer = await c.move(lesson.id, c.at(6, "10:00"));
  expect(answer.status).toBe(200);
  expect(readLesson(await answer.json())).toEqual(lesson);
  expect(await c.balances()).toEqual({ short: 4, next: 5 });
  expect((await c.cancel(lesson.id)).status).toBe(200);
  expect(await c.balances()).toEqual({ short: 5, next: 5 });
});

test("a new cancellation window leaves booked lessons as they were", async () => {
  const c = await withLesson();
  await c.rules({ cutoffHours: 48 });
  expect(await c.lessons()).toEqual([c.lesson]);
  const moved = readLesson(await (await c.move(c.lesson.id, c.at(4, "10:00"))).json());
  expect(moved.freeUntil).toBe(c.at(3, "10:00"));
  expect((await c.booked(c.at(5, "10:00"))).freeUntil).toBe(c.at(3, "10:00"));
});

test("a lesson with an open change can't be changed again", async () => {
  const c = await withLesson();
  const { id } = c.lesson;
  c.google.failNext(DOWN);
  const answer = await c.cancel(id);
  expect(answer.status).toBe(200);
  expect(readLesson(await answer.json())).toMatchObject({ state: "booked", changing: "cancel" });
  // The lesson is given back at once, the time only when Google has let go of it.
  expect(await c.balances()).toEqual({ p: 5 });
  expect((await c.cancel(id)).status).toBe(409);
  expect((await c.move(id, c.at(5, "10:00"))).status).toBe(409);
  await c.minutes(1);
  expect(await c.lessons()).toMatchObject([{ state: "cancelled", changing: null }]);
  expect((await c.cancel(id)).status).toBe(409);
  expect(await c.balances()).toEqual({ p: 5 });
});

test("a cancellation is accepted while no calendar is connected", async () => {
  const c = await withLesson();
  c.google.revoke();
  const answer = await c.cancel(c.lesson.id);
  expect(readLesson(await answer.json())).toMatchObject({ state: "booked", changing: "cancel" });
  expect((await c.move(c.lesson.id, c.at(5, "10:00"))).status).toBe(409);
});

test("of three changes at once, one is made and the others are refused", async () => {
  const c = await withLesson();
  const { id } = c.lesson;
  // All have read the lesson before the first is committed.
  let waiting = 3;
  let go: (() => void) | undefined;
  const ready = new Promise<void>((resolve) => {
    go = resolve;
  });
  const stop = holdCommits(c.f, async () => {
    waiting -= 1;
    if (waiting === 0) {
      // And Google doesn't answer the first one, so that its change stays open.
      c.google.failNext(DOWN);
      go?.();
    }
    await ready;
  });
  const answers = await Promise.all([
    c.move(id, c.at(5, "10:00")),
    c.move(id, c.at(6, "10:00")),
    c.cancel(id),
  ]);
  stop();
  expect(statuses(answers)).toEqual([200, 409, 409]);
  expect(await c.rows("SELECT id FROM calendar_jobs WHERE state='queued'")).toHaveLength(1);
  await c.minutes(1);
  const [lesson] = await c.lessons();
  const cancelled = lesson?.state === "cancelled";
  expect(await c.rows("SELECT * FROM slots")).toHaveLength(cancelled ? 0 : 1);
  expect(await c.balances()).toEqual({ p: cancelled ? 5 : 4 });
});

test("a member suspended right before the commit changes nothing", async () => {
  const c = await withLesson();
  const status = (value: string) =>
    c.f.db.prepare("UPDATE students SET status=? WHERE id='s-mei'").bind(value).run();
  c.beforeCommit(() => status("suspended"));
  expect((await c.move(c.lesson.id, c.at(5, "10:00"))).status).toBe(409);
  await status("active");
  c.beforeCommit(() => status("suspended"));
  expect((await c.cancel(c.lesson.id)).status).toBe(409);
  await status("active");
  expect(await c.lessons()).toEqual([c.lesson]);
  expect(await c.balances()).toEqual({ p: 4 });
});

test("a lesson isn't moved past a package that ends earlier right before the commit", async () => {
  const c = await withLesson();
  const shorten = { lessons: 0, lastDay: c.day(4), reason: "Agreed" };
  c.beforeCommit(async () => {
    expect((await c.ines("/admin/packages/p/change", "POST", shorten)).status).toBe(200);
  });
  expect((await c.move(c.lesson.id, c.at(5, "10:00"))).status).toBe(409);
  expect(await c.lessons()).toEqual([c.lesson]);
});

test("a day off in Ines's calendar is a day in that calendar's timezone", async () => {
  const c = await withLesson();
  await c.f.db.prepare("UPDATE settings SET value='Asia/Taipei' WHERE key='timezone'").run();
  await c.rules({ weekly: Array.from({ length: 7 }, () => [{ from: "00:00", to: "24:00" }]) });
  c.google.put({ id: "off", start: { date: c.day(5) }, end: { date: c.day(6) } });
  // In UTC, day 5 isn't over yet. In Taipei it is.
  expect((await c.book(c.at(5, "18:00"))).status).toBe(409);
  expect((await c.move(c.lesson.id, c.at(5, "18:00"))).status).toBe(409);
  expect((await c.move(c.lesson.id, c.at(4, "18:00"))).status).toBe(200);
  expect((await c.move(c.lesson.id, c.at(6, "00:15"))).status).toBe(200);
});

// Ines lets Mei book without a lesson left. The package ends before most of these days.
async function trusted() {
  const c = await classroom();
  const enforce = (value: 0 | 1) =>
    c.f.db.prepare("UPDATE students SET enforce_credits=? WHERE id='s-mei'").bind(value).run();
  await enforce(0);
  await c.pack("short", 0, 5);
  return { ...c, enforce, lesson: await c.booked(c.at(3, "10:00")) };
}

test("a trusted student's lesson becomes outstanding when no package covers the new day", async () => {
  const c = await trusted();
  const { id } = c.lesson;
  c.google.failNext("none");
  c.google.failNext("none");
  c.google.failNext(DOWN);
  expect(readLesson(await (await c.move(id, c.at(6, "10:00"))).json())).toEqual({
    ...c.lesson,
    changing: "move",
  });
  expect(await c.balances()).toEqual({ short: 4 });
  await c.minutes(1);
  expect(await c.lessons()).toMatchObject([
    { startsAt: c.at(6, "10:00"), outstanding: true, changing: null },
  ]);
  expect(await c.rows("SELECT package_id FROM lessons")).toEqual([{ package_id: null }]);
  expect(await c.balances()).toEqual({ short: 5 });
});

test("the same goes for a day whose package has no lesson left", async () => {
  const c = await trusted();
  await c.pack("empty", 0, 10, 1);
  await c.booked(c.at(7, "10:00"));
  const moved = readLesson(await (await c.move(c.lesson.id, c.at(6, "10:00"))).json());
  expect(moved).toMatchObject({ startsAt: c.at(6, "10:00"), outstanding: true });
  expect(await c.balances()).toEqual({ short: 5, empty: 0 });
});

test("a move to an uncovered day that Google refuses keeps the lesson's package", async () => {
  const c = await trusted();
  c.google.failNext("none");
  c.google.failNext("none");
  c.google.failNext(NO);
  const answer = await c.move(c.lesson.id, c.at(6, "10:00"));
  expect(readLesson(await answer.json())).toEqual(c.lesson);
  expect(await c.balances()).toEqual({ short: 4 });
});

test("without that trust, a lesson never becomes outstanding", async () => {
  const c = await trusted();
  c.beforeCommit(() => c.enforce(1));
  expect((await c.move(c.lesson.id, c.at(6, "10:00"))).status).toBe(409);
  expect((await c.move(c.lesson.id, c.at(6, "10:00"))).status).toBe(400);
  expect(await c.lessons()).toEqual([c.lesson]);
  expect(await c.balances()).toEqual({ short: 4 });
});

test("an outstanding lesson takes one from the package of its new day, if there is any", async () => {
  const c = await trusted();
  const { id } = await c.booked(c.at(7, "10:00"));
  const move = async (startsAt: number) => readLesson(await (await c.move(id, startsAt)).json());
  expect(await move(c.at(8, "10:00"))).toMatchObject({
    startsAt: c.at(8, "10:00"),
    outstanding: true,
  });
  expect(await c.balances()).toEqual({ short: 4 });
  c.google.failNext("none");
  c.google.failNext("none");
  c.google.failNext(NO);
  expect(await move(c.at(4, "10:00"))).toMatchObject({ outstanding: true, changing: null });
  expect(await c.balances()).toEqual({ short: 4 });
  expect(await move(c.at(4, "10:00"))).toMatchObject({
    startsAt: c.at(4, "10:00"),
    outstanding: false,
  });
  expect(await c.balances()).toEqual({ short: 3 });
  // Its lesson comes back once.
  expect((await c.cancel(id)).status).toBe(200);
  expect(await c.balances()).toEqual({ short: 4 });
});

test("an outstanding lesson that was settled costs nothing more when it moves", async () => {
  const c = await trusted();
  const { id } = await c.booked(c.at(7, "10:00"));
  const settle = () =>
    c.f.db
      .prepare(
        "INSERT INTO settlements (id,lesson_id,kind,reason,created_at) VALUES (?,?,'waiver','',0)",
      )
      .bind(crypto.randomUUID(), id)
      .run();
  c.beforeCommit(settle);
  expect((await c.move(id, c.at(4, "10:00"))).status).toBe(409);
  expect((await c.move(id, c.at(4, "10:00"))).status).toBe(200);
  expect(await c.balances()).toEqual({ short: 4 });
  expect(await c.rows("SELECT id FROM lessons WHERE package_id IS NULL")).toEqual([{ id }]);
});

test("a lesson that changes while Google is asked isn't moved", async () => {
  const c = await withLesson();
  let marked: Promise<unknown> | undefined;
  c.google.arrived = () => {
    marked ??= c.f.db.prepare("UPDATE lessons SET outcome='missed'").run();
  };
  expect((await c.move(c.lesson.id, c.at(5, "10:00"))).status).toBe(409);
  await marked;
  expect(await c.rows("SELECT starts_at FROM slots")).toEqual([{ starts_at: c.lesson.startsAt }]);
});

test("while the rest of its series changes, no lesson of it can be changed", async () => {
  const c = await withLesson();
  await c.f.db.batch([
    c.f.db.prepare("UPDATE lessons SET series_id='series'"),
    c.f.db.prepare(
      `INSERT INTO calendar_jobs (id,kind,series_id,payload,next_attempt,deadline,created_at)
       VALUES ('rest','rest','series','{}',9e15,9e15,0)`,
    ),
  ]);
  expect((await c.cancel(c.lesson.id)).status).toBe(409);
  expect((await c.move(c.lesson.id, c.at(5, "10:00"))).status).toBe(409);
  expect(await c.balances()).toEqual({ p: 4 });
  await c.f.db.prepare("UPDATE calendar_jobs SET state='failed' WHERE id='rest'").run();
  expect((await c.cancel(c.lesson.id)).status).toBe(200);
});

test("moving one date of a series ignores only that date", async () => {
  const c = await withLesson();
  const { id, startsAt } = c.lesson;
  // Its single event becomes the first of three dates.
  c.google.put({ id: await eventId(c), status: "cancelled" });
  c.google.put({
    id: "weekly",
    start: { dateTime: new Date(startsAt).toISOString(), timeZone: "UTC" },
    end: { dateTime: new Date(startsAt + 50 * MINUTE).toISOString(), timeZone: "UTC" },
    recurrence: ["RRULE:FREQ=WEEKLY;COUNT=3"],
  });
  await c.f.db
    .prepare("UPDATE lessons SET series_id='series',event_id='weekly',occurrence_at=starts_at")
    .run();
  expect((await c.move(id, startsAt + 7 * DAY + 30 * MINUTE)).status).toBe(409);
  expect((await c.move(id, startsAt + 15 * MINUTE)).status).toBe(200);
  expect(c.google.read(instanceId("weekly", startsAt))).toMatchObject({
    start: { dateTime: new Date(startsAt + 15 * MINUTE).toISOString() },
  });
});

test("only a member's own lesson that is booked and ahead can be changed", async () => {
  const c = await withLesson();
  const { id, startsAt } = c.lesson;
  const both = async (lessonId: string) => [
    (await c.move(lessonId, c.at(6, "10:00"))).status,
    (await c.cancel(lessonId, true)).status,
  ];
  expect(await both("nothing")).toEqual([404, 404]);
  const set = (column: string, value: string) =>
    c.f.db.prepare(`UPDATE lessons SET ${column}=?`).bind(value).run();
  await set("student_id", "s-tom");
  expect(await both(id)).toEqual([404, 404]);
  await set("student_id", "s-mei");
  await set("state", "holding");
  expect(await both(id)).toEqual([409, 409]);
  await set("state", "booked");
  expect(
    (await c.ines("/member/lessons/" + id + "/cancel", "POST", { acceptLate: true })).status,
  ).toBe(403);
  until(c, startsAt);
  expect(await both(id)).toEqual([409, 409]);
  expect(await c.balances()).toEqual({ p: 4 });
});

test("a repeated change returns the lesson as it is", async () => {
  const c = await withLesson();
  const { id } = c.lesson;
  const later = c.at(5, "10:00");
  const move = () => c.move(id, later, "same-key-1");
  const moves = [...(await Promise.all([move(), move()])), await move()];
  expect(statuses(moves)).toEqual([200, 200, 200]);
  const cancel = () => c.cancel(id, false, "same-key-1");
  const cancels = [...(await Promise.all([cancel(), cancel()])), await cancel()];
  expect(statuses(cancels)).toEqual([200, 200, 200]);
  expect(await c.balances()).toEqual({ p: 5 });
  expect(await c.rows("SELECT kind FROM calendar_jobs ORDER BY rowid")).toEqual([
    { kind: "create" },
    { kind: "move" },
    { kind: "cancel" },
  ]);
  expect((await c.cancel(id, true, "same-key-1")).status).toBe(409);
});

test("an outstanding lesson has no entries, and stays outstanding if cancelled late", async () => {
  const c = await classroom();
  await c.f.db.prepare("UPDATE students SET enforce_credits=0 WHERE id='s-mei'").run();
  const early = await c.booked(c.at(3, "10:00"));
  const late = await c.booked(c.at(3, "12:00"));
  expect((await c.move(early.id, c.at(3, "14:00"))).status).toBe(200);
  const free = readLesson(await (await c.cancel(early.id)).json());
  expect(free).toMatchObject({ outcome: null, outstanding: false });
  until(c, late.freeUntil + 1);
  const used = readLesson(await (await c.cancel(late.id, true)).json());
  expect(used).toMatchObject({ outcome: "late", outstanding: true });
  expect(await entries(c)).toEqual([]);
});
