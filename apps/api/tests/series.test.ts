import type { Lesson, Weekly } from "@bubblychinese/contracts";
import { expect, test } from "vitest";
import { compactTime } from "../src/calendar/events";
import { adminLessonsIn, nth, planner, queriesOf, type Planner } from "./planner";
import { DAY, DOWN, HOUR, MINUTE, NO, statuses, verdict } from "./classroom";

const LENGTH = 50 * MINUTE;
const NAMES = ["", "MO", "TU", "WE", "TH", "FR", "SA", "SU"];
const starts = (dates: readonly { startsAt: number | null }[]) =>
  dates.map(({ startsAt }) => startsAt);
const booked = (lessons: readonly { state: string }[]) => lessons.map(({ state }) => state);
const states = (dates: readonly { status: string }[]) => dates.map(({ status }) => status);
const ruleOf = (c: Planner, days: number, last: number) =>
  `RRULE:FREQ=WEEKLY;BYDAY=${NAMES[c.weekday(days)] ?? ""};UNTIL=${compactTime(last)}`;
const except = (start: number) => "EXDATE;TZID=UTC:" + compactTime(start).slice(0, -1);
const ofTom = (c: Planner, id: string, startsAt: number) => c.put(id, startsAt, { who: "s-tom" });

test("a plan says for each date what a booking would answer, and writes nothing", async () => {
  const c = await planner();
  await c.pack("p", 0, 110, 10);
  const dates = c.weeks(3, "10:00", 6);
  const [free, busy, own, other, off] = dates;
  c.appointment("dentist", busy + LENGTH + 14 * MINUTE, busy + 3 * HOUR);
  await c.booked(own + 30 * MINUTE);
  await ofTom(c, "tom", other - LENGTH);
  await c.rules({ exceptions: [{ day: c.day(31), hours: [] }], weeksAhead: 5 });
  const before = await c.snapshot();
  const events = c.google.all();

  const plan = await c.planned(c.rule(3, "10:00", 6));
  expect(plan.map(({ day }) => day)).toEqual([3, 10, 17, 24, 31, 38].map((days) => c.day(days)));
  expect(starts(plan)).toEqual(dates);
  expect(states(plan)).toEqual(["free", "taken", "lesson", "taken", "outside", "outside"]);
  expect(plan.every(({ outstanding, warnings }) => !outstanding && warnings.length === 0)).toBe(
    true,
  );
  // Nothing on a day off or beyond the horizon, and none is needed for a free date.
  expect(plan.map(({ choices }) => choices.length)).toEqual([0, 12, 12, 12, 0, 0]);
  expect(free).toBe(plan[0]?.startsAt);
  expect(off).toBe(plan[4]?.startsAt);

  expect(await c.snapshot()).toEqual(before);
  expect(c.google.all()).toEqual(events);
  // Two requests at most for five weeks: access and busy times.
  expect(c.google.requests.filter(({ method }) => method === "DELETE")).toEqual([]);
});

test("choices are near the wanted time, on full and half hours or right beside a clash", async () => {
  const c = await planner();
  await c.pack("p", 0, 30);
  const startsAt = c.at(3, "10:00");
  c.appointment("dentist", startsAt, startsAt + LENGTH);
  const [date] = await c.planned(c.rule(3, "10:00", 1));
  expect(date?.choices).toEqual(
    [
      ["08:00", "08:30", "08:55"],
      ["11:05", "11:30", "12:00", "12:30", "13:00", "13:30", "14:00", "14:30", "15:00"],
    ]
      .flat()
      .map((time) => c.at(3, time)),
  );
});

test("whatever a plan offers can be booked, and nothing else", async () => {
  const c = await planner();
  await c.pack("p", 0, 110, 10);
  const weekly = c.rule(3, "10:00", 5);
  const dates = c.weeks(3, "10:00", 5);
  c.appointment("dentist", dates[1] ?? 0, (dates[1] ?? 0) + HOUR);
  await ofTom(c, "tom", (dates[3] ?? 0) + HOUR);
  const plan = await c.planned(weekly);
  const answers = [];
  for (const date of plan.filter(({ status }) => status !== "free"))
    // oxlint-disable-next-line no-await-in-loop -- one attempt after another
    answers.push(await c.bookWeekly(weekly, [date.startsAt ?? 0]));
  expect(statuses(answers)).toEqual([409, 409]);

  const chosen = plan.map(({ startsAt, choices }) => choices.at(0) ?? startsAt ?? 0);
  expect(states(await c.planned(weekly, chosen))).toEqual(plan.map(() => "free"));
  const lessons = await c.bookedWeekly(weekly, chosen);
  expect(lessons.map(({ state, startsAt }) => [state, startsAt])).toEqual(
    chosen.map((startsAt) => ["booked", startsAt]),
  );
});

