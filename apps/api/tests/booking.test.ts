import type { Me } from "@bubblychinese/contracts";
import { expect, test } from "vitest";
import { bookLessons, myTerms } from "../src/lessons";
import { classroom, DAY, DOWN, HOUR, MINUTE, NO, readList, statuses, ZOOM } from "./classroom";

const LENGTH = 50 * MINUTE;
type Classroom = Awaited<ReturnType<typeof classroom>>;
const times = (c: Classroom, from: number, to: number, more = "") =>
  c.mei(`/member/times?kind=lesson&from=${from}&to=${to}${more}`);

test("a member books a lesson, which is in the calendar and off the balance", async () => {
  const c = await classroom();
  await c.pack("p", 0, 30);
  const startsAt = c.at(3, "10:00");
  const lesson = await c.booked(startsAt);
  expect(lesson).toEqual({
    id: expect.any(String) as unknown,
    kind: "lesson",
    startsAt,
    endsAt: startsAt + LENGTH,
    timezone: "Europe/Berlin",
    state: "booked",
    outcome: null,
    changing: null,
    seriesId: null,
    covered: "package",
    outstanding: false,
    freeUntil: startsAt - DAY,
    zoomUrl: ZOOM,
  });
  expect(await c.lessons()).toEqual([lesson]);
  expect(await c.balances()).toEqual({ p: 4 });
  const [stored] = await c.rows("SELECT event_id,cutoff_hours,package_id FROM lessons");
  expect(stored).toMatchObject({ cutoff_hours: 24, package_id: "p" });
  expect(c.google.read(String(stored?.event_id))).toMatchObject({
    summary: "Chinese lesson: Test",
    location: ZOOM,
    start: { dateTime: new Date(startsAt).toISOString(), timeZone: "Europe/Berlin" },
  });
  // One look at the chosen time, then the event.
  expect(c.calls()).toEqual(["POST freeBusy", expect.stringMatching(/^POST .*events$/u)]);
});

test("the package that expires first and is valid on that day is used", async () => {
  const c = await classroom();
  await c.pack("long", 0, 60);
  await c.pack("soon", 0, 5);
  await c.pack("starting", 4, 10);
  await c.pack("empty", 0, 4, 1);
  await c.booked(c.at(3, "08:00"));
  await c.booked(c.at(3, "10:00"));
  // The last lesson of a last day, and the first of a first one.
  await c.booked(c.at(5, "19:10"));
  await c.booked(c.at(6, "08:00"));
  await c.booked(c.at(11, "08:00"));
  expect(await c.balances()).toEqual({ empty: 0, soon: 3, starting: 4, long: 4 });
});

test("days of a package are days in Ines's timezone", async () => {
  const c = await classroom();
  await c.f.db.prepare("UPDATE settings SET value='Asia/Taipei' WHERE key='timezone'").run();
  await c.rules({ weekly: Array.from({ length: 7 }, () => [{ from: "00:00", to: "24:00" }]) });
  await c.pack("p", 4, 30);
  // Still day 3 in UTC, but midnight in Taipei.
  expect((await c.book(c.at(3, "15:55"))).status).toBe(400);
  expect((await c.book(c.at(3, "16:00"))).status).toBe(200);
});

test("two bookings at once for one time leave one lesson", async () => {
  const c = await classroom();
  await c.pack("p", 0, 30);
  const startsAt = c.at(3, "10:00");
  // Too close to each other is the same as at once.
  const answers = await Promise.all([c.book(startsAt), c.book(startsAt + LENGTH + 10 * MINUTE)]);
  expect(statuses(answers)).toEqual([200, 409]);
  expect(await c.lessons()).toHaveLength(1);
  expect(await c.balances()).toEqual({ p: 4 });
});

test("two bookings at once can't both take the last lesson", async () => {
  const c = await classroom();
  await c.pack("p", 0, 30, 1);
  const answers = await Promise.all([c.book(c.at(3, "10:00")), c.book(c.at(4, "10:00"))]);
  expect(statuses(answers)).toEqual([200, 409]);
  expect(await c.balances()).toEqual({ p: 0 });
  expect(await c.rows("SELECT lesson_id FROM slots")).toHaveLength(1);
});

