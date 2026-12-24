import { expect, test } from "vitest";
import {
  eventRange,
  instanceId,
  lessonEvent,
  lessonLink,
  newEventId,
  readLink,
  type EventLesson,
} from "../src/calendar/events";
import type { ApiEnv } from "../src/index";

const NOON = Date.parse("2027-01-12T12:00:00Z");
const ZOOM = "https://zoom.example.test/j/1?pwd=a&b=c";
const env = (change: Partial<ApiEnv> = {}) =>
  // Nothing here reaches the database.
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  ({
    STAGE: "production",
    ORIGINS: {
      members: "https://members.example.test",
      admin: "https://admin.example.test",
      public: "https://public.example.test",
    },
    CALENDAR_SECRET: "calendar-seal-secret-calendar-seal-xx",
    ...change,
  }) as ApiEnv;
const lesson: EventLesson = {
  id: "lesson-1",
  kind: "trial",
  name: "Mei",
  email: "mei@example.test",
  goals: null,
  startsAt: NOON,
  endsAt: NOON + 50 * 60_000,
  timezone: "Europe/Berlin",
  visitor: true,
};
const written = (change: Partial<EventLesson> = {}, environment = env()) =>
  lessonEvent(environment, "event1", { ...lesson, ...change }, ZOOM);

test("an event is private, belongs to Ines and leads to Zoom and the booking", async () => {
  const event = await written();
  expect(event).toEqual({
    id: "event1",
    summary: "Trial lesson",
    description: `<a href="${await lessonLink(env(), "lesson-1", true)}">Move or cancel</a>`,
    location: ZOOM,
    start: { dateTime: "2027-01-12T12:00:00.000Z", timeZone: "Europe/Berlin" },
    end: { dateTime: "2027-01-12T12:50:00.000Z", timeZone: "Europe/Berlin" },
    attendees: [{ email: "mei@example.test" }],
    visibility: "private",
    guestsCanModify: false,
    guestsCanInviteOthers: false,
  });
  // A new Zoom link then only has to change the location.
  expect(event.description).not.toContain("zoom.example");
  expect((await written({ visitor: false })).description).toContain(
    'href="https://members.example.test/lessons"',
  );
});

test("a student's event names the student and the goals, a visitor's never does", async () => {
  expect(await written({ visitor: false, goals: "HSK 3" })).toMatchObject({
    summary: "Trial lesson: Mei",
    description: expect.stringMatching(/^Student: Mei<br>Goals: HSK 3<br><a /u) as unknown,
  });
  const visit = await written({ kind: "call", goals: "HSK 3" });
  expect(visit.summary).toBe("Free call");
  expect(JSON.stringify([visit.summary, visit.description])).not.toMatch(/Mei|HSK/u);
});

test("HTML in a name or goal is shown as text", async () => {
  const { description } = await written({
    visitor: false,
    name: "<b>Mei</b>",
    goals: '<b>HSK 3</b> & "more"\nsoon',
  });
  expect(description).toContain("&lt;b&gt;Mei&lt;/b&gt;");
  expect(description).toContain("&lt;b&gt;HSK 3&lt;/b&gt; &amp; &quot;more&quot;<br>soon");
  expect(description).not.toContain("<b>");
});

test("outside production the only guest is the test inbox", async () => {
  const redirected = await written(
    {},
    env({ STAGE: "staging", MAIL_REDIRECT: "inbox@example.test" }),
  );
  expect(redirected.attendees).toEqual([{ email: "inbox@example.test" }]);
  expect((await written({}, env({ STAGE: "staging" }))).attendees).toEqual([]);
});

test("event IDs have the form Google accepts", () => {
  expect(newEventId()).toMatch(/^[0-9a-f]{32}$/u);
  expect(newEventId()).not.toBe(newEventId());
  // 10:00 in Berlin, after the clocks changed.
  expect(instanceId("series", Date.parse("2027-03-30T10:00:00+02:00"))).toBe(
    "series_20270330T080000Z",
  );
});

test("a visitor's link names one lesson and can't be changed", async () => {
  const link = await lessonLink(env(), "lesson-1", true);
  expect(link).toMatch(/^https:\/\/public\.example\.test\/booking#lesson-1\.[\w-]{43}$/u);
  expect(await lessonLink(env(), "lesson-1", true)).toBe(link);
  const token = link.slice(link.indexOf("#") + 1);
  expect(await readLink(env(), token)).toBe("lesson-1");

  const mac = token.slice("lesson-1.".length);
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
  // The last character holds spare bits, so a neighbour can stand for the same bytes.
  const others = Array.from(alphabet, (last) => mac.slice(0, -1) + last).filter((x) => x !== mac);
  const wrong = [
    ...others.map((other) => "lesson-1." + other),
    "lesson-2." + mac,
    "lesson-1.",
    "lesson-1",
    "." + mac,
    "",
    "lesson-1.*" + mac.slice(1),
    token + " ",
    token + "." + mac,
  ];
  expect(await Promise.all(wrong.map((value) => readLink(env(), value)))).toEqual(
    wrong.map(() => null),
  );
  expect(
    await readLink(env({ CALENDAR_SECRET: "another-secret-another-secret-xxxx" }), token),
  ).toBeNull();
});

test("a member's link leads to the lessons page", async () => {
  expect(await lessonLink(env(), "lesson-1", false)).toBe("https://members.example.test/lessons");
});

test("eventRange converts valid all-day dates in the calendar timezone and rejects malformed dates", () => {
  expect(
    eventRange(
      { id: "ok", start: { date: "2027-01-07" }, end: { date: "2027-01-08" } },
      "Asia/Taipei",
    ),
  ).toEqual({
    from: Date.parse("2027-01-06T16:00:00Z"),
    to: Date.parse("2027-01-07T16:00:00Z"),
  });
  for (const event of [
    { id: "bad-start", start: { date: "not-a-date" }, end: { date: "2027-01-06" } },
    { id: "rollover", start: { date: "2027-02-30" }, end: { date: "2027-03-01" } },
    { id: "bad-end", start: { date: "2027-01-06" }, end: { date: "2027-02-29" } },
  ])
    expect(() => eventRange(event, "UTC")).toThrow(
      expect.objectContaining({ name: "CalendarError", kind: "unclear", code: "bad_event_time" }),
    );
});