test("lessons left are counted over the series, without dates that can't be booked", async () => {
  const c = await planner();
  await c.pack("p", 0, 110, 3);
  const weekly = c.rule(3, "10:00", 5);
  const dates = c.weeks(3, "10:00", 5);
  c.appointment("dentist", dates[1] ?? 0, (dates[1] ?? 0) + HOUR);
  const plan = await c.planned(weekly);
  expect(states(plan)).toEqual(["free", "taken", "free", "free", "no-lesson"]);
  // No lesson is left for another time either.
  expect(plan[1]?.choices).toEqual([]);

  // Skipping a date gives its lesson to a later one, and shows other times again.
  const without = [dates[0], dates[1], dates[3]].map(Number);
  const second = await c.planned(weekly, without);
  expect(states(second)).toEqual(["free", "taken", "skipped", "free", "skipped"]);
  expect(second[1]?.choices).toHaveLength(12);
  expect(second[2]).toMatchObject({ startsAt: null, choices: [] });
  const last = [dates[0], dates[2], dates[4]].map(Number);
  expect(states(await c.planned(weekly, last))).toEqual([
    "free",
    "skipped",
    "free",
    "skipped",
    "free",
  ]);
  expect((await c.bookWeekly(weekly, [...last, dates[3] ?? 0])).status).toBe(409);
  expect(await c.bookedWeekly(weekly, last)).toHaveLength(3);
  expect(await c.balances()).toEqual({ p: 0 });
});

test("each date takes the first package to expire that covers it, in Ines's days", async () => {
  const c = await planner();
  await c.pack("late", 0, 40, 5);
  await c.pack("early", 0, 12, 2);
  await c.pack("next", 24, 60, 1);
  const weekly = c.rule(3, "10:00", 8);
  const plan = await c.planned(weekly);
  // Days 3 and 10 early, 17 to 38 late, 45 next, and nothing covers 52 any more.
  expect(states(plan)).toEqual([...Array.from({ length: 7 }, () => "free"), "no-lesson"]);
  await c.bookedWeekly(weekly, c.weeks(3, "10:00", 7));
  expect(await c.balances()).toEqual({ early: 0, late: 1, next: 0 });
  expect(
    await c.rows("SELECT package_id AS p,count(*) AS n FROM lessons GROUP BY 1 ORDER BY 1"),
  ).toEqual([
    { p: "early", n: 2 },
    { p: "late", n: 4 },
    { p: "next", n: 1 },
  ]);
  // A lesson used up answers 409, a day without a package 400, like a single booking.
  expect((await c.bookWeekly(weekly, [c.at(52, "10:00")])).status).toBe(409);
  expect((await c.bookWeekly(c.rule(3, "12:00", 10), [c.at(66, "12:00")])).status).toBe(400);
});

test("a package ends within the series on the day Ines's calendar shows", async () => {
  const c = await planner();
  await c.run("UPDATE settings SET value='Asia/Taipei' WHERE key='timezone'");
  await c.rules({ weekly: Array.from({ length: 7 }, () => [{ from: "00:00", to: "24:00" }]) });
  // Ends when day 10 is over in Taipei, which is 16:00 UTC.
  await c.pack("p", 3, 10, 5);
  await c.run("UPDATE packages SET expires_at=?", c.at(10, "16:00"));
  // Day 3 begins in Taipei at 16:00 UTC on day 2.
  expect(states(await c.planned(c.rule(2, "15:55", 2)))).toEqual(["no-lesson", "free"]);
  expect(states(await c.planned(c.rule(2, "16:00", 2)))).toEqual(["free", "free"]);
  expect(states(await c.planned(c.rule(3, "15:55", 2)))).toEqual(["free", "free"]);
  expect(states(await c.planned(c.rule(3, "16:00", 2)))).toEqual(["free", "no-lesson"]);
});