test("a repeated request returns the first booking", async () => {
  const c = await classroom();
  await c.pack("p", 0, 30);
  const startsAt = c.at(3, "10:00");
  const answers = [
    ...(await Promise.all([c.book(startsAt, "same-key-1"), c.book(startsAt, "same-key-1")])),
    await c.book(startsAt, "same-key-1"),
  ];
  expect(statuses(answers)).toEqual([200, 200, 200]);
  const lists = await Promise.all(answers.map(async (answer) => readList(await answer.json())));
  expect(new Set(lists.map(([lesson]) => lesson?.id)).size).toBe(1);
  expect(await c.balances()).toEqual({ p: 4 });
  expect(c.calls().filter((call) => call.endsWith("/events"))).toHaveLength(1);
  // The same key for another time is a mistake.
  expect((await c.book(c.at(4, "10:00"), "same-key-1")).status).toBe(409);
});

test("a time that is never offered is refused", async () => {
  const c = await classroom();
  await c.pack("p", 0, 200, 50);
  const now = c.f.env.now();
  await c.rules({ weekly: Array.from({ length: 7 }, () => [{ from: "00:00", to: "24:00" }]) });
  const step = 5 * MINUTE;
  const [first, last] = [
    Math.ceil((now + DAY) / step) * step,
    Math.floor((now + 112 * DAY) / step) * step,
  ];
  const refused = [first - step, last + step, now - DAY, first + 2 * HOUR + MINUTE];
  for (const startsAt of refused)
    // One after another, so that each is refused for its own reason.
    // oxlint-disable-next-line no-await-in-loop
    expect((await c.book(startsAt)).status).toBe(400);
  expect((await c.book(first)).status).toBe(200);
  expect((await c.book(last)).status).toBe(200);
  await c.rules();
  expect((await c.book(c.at(3, "07:55"))).status).toBe(400);
  expect((await c.book(c.at(3, "19:15"))).status).toBe(400);
  expect((await c.book(c.at(3, "19:10"))).status).toBe(200);
});

test("without a weekly rule only a single lesson in a known timezone can be booked", async () => {
  const c = await classroom();
  await c.pack("p", 0, 30);
  const startsAt = c.at(3, "10:00");
  // The day after, so the start isn't one of its dates. 1 is Monday.
  const weekday = new Date(startsAt + DAY).getUTCDay() || 7;
  const weekly = { weekdays: [weekday], time: "10:00", firstDay: c.day(3), end: { count: 2 } };
  const bodies = [
    { weekly },
    { starts: [startsAt, startsAt + DAY] },
    { starts: [] },
    { starts: [startsAt + 0.5] },
    { timezone: "Europe/Atlantis" },
    { timezone: "+01:00" },
  ];
  const answers = await Promise.all(bodies.map((body) => c.book(startsAt, undefined, body)));
  expect(answers.map(({ status }) => status)).toEqual(bodies.map(() => 400));
  expect(await c.lessons()).toEqual([]);
});

test("lessons and Ines's own appointments keep 15 minutes apart", async () => {
  const c = await classroom();
  await c.pack("p", 0, 30);
  const noon = c.at(3, "12:00");
  c.appointment("dentist", noon, noon + HOUR);
  expect((await c.book(noon - LENGTH - 10 * MINUTE)).status).toBe(409);
  expect((await c.book(noon - LENGTH - 15 * MINUTE)).status).toBe(200);
  expect((await c.book(noon + HOUR + 10 * MINUTE)).status).toBe(409);
  expect((await c.book(noon + HOUR + 15 * MINUTE)).status).toBe(200);
  // Next to a lesson. Its event and its slot don't add up to a longer gap.
  const next = noon + HOUR + 15 * MINUTE + LENGTH;
  expect((await c.book(next + 10 * MINUTE)).status).toBe(409);
  expect((await c.book(next + 15 * MINUTE)).status).toBe(200);
});

test.each(["a calendar", "hours", "a Zoom link"])(
  "without %s nothing can be booked",
  async (gap) => {
    const c = await classroom({ connected: gap !== "a calendar" });
    await c.pack("p", 0, 30);
    if (gap === "hours") await c.rules({ weekly: [[], [], [], [], [], [], []] });
    if (gap === "a Zoom link") await c.rules({ zoomUrl: "" });
    const startsAt = c.at(3, "10:00");
    expect((await times(c, startsAt, startsAt + DAY)).status).toBe(503);
    expect((await c.book(startsAt)).status).toBe(503);
    expect(await c.lessons()).toEqual([]);
  },
);

test("while Google doesn't answer, no time is offered and none is booked", async () => {
  const c = await classroom();
  await c.pack("p", 0, 30);
  const startsAt = c.at(3, "10:00");
  c.google.failNext(DOWN);
  expect((await times(c, startsAt, startsAt + DAY)).status).toBe(503);
  c.google.failNext("lost-before");
  expect((await c.book(startsAt, "same-key-1")).status).toBe(503);
  expect(await c.balances()).toEqual({ p: 5 });
  expect((await c.book(startsAt, "same-key-1")).status).toBe(200);
});

test("a booking Google hasn't confirmed is held, and one it refuses is released", async () => {
  const c = await classroom();
  await c.pack("p", 0, 30);
  c.google.failNext("none");
  c.google.failNext(DOWN);
  expect(await c.booked(c.at(3, "10:00"))).toMatchObject({ state: "holding", zoomUrl: null });
  expect(await c.balances()).toEqual({ p: 4 });
  await c.minutes(1);
  expect(await c.lessons()).toMatchObject([{ state: "booked", zoomUrl: ZOOM }]);
  c.google.failNext("none");
  c.google.failNext(NO);
  expect(await c.booked(c.at(4, "10:00"))).toMatchObject({ state: "failed", zoomUrl: null });
  expect(await c.balances()).toEqual({ p: 4 });
});

test("without a lesson left a member can't book, unless Ines allows it", async () => {
  const c = await classroom();
  // No package at all, none for that day, and an empty one.
  expect((await c.book(c.at(3, "10:00"))).status).toBe(400);
  await c.pack("p", 0, 5, 1);
  expect((await c.book(c.at(6, "10:00"))).status).toBe(400);
  await c.booked(c.at(3, "10:00"));
  expect((await c.book(c.at(4, "10:00"))).status).toBe(409);
  await c.f.db.prepare("UPDATE students SET enforce_credits=0 WHERE id='s-mei'").run();
  expect(await c.booked(c.at(4, "10:00"))).toMatchObject({ state: "booked", outstanding: true });
  expect(await c.balances()).toEqual({ p: 0 });
  await c.f.db
    .prepare(
      `INSERT INTO settlements (id,lesson_id,kind,reason,created_at)
       SELECT 's-'||id,id,'waiver','Gift',0 FROM lessons WHERE package_id IS NULL`,
    )
    .run();
  expect((await c.lessons()).map(({ outstanding }) => outstanding)).toEqual([false, false]);
});

test("only active students book, and only for themselves", async () => {
  const c = await classroom();
  await c.pack("p", 0, 30);
  const startsAt = c.at(3, "10:00");
  const body = { timezone: "Europe/Berlin", weekly: null, starts: [startsAt] };
  const range = `/member/times?kind=lesson&from=${startsAt}&to=${startsAt}`;
  const others = await Promise.all([
    c.ines("/member/lessons", "POST", body),
    c.ines("/member/lessons"),
    c.ines(range),
    c.f.request("/api/v1/member/lessons", {}, "public"),
  ]);
  expect(others.map(({ status }) => status)).toEqual([403, 403, 403, 403]);
  const me: Me = { userId: "mei", portal: "members", roles: ["member"], studentId: "s-mei" };
  const book = (studentId: string) => bookLessons(c.f.env, me, studentId, body, "some-key-1");
  await expect(book("s-tom")).rejects.toMatchObject({ tag: "Forbidden" });
  await c.f.db.prepare("UPDATE students SET status='suspended' WHERE id='s-mei'").run();
  // The session check already turns them away. This is for someone suspended right after it.
  expect((await c.book(startsAt)).status).toBe(401);
  await expect(book("s-mei")).rejects.toMatchObject({ tag: "Forbidden" });
  expect(await c.rows("SELECT id FROM lessons")).toEqual([]);
});

test("a student suspended while Google is asked gets no lesson", async () => {
  const c = await classroom();
  await c.pack("p", 0, 30);
  let suspended: Promise<unknown> | undefined;
  c.google.arrived = () => {
    suspended ??= c.f.db.prepare("UPDATE students SET status='suspended' WHERE id='s-mei'").run();
  };
  expect((await c.book(c.at(3, "10:00"))).status).toBe(409);
  await suspended;
  expect(await c.rows("SELECT id FROM lessons")).toEqual([]);
  expect(await c.balances()).toEqual({ p: 5 });
});

test("a package that ends earlier right before the commit isn't used", async () => {
  const c = await classroom();
  await c.pack("p", 0, 30);
  const shorten = { lessons: 0, lastDay: c.day(2), reason: "Agreed" };
  c.beforeCommit(async () => {
    expect((await c.ines("/admin/packages/p/change", "POST", shorten)).status).toBe(200);
  });
  expect((await c.book(c.at(3, "10:00"))).status).toBe(409);
  expect(await c.rows("SELECT id FROM lessons")).toEqual([]);
  expect(await c.balances()).toEqual({ p: 5 });
});