test("whoever may owe lessons still can't book over something else", async () => {
  const c = await planner();
  await c.run("UPDATE students SET enforce_credits=0 WHERE id='s-mei'");
  const [first, second] = c.weeks(3, "10:00", 2);
  c.appointment("dentist", second, second + HOUR);
  expect((await c.bookWeekly(c.rule(3, "10:00", 2), [first, second])).status).toBe(409);
  expect(await c.lessons()).toEqual([]);
});

test("those who may owe lessons see which dates have no package", async () => {
  const c = await planner();
  await c.run("UPDATE students SET enforce_credits=0 WHERE id='s-mei'");
  await c.pack("p", 0, 12, 5);
  const weekly = c.rule(3, "10:00", 3);
  const plan = await c.planned(weekly);
  expect(plan.map(({ status, outstanding }) => [status, outstanding])).toEqual([
    ["free", false],
    ["free", false],
    ["free", true],
  ]);
  const lessons = await c.bookedWeekly(weekly, starts(plan).map(Number));
  expect(lessons.map(({ outstanding, covered }) => [outstanding, covered])).toEqual([
    [false, "package"],
    [false, "package"],
    [true, null],
  ]);
});

const MARCH = Date.parse("2026-03-02T12:00:00Z");
const OCTOBER = Date.parse("2026-10-05T12:00:00Z");
const ALWAYS = { weekly: Array.from({ length: 7 }, () => [{ from: "00:00", to: "24:00" }]) };

test("the weekday belongs to the student and the hours to Ines, through both their clocks", async () => {
  const c = await planner(MARCH);
  await c.pack("p", 0, 110, 10);
  await c.run("UPDATE settings SET value='Asia/Taipei' WHERE key='timezone'");
  const hours = (weekday: number, from: string, to: string) =>
    c.rules({
      weekly: Array.from({ length: 7 }, (_, index) =>
        index + 1 === weekday ? [{ from, to }] : [],
      ),
    });
  const plan = async (weekday: number, time: string, firstDay: string) =>
    (
      await c.planned(
        { weekdays: [weekday], time, firstDay, end: { count: 2 } },
        null,
        "America/New_York",
      )
    ).map(({ day, startsAt, status }) => [day, new Date(startsAt ?? 0).toISOString(), status]);
  // Tuesday 07:00 in New York is Ines's Tuesday evening. The clocks there change on 8 March.
  await hours(2, "19:00", "20:50");
  expect(await plan(2, "07:00", "2026-03-04")).toEqual([
    ["2026-03-10", "2026-03-10T11:00:00.000Z", "free"],
    ["2026-03-17", "2026-03-17T11:00:00.000Z", "free"],
  ]);
  await c.rules();
  await hours(2, "20:00", "20:50");
  // Before that Sunday it is an hour later for her.
  expect(await plan(2, "07:00", "2026-03-03")).toEqual([
    ["2026-03-03", "2026-03-03T12:00:00.000Z", "free"],
    ["2026-03-10", "2026-03-10T11:00:00.000Z", "outside"],
  ]);
  // Monday 20:00 in New York is her Tuesday morning.
  await hours(2, "08:00", "09:50");
  expect(await plan(1, "20:00", "2026-03-04")).toEqual([
    ["2026-03-09", "2026-03-10T00:00:00.000Z", "free"],
    ["2026-03-16", "2026-03-17T00:00:00.000Z", "free"],
  ]);
  await hours(1, "08:00", "09:50");
  expect((await plan(1, "20:00", "2026-03-04")).map((date) => date[2])).toEqual([
    "outside",
    "outside",
  ]);
});

test("a time the clocks skip needs another start, and gets an event of its own", async () => {
  const c = await planner(MARCH);
  await c.pack("p", 0, 110, 10);
  await c.rules(ALWAYS);
  const weekly = { weekdays: [7], time: "02:30", firstDay: "2026-03-22", end: { count: 3 } };
  const plan = await c.planned(weekly, null, "Europe/Berlin");
  expect(states(plan)).toEqual(["free", "clock-change", "free"]);
  expect(plan[1]?.startsAt).toBeNull();
  expect(plan[1]?.choices).toHaveLength(12);
  // The clocks jump from 02:00 to 03:00 at 01:00 UTC.
  expect(plan[1]?.choices).toContain(Date.parse("2026-03-29T01:00:00Z"));
  const chosen = [
    plan[0]?.startsAt ?? 0,
    Date.parse("2026-03-29T01:00:00Z"),
    plan[2]?.startsAt ?? 0,
  ];
  await c.bookedWeekly(weekly, chosen, { timezone: "Europe/Berlin" });
  expect(c.events()).toEqual([
    [
      chosen[0],
      [
        "RRULE:FREQ=WEEKLY;BYDAY=SU;UNTIL=20260405T003000Z",
        "EXDATE;TZID=Europe/Berlin:20260329T023000",
      ],
    ],
    [chosen[1]],
  ]);
  expect(c.inGoogle()).toEqual(chosen);
});