test("too many bookings in a short time are slowed down", async () => {
  const c = await classroom();
  for (let count = 0; count < 10; count += 1)
    // oxlint-disable-next-line no-await-in-loop -- each counts by itself
    expect((await c.book(c.at(3, "10:00"))).status).toBe(400);
  expect((await c.book(c.at(3, "10:00"))).status).toBe(429);
});

test("free times leave out lessons, appointments and what is too soon or too far", async () => {
  const c = await classroom();
  await c.pack("p", 0, 30);
  const ten = c.at(3, "10:00");
  await c.booked(ten);
  c.appointment("dentist", c.at(3, "15:00"), c.at(3, "16:00"));
  const answer = await times(c, c.at(3, "00:00"), c.at(4, "08:20"));
  expect(await answer.json()).toEqual([
    { from: c.at(3, "08:00"), to: c.at(3, "08:55") },
    { from: c.at(3, "11:05"), to: c.at(3, "13:55") },
    { from: c.at(3, "16:15"), to: c.at(3, "19:10") },
    // Both ends of what was asked for are starts.
    { from: c.at(4, "08:00"), to: c.at(4, "08:20") },
  ]);
  const step = 5 * MINUTE;
  await c.rules({ weekly: Array.from({ length: 7 }, () => [{ from: "00:00", to: "24:00" }]) });
  const now = c.f.env.now();
  const soon = await times(c, now - DAY, now + DAY + HOUR);
  expect(await soon.json()).toEqual([
    {
      from: Math.ceil((now + DAY) / step) * step,
      to: Math.floor((now + DAY + HOUR) / step) * step,
    },
  ]);
  c.google.requests.length = 0;
  expect(await (await times(c, now, now + HOUR)).json()).toEqual([]);
  expect(await (await times(c, now + 113 * DAY, now + 114 * DAY)).json()).toEqual([]);
  expect(c.google.requests).toEqual([]);
});

test("a range for free times has two ends and at most 31 days", async () => {
  const c = await classroom();
  const from = c.at(2, "00:00");
  expect((await times(c, from, from + 31 * DAY)).status).toBe(200);
  const refused = await Promise.all([
    times(c, from, from + 31 * DAY + 1),
    times(c, from, from - 1),
    times(c, from, Number.NaN),
    c.mei(`/member/times?kind=party&from=${from}&to=${from}`),
    c.mei("/member/times?kind=lesson"),
  ]);
  expect(refused.map(({ status }) => status)).toEqual([400, 400, 400, 400, 400]);
});

test("for a move, only the lesson's own time counts as free", async () => {
  const c = await classroom();
  await c.pack("p", 0, 30);
  const { id } = await c.booked(c.at(3, "10:00"));
  await c.booked(c.at(3, "12:00"));
  c.appointment("free", c.at(3, "15:00"), c.at(3, "16:00"), { transparency: "transparent" });
  c.appointment("gone", c.at(3, "15:00"), c.at(3, "16:00"), { status: "cancelled" });
  c.appointment("busy", c.at(3, "17:00"), c.at(3, "18:00"));
  c.google.put({ id: "off", start: { date: c.day(4) }, end: { date: c.day(5) } });
  const moving = (lessonId: string) =>
    times(c, c.at(3, "00:00"), c.at(5, "08:00"), "&moving=" + lessonId);
  expect(await (await moving(id)).json()).toEqual([
    { from: c.at(3, "08:00"), to: c.at(3, "10:55") },
    { from: c.at(3, "13:05"), to: c.at(3, "15:55") },
    { from: c.at(3, "18:15"), to: c.at(3, "19:10") },
    { from: c.at(5, "08:00"), to: c.at(5, "08:00") },
  ]);
  await c.f.db.prepare("UPDATE lessons SET student_id='s-tom' WHERE id=?").bind(id).run();
  expect((await moving(id)).status).toBe(404);
  expect((await moving("nothing")).status).toBe(404);
});

test("upcoming lessons come first in order, then the past with the newest first", async () => {
  const c = await classroom();
  const now = c.f.env.now();
  const states: [string, number, string, string | null][] = [
    ["later", 2 * DAY, "holding", null],
    ["running", -10 * MINUTE, "booked", null],
    ["cancelled", 3 * DAY, "cancelled", null],
    ["unmarked", -DAY, "booked", null],
    ["old", -9 * DAY, "booked", "attended"],
  ];
  await c.f.db.batch(
    states.map(([id, from, state, outcome]) =>
      c.f.db
        .prepare(
          `INSERT INTO lessons (id,kind,student_id,starts_at,ends_at,timezone,cutoff_hours,event_id,
             state,outcome,created_at) VALUES (?1,'lesson','s-mei',?2,?3,'UTC',24,?1,?4,?5,0)`,
        )
        .bind(id, now + from, now + from + LENGTH, state, outcome),
    ),
  );
  await c.f.db
    .prepare(
      `INSERT INTO lessons (id,kind,student_id,starts_at,ends_at,timezone,cutoff_hours,event_id,created_at)
       VALUES ('other','lesson','s-tom',?1,?1+1,'UTC',24,'x',0)`,
    )
    .bind(now + DAY)
    .run();
  const lessons = await c.lessons();
  expect(lessons.map(({ id }) => id)).toEqual(["running", "later", "cancelled", "unmarked", "old"]);
  expect(lessons.map(({ zoomUrl }) => zoomUrl)).toEqual([ZOOM, null, null, null, null]);
});

test("a package can't end before its reserved lessons, and Ines sees which", async () => {
  const c = await classroom();
  await c.pack("p", 0, 30);
  const first = await c.booked(c.at(3, "10:00"));
  const second = await c.booked(c.at(6, "10:00"));
  const change = (last: number) =>
    c.ines("/admin/packages/p/change", "POST", {
      lessons: 0,
      lastDay: c.day(last),
      reason: "Agreed",
    });
  const beyond = async (last: number): Promise<unknown> =>
    (await c.ines("/admin/packages/p/lessons-beyond?lastDay=" + c.day(last))).json();
  expect((await change(5)).status).toBe(409);
  expect(await beyond(2)).toEqual([
    { id: first.id, startsAt: first.startsAt },
    { id: second.id, startsAt: second.startsAt },
  ]);
  expect(await beyond(5)).toEqual([{ id: second.id, startsAt: second.startsAt }]);
  expect(await beyond(6)).toEqual([]);
  expect((await change(6)).status).toBe(200);
  // A new time counts as soon as it is held.
  c.google.failNext("none");
  c.google.failNext(DOWN);
  expect((await c.move(first.id, c.at(5, "10:00"))).status).toBe(200);
  expect((await c.cancel(second.id)).status).toBe(200);
  expect((await change(4)).status).toBe(409);
  expect((await change(5)).status).toBe(200);
  // Making it longer is always possible.
  await c.f.db.prepare("UPDATE packages SET last_day=?,expires_at=0").bind(c.day(2)).run();
  expect((await change(4)).status).toBe(200);
  expect((await c.mei("/admin/packages/p/lessons-beyond?lastDay=" + c.day(1))).status).toBe(403);
  expect((await c.ines("/admin/packages/x/lessons-beyond?lastDay=" + c.day(1))).status).toBe(404);
});

test("the terms tell a member what applies to their own bookings", async () => {
  const c = await classroom();
  await c.f.db.prepare("UPDATE settings SET value='Asia/Taipei' WHERE key='timezone'").run();
  await c.rules({ weeksAhead: 3 });
  const terms = async (): Promise<unknown> => {
    const response = await c.mei("/member/terms");
    expect(response.status).toBe(200);
    return response.json();
  };
  const common = {
    timezone: "Asia/Taipei",
    firstStart: c.f.env.now() + 24 * HOUR,
    lastStart: c.f.env.now() + 21 * DAY,
  };
  expect(await terms()).toEqual({ ...common, needsPackage: true });
  // Another student's freedom is not Mei's.
  await c.f.db.prepare("UPDATE students SET enforce_credits=0 WHERE id='s-tom'").run();
  expect(await terms()).toEqual({ ...common, needsPackage: true });
  await c.f.db.prepare("UPDATE students SET enforce_credits=0 WHERE id='s-mei'").run();
  expect(await terms()).toEqual({ ...common, needsPackage: false });
});

test("the terms are only for active members in their own portal", async () => {
  const c = await classroom();
  expect((await c.f.request("/api/v1/member/terms", {}, "members")).status).toBe(401);
  expect((await c.ines("/member/terms")).status).toBe(403);
  await c.f.db.prepare("UPDATE students SET status='suspended' WHERE id='s-mei'").run();
  expect((await c.mei("/member/terms")).status).toBe(401);
  // For someone suspended right after the session check.
  const me: Me = { userId: "mei", portal: "members", roles: ["member"], studentId: "s-mei" };
  await expect(myTerms(c.f.env, me)).rejects.toMatchObject({ tag: "Forbidden" });
});

test("without a calendar or hours there are no terms", async () => {
  const unconnected = await classroom({ connected: false });
  expect((await unconnected.mei("/member/terms")).status).toBe(503);
  const c = await classroom();
  await c.rules({ weekly: Array.from({ length: 7 }, () => []) });
  expect((await c.mei("/member/terms")).status).toBe(503);
});