test("a time the clocks show twice leaves the choice to the student", async () => {
  const c = await planner(OCTOBER);
  await c.pack("p", 0, 110, 10);
  await c.rules(ALWAYS);
  const weekly = { weekdays: [7], time: "02:30", firstDay: "2026-10-18", end: { count: 3 } };
  const both = ["2026-10-25T00:30:00Z", "2026-10-25T01:30:00Z"].map((time) => Date.parse(time));
  const plan = await c.planned(weekly, null, "Europe/Berlin");
  expect(plan[1]).toMatchObject({ startsAt: null, status: "clock-change", choices: both });
  const chosen = [plan[0]?.startsAt, both[1], plan[2]?.startsAt].map(Number);
  expect(states(await c.planned(weekly, chosen, "Europe/Berlin"))).toEqual([
    "free",
    "free",
    "free",
  ]);
  await c.bookedWeekly(weekly, chosen, { timezone: "Europe/Berlin" });
  expect(c.inGoogle()).toEqual(chosen);
  // If one of them is taken, the other is left.
  c.google.put({
    id: "early",
    start: { dateTime: "2026-10-25T03:00:00Z" },
    end: { dateTime: "2026-10-25T04:00:00Z" },
  });
  const other = { ...weekly, time: "02:55" };
  expect((await c.planned(other, null, "Europe/Berlin"))[1]?.choices).toHaveLength(12);
});

test("a series is one repeating event without the skipped date, in one commit", async () => {
  const c = await planner();
  await c.pack("p", 0, 110, 4);
  const [first, second, third, last] = c.weeks(3, "10:00", 4);
  const lessons = await c.bookedWeekly(c.rule(3, "10:00", 4), [first, second, last]);
  expect(c.events()).toEqual([[first, [ruleOf(c, 3, last), except(third)]]]);
  expect(c.inGoogle()).toEqual([first, second, last]);
  expect(c.calls().filter((call) => call.startsWith("POST calendars"))).toHaveLength(1);
  expect(lessons.map(({ state, startsAt, endsAt }) => [state, startsAt, endsAt])).toEqual(
    [first, second, last].map((start) => ["booked", start, start + LENGTH]),
  );
  const [series] = await c.rows("SELECT DISTINCT series_id AS id,event_id AS event FROM lessons");
  expect(lessons.map(({ seriesId }) => seriesId)).toEqual([series?.id, series?.id, series?.id]);
  expect(await c.rows("SELECT occurrence_at,starts_at FROM lessons ORDER BY starts_at")).toEqual(
    [first, second, last].map((start) => ({ occurrence_at: start, starts_at: start })),
  );
  expect(await c.rows("SELECT DISTINCT series_id AS id FROM slots")).toEqual([{ id: series?.id }]);
  expect(await c.rows("SELECT kind,series_id AS id FROM calendar_jobs")).toEqual([
    { kind: "create", id: series?.id },
  ]);
  expect(await c.balances()).toEqual({ p: 1 });
  expect(c.google.all()[0]).toMatchObject({
    summary: "Chinese lesson: Test",
    attendees: [],
    start: { timeZone: "UTC" },
  });
});

test("a skipped first date lets the event start on the next one", async () => {
  const c = await planner();
  await c.pack("p", 0, 110, 4);
  const [, second, third] = c.weeks(3, "10:00", 3);
  await c.bookedWeekly(c.rule(3, "10:00", 3), [third, second]);
  expect(c.events()).toEqual([[second, [ruleOf(c, 3, third)]]]);
});

test("several weekdays share one event", async () => {
  const c = await planner();
  await c.pack("p", 0, 110, 10);
  const weekly = c.rule(3, "10:00", 5, { weekdays: [c.weekday(5), c.weekday(3)] });
  const days = [3, 5, 10, 12, 17].map((day) => c.at(day, "10:00"));
  expect(starts(await c.planned(weekly))).toEqual(days);
  await c.bookedWeekly(weekly, days);
  expect(c.events()).toHaveLength(1);
  expect(c.inGoogle()).toEqual(days);
});

test("a date at another time has an event of its own", async () => {
  const c = await planner();
  await c.pack("p", 0, 110, 4);
  const [first, second, third] = c.weeks(3, "10:00", 3);
  const other = second + 3 * HOUR;
  await c.bookedWeekly(c.rule(3, "10:00", 3), [first, other, third]);
  expect(c.events()).toEqual([[first, [ruleOf(c, 3, third), except(second)]], [other]]);
  expect(c.inGoogle()).toEqual([first, other, third]);
  expect(await c.rows("SELECT occurrence_at FROM lessons ORDER BY starts_at")).toEqual([
    { occurrence_at: first },
    { occurrence_at: null },
    { occurrence_at: third },
  ]);
});

test("if one time is taken meanwhile nothing is booked, and the next plan shows which", async () => {
  const c = await planner();
  await c.pack("p", 0, 110, 4);
  const weekly = c.rule(3, "10:00", 3);
  const dates = c.weeks(3, "10:00", 3);
  const chosen = [dates[0], dates[1] + HOUR, dates[2]];
  expect(states(await c.planned(weekly, chosen))).toEqual(["free", "free", "free"]);
  // Right before the commit, after everything was checked.
  c.beforeCommit(() => ofTom(c, "tom", dates[1] + HOUR));
  const answer = await c.bookWeekly(weekly, chosen);
  expect(await verdict(answer)).toEqual([409]);
  expect(await c.lessons()).toEqual([]);
  expect(await c.held()).toEqual([["tom", dates[1] + HOUR]]);
  expect(await c.balances()).toEqual({ p: 4 });
  expect(await c.rows("SELECT id FROM calendar_jobs")).toEqual([]);
  expect(c.google.all()).toEqual([]);
  const plan = await c.planned(weekly, chosen);
  expect(plan.map(({ startsAt, status }) => [startsAt, status])).toEqual([
    [chosen[0], "free"],
    [chosen[1], "taken"],
    [chosen[2], "free"],
  ]);
});

test("a package that ends or empties right before the commit books nothing", async () => {
  const c = await planner();
  await c.pack("p", 0, 110, 3);
  const weekly = c.rule(3, "10:00", 3);
  const dates = c.weeks(3, "10:00", 3);
  c.beforeCommit(() => c.run("UPDATE packages SET expires_at=?", (dates[2] ?? 0) - 1));
  expect((await c.bookWeekly(weekly, dates)).status).toBe(409);
  await c.run("UPDATE packages SET expires_at=?", c.at(111, "00:00"));
  c.beforeCommit(() => c.run("UPDATE students SET status='suspended' WHERE id='s-mei'"));
  expect((await c.bookWeekly(weekly, dates)).status).toBe(409);
  await c.run("UPDATE students SET status='active' WHERE id='s-mei'");
  expect(await c.lessons()).toEqual([]);
  expect(await c.balances()).toEqual({ p: 3 });
});

test("two series at once can't share a time or the last lessons", async () => {
  const c = await planner();
  await c.pack("p", 0, 110, 3);
  const [ten, two] = [c.weeks(3, "10:00", 3), c.weeks(3, "14:00", 3)];
  expect(
    statuses(
      await Promise.all([
        c.bookWeekly(c.rule(3, "10:00", 3), ten),
        c.bookWeekly(c.rule(3, "14:00", 3), two),
      ]),
    ),
  ).toEqual([200, 409]);
  expect(await c.balances()).toEqual({ p: 0 });
  expect(await c.held()).toHaveLength(3);
  await c.pack("more", 0, 110, 6);
  const five = c.weeks(4, "17:00", 3);
  expect(
    statuses(
      await Promise.all([
        c.bookWeekly(c.rule(4, "17:00", 3), five),
        c.bookWeekly(c.rule(4, "17:00", 3), five),
      ]),
    ),
  ).toEqual([200, 409]);
  expect(await c.balances()).toEqual({ p: 0, more: 3 });
});

test("a repeated booking returns every lesson of the first one", async () => {
  const c = await planner();
  await c.pack("p", 0, 110, 3);
  const [weekly, dates] = [c.rule(3, "10:00", 3), c.weeks(3, "10:00", 3)];
  const first = await c.bookedWeekly(weekly, dates, { key: "same-key" });
  expect(first).toHaveLength(3);
  expect(await c.bookedWeekly(weekly, dates, { key: "same-key" })).toEqual(first);
  expect(await c.lessons()).toHaveLength(3);
  const other = await c.bookWeekly(weekly, dates.slice(1), { key: "same-key" });
  expect(other.status).toBe(409);
});

test("a refused event of its own removes the repeating one too", async () => {
  const c = await planner();
  await c.pack("p", 0, 110, 4);
  const dates = c.weeks(3, "10:00", 3);
  c.google.failNext("none");
  c.google.failNext("none");
  c.google.failNext(NO);
  const lessons = await c.bookedWeekly(c.rule(3, "10:00", 3), [
    dates[0],
    dates[1] + 3 * HOUR,
    dates[2],
  ]);
  expect(booked(lessons)).toEqual(["failed", "failed", "failed"]);
  expect(c.inGoogle()).toEqual([]);
  expect(await c.held()).toEqual([]);
  expect(await c.balances()).toEqual({ p: 4 });
});

test("while Google doesn't answer a series is held, or can't be planned", async () => {
  const c = await planner();
  await c.pack("p", 0, 110, 4);
  const [weekly, dates] = [c.rule(3, "10:00", 3), c.weeks(3, "10:00", 3)];
  c.google.failNext(DOWN);
  expect((await c.plan(weekly)).status).toBe(503);
  c.google.failNext("none");
  c.google.failNext(DOWN);
  expect(booked(await c.bookedWeekly(weekly, dates))).toEqual(["holding", "holding", "holding"]);
  expect(await c.balances()).toEqual({ p: 1 });
  await c.minutes(1);
  expect(booked(await c.lessons())).toEqual(["booked", "booked", "booked"]);
});
test("dates of one series keep 15 minutes apart, also across midnight", async () => {
  const c = await planner();
  await c.pack("p", 0, 110, 10);
  await c.rules(ALWAYS);
  const daily = c.rule(3, "23:00", 3, { weekdays: [1, 2, 3, 4, 5, 6, 7] });
  const chosen = (next: string) => [c.at(3, "23:00"), c.at(4, next)];
  expect(states(await c.planned(daily, chosen("00:00")))).toEqual(["free", "lesson", "skipped"]);
  expect((await c.bookWeekly(daily, chosen("00:00"))).status).toBe(409);
  // Another start on the day keeps away from its neighbours too.
  c.appointment("night", c.at(4, "02:00"), c.at(5, "02:00"));
  const [, second] = await c.planned(daily);
  expect(second?.choices).toEqual([c.at(4, "00:30"), c.at(4, "00:55")]);
  expect((await c.bookWeekly(daily, chosen("00:05"))).status).toBe(200);
});

test("a rule or start that can't be right is refused", async () => {
  const c = await planner();
  await c.pack("p", 0, 110, 30);
  const weekly = c.rule(3, "10:00", 3);
  const dates = c.weeks(3, "10:00", 3);
  const bad: [Weekly, number[]][] = [
    [{ ...weekly, weekdays: [] }, dates],
    [{ ...weekly, weekdays: [c.weekday(3), c.weekday(3)] }, dates],
    [{ ...weekly, weekdays: [0] }, dates],
    [{ ...weekly, weekdays: [8] }, dates],
    [{ ...weekly, time: "10:01" }, [dates[0] + MINUTE]],
    [{ ...weekly, time: "24:00" }, dates],
    [{ ...weekly, firstDay: "2027-02-30" }, dates],
    [{ ...weekly, end: { count: 0 } }, dates],
    [{ ...weekly, end: { count: 25 } }, dates],
    [{ ...weekly, end: { lastDay: c.day(3 + 24 * 7) } }, dates],
    [{ ...weekly, end: { lastDay: c.day(2) } }, dates],
    // Another weekday, a week too late, the same day twice, off the five minutes, out of range.
    [weekly, [dates[0] + DAY]],
    [weekly, [...dates, dates[2] + 7 * DAY]],
    [weekly, [dates[0], dates[0] + 2 * HOUR]],
    [weekly, [dates[0] + MINUTE]],
    [weekly, [Number.MAX_SAFE_INTEGER]],
    [weekly, []],
    [weekly, Array.from({ length: 25 }, (_, index) => dates[0] + index * 7 * DAY)],
  ];
  const answers = [];
  for (const [rule, chosen] of bad)
    // The limit of ten attempts isn't the point here.
    // oxlint-disable-next-line no-await-in-loop
    answers.push(await c.run("DELETE FROM rate_limits"), await c.bookWeekly(rule, chosen));
  expect(
    answers.filter((answer) => answer instanceof Response).map(({ status }) => status),
  ).toEqual(bad.map(() => 400));
  expect((await c.plan(weekly, null, "Europe/Atlantis")).status).toBe(400);
  expect((await c.plan(weekly, [dates[0] + DAY])).status).toBe(400);
  expect(await c.lessons()).toEqual([]);
  // None of these reached Google.
  expect(c.calls().filter((call) => call !== "POST freeBusy")).toEqual([]);
});

test("a day off, too soon or too far answers 400 for a student, as for a single lesson", async () => {
  const c = await planner();
  await c.pack("p", 0, 200, 10);
  await c.rules({ noticeHours: 24 * 5, weeksAhead: 3 });
  const weekly = c.rule(3, "10:00", 4);
  expect(states(await c.planned(weekly))).toEqual(["outside", "free", "free", "outside"]);
  const [soon, next, , far] = c.weeks(3, "10:00", 4);
  expect((await c.bookWeekly(weekly, [soon, next])).status).toBe(400);
  expect((await c.bookWeekly(weekly, [next, far])).status).toBe(400);
  expect((await c.bookWeekly(weekly, [next])).status).toBe(200);
});

test("24 lessons, some at other times, are booked by the next runs", async () => {
  const c = await planner();
  await c.pack("p", 0, 200, 24);
  await c.rules({ weeksAhead: 30 });
  const weekly = c.rule(3, "10:00", 24);
  const chosen = c.weeks(3, "10:00", 24).map((start, index) => start + (index % 2) * HOUR);
  let lessons: readonly Lesson[] = [];
  const queries = await queriesOf(c, async () => {
    lessons = await c.bookedWeekly(weekly, chosen);
  });
  expect(queries).toBeLessThanOrEqual(50);
  expect(booked(lessons)).toEqual(chosen.map(() => "booked"));
  // Within the 50 requests that one run may send.
  expect(c.google.requests.length).toBeLessThanOrEqual(45);
  expect(c.inGoogle()).toEqual(chosen);
  expect(await c.balances()).toEqual({ p: 0 });
});

test("Ines sees the warnings of each date and confirms them together", async () => {
  const c = await planner();
  await c.pack("p", 0, 110, 3);
  await c.rules({ exceptions: [{ day: c.day(10), hours: [] }], weeksAhead: 4 });
  const weekly = c.rule(3, "10:00", 6);
  const dates = c.weeks(3, "10:00", 6);
  c.appointment("dentist", dates[2] ?? 0, (dates[2] ?? 0) + HOUR);
  await ofTom(c, "tom", dates[3] ?? 0);
  const plan = await c.plannedFor(weekly);
  expect(plan.map(({ status, warnings }) => [status, warnings])).toEqual([
    ["free", []],
    ["outside", ["outside-hours"]],
    ["taken", ["appointment"]],
    // Another lesson can't be overruled.
    ["taken", []],
    ["outside", ["horizon", "no-lesson"]],
    ["outside", ["horizon", "no-lesson"]],
  ]);
  expect(plan.map(({ outstanding }) => outstanding)).toEqual([
    false,
    false,
    false,
    false,
    true,
    true,
  ]);
  expect(await verdict(await c.bookWeeklyFor(weekly, dates))).toEqual([409]);
  const without = dates.filter((_, index) => index !== 3);
  const all = ["outside-hours", "horizon", "appointment", "no-lesson"];
  expect(await verdict(await c.bookWeeklyFor(weekly, without))).toEqual([409, all]);
  expect(await verdict(await c.bookWeeklyFor(weekly, without, all.slice(1)))).toEqual([409, all]);
  const lessons = await adminLessonsIn(await c.bookWeeklyFor(weekly, without, all));
  expect(lessons.map(({ state, outstanding }) => [state, outstanding])).toEqual([
    ["booked", false],
    ["booked", false],
    ["booked", false],
    ["booked", true],
    ["booked", true],
  ]);
  expect(await c.balances()).toEqual({ p: 0 });
});

test("a date that is over is refused for Ines too, without warnings", async () => {
  const c = await planner();
  const weekly = c.rule(-4, "10:00", 3);
  const [over, next] = c.weeks(-4, "10:00", 2);
  const plan = await c.plannedFor(weekly);
  expect(plan[0]).toMatchObject({ status: "outside", warnings: [], choices: [] });
  expect(await verdict(await c.bookWeeklyFor(weekly, [over, next], ["no-lesson"]))).toEqual([400]);
  expect((await c.bookWeeklyFor(weekly, [next], ["no-lesson"])).status).toBe(200);
});

test("only the student and Ines plan and book, and nobody for a suspended student", async () => {
  const c = await planner();
  const weekly = c.rule(3, "10:00", 2);
  const draft = { timezone: "UTC", weekly, starts: null };
  expect((await c.mei("/admin/students/s-mei/lessons/plan", "POST", draft)).status).toBe(403);
  expect((await c.ines("/member/lessons/plan", "POST", draft)).status).toBe(403);
  expect((await c.post("/students/nobody/lessons/plan", draft)).status).toBe(404);
  await c.run("UPDATE students SET status='suspended'");
  expect((await c.post("/students/s-mei/lessons/plan", draft)).status).toBe(409);
  expect((await c.bookWeeklyFor(weekly, c.weeks(3, "10:00", 2), ["no-lesson"])).status).toBe(409);
});

const path = (id: string) => expect.stringContaining("/events/" + id) as unknown;

// One date moves to another time of its day, for the student and for Ines.
test.each(["student", "Ines"])("%s moves and cancels single dates of a series", async (who) => {
  const c = await planner();
  await c.pack("p", 0, 110, 4);
  const dates = c.weeks(3, "10:00", 4);
  const replaced = dates[3] + 5 * HOUR;
  const lessons = await c.bookedWeekly(c.rule(3, "10:00", 4), [
    dates[0],
    dates[1],
    dates[2],
    replaced,
  ]);
  const [second, third, own] = [nth(lessons, 1).id, nth(lessons, 2).id, nth(lessons, 3).id];
  const move = async (id: string, startsAt: number) =>
    (await (who === "Ines" ? c.moveFor(id, startsAt) : c.move(id, startsAt))).status;
  const cancel = async (id: string) =>
    (await (who === "Ines" ? c.cancelFor(id) : c.cancel(id))).status;
  c.google.requests.length = 0;

  expect(await move(second, dates[1] + DAY)).toBe(200);
  expect(c.inGoogle()).toEqual([dates[0], dates[1] + DAY, dates[2], replaced]);
  // The date keeps the ID of its place in the event, also for the next change.
  expect(await move(second, dates[1] + 2 * DAY)).toBe(200);
  expect(await move(own, replaced + DAY)).toBe(200);
  expect(c.inGoogle()).toEqual([dates[0], dates[1] + 2 * DAY, dates[2], replaced + DAY]);
  expect(await cancel(third)).toBe(200);
  expect(await cancel(own)).toBe(200);
  expect(await cancel(second)).toBe(200);
  expect(c.inGoogle()).toEqual([dates[0]]);

  const [event] = await c.rows(
    "SELECT event_id AS id FROM lessons WHERE occurrence_at IS NOT NULL",
  );
  const [single] = await c.rows("SELECT event_id AS id FROM lessons WHERE occurrence_at IS NULL");
  const at = (start: number) => String(event?.id) + "_" + compactTime(start);
  expect(
    c.google.requests
      .filter(({ method }) => method === "PATCH" || method === "DELETE")
      .map(({ method, url }) => [method, url]),
  ).toEqual([
    ["PATCH", path(at(dates[1]))],
    ["PATCH", path(at(dates[1]))],
    ["PATCH", path(String(single?.id))],
    ["DELETE", path(at(dates[2]))],
    ["DELETE", path(String(single?.id))],
    ["DELETE", path(at(dates[1]))],
  ]);
  expect(await c.held()).toEqual([[lessons[0]?.id, dates[0]]]);
  expect(await c.balances()).toEqual({ p: 3 });
});

test("a date can't move next to another date of its series", async () => {
  const c = await planner();
  await c.pack("p", 0, 110, 4);
  const dates = c.weeks(3, "10:00", 2);
  const [first] = await c.bookedWeekly(c.rule(3, "10:00", 2), dates);
  const id = first?.id ?? "";
  expect((await c.move(id, dates[1] + LENGTH + 10 * MINUTE)).status).toBe(409);
  expect((await c.move(id, dates[1] + LENGTH + 15 * MINUTE)).status).toBe(200);
});
