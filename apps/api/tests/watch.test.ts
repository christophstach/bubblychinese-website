import type { BookingRules } from "@bubblychinese/contracts";
import { expect, onTestFinished, test, vi } from "vitest";
import { instanceId } from "../src/calendar/events";
import type { GoogleEvent } from "../src/calendar/google";
import { queueJob, runDueJobs } from "../src/calendar/jobs";
import { watchCalendar } from "../src/calendar/watch";
import { runSchedule } from "../src/index";
import { ACCOUNT } from "./calendarGoogle";
import { firstLesson, HOUR, MINUTE, office } from "./classroom";
import { connectCalendar } from "./google";
import { captureLogs } from "./logs";
import { textWith } from "./matchers";

type Office = Awaited<ReturnType<typeof office>>;
const LENGTH = 50 * MINUTE;

const event = (id: string, startsAt: number, change: Partial<GoogleEvent> = {}): GoogleEvent => ({
  id,
  status: "confirmed",
  start: { dateTime: new Date(startsAt).toISOString(), timeZone: "UTC" },
  end: { dateTime: new Date(startsAt + LENGTH).toISOString(), timeZone: "UTC" },
  ...change,
});

const eventIdOf = async (c: Office, lessonId: string) => {
  const row = await c.f.db
    .prepare("SELECT event_id AS eventId, occurrence_at AS occurrenceAt FROM lessons WHERE id=?")
    .bind(lessonId)
    .first<{ eventId: string; occurrenceAt: number | null }>();
  if (!row) throw new Error("Missing lesson " + lessonId);
  return row.occurrenceAt === null ? row.eventId : instanceId(row.eventId, row.occurrenceAt);
};

const watchCalls = (c: Office) =>
  c.google.requests.filter(
    ({ method, url }) =>
      method === "GET" && url.includes("/events?") && url.includes("showDeleted=true"),
  );

const connection = (c: Office) =>
  c.f.db
    .prepare(
      "SELECT state, checked_at AS checkedAt, watch_since AS watchSince, watch_page AS watchPage FROM calendar_connection WHERE id=1",
    )
    .first<{
      state: string;
      checkedAt: number | null;
      watchSince: number | null;
      watchPage: string | null;
    }>();

const openAttention = (c: Office) =>
  c.rows(
    "SELECT kind, lesson_id AS lessonId, details FROM attention WHERE resolved_at IS NULL ORDER BY kind, lesson_id",
  );

const rulesBody = (zoomUrl: string): BookingRules => ({
  weekly: Array.from({ length: 7 }, () => [{ from: "08:00", to: "20:00" }]),
  exceptions: [],
  noticeHours: 24,
  weeksAhead: 16,
  cutoffHours: 24,
  zoomUrl,
});

test("a lesson moved in Google raises moved-in-google once without changing D1, and restoring resolves it", async () => {
  const c = await office();
  await c.pack("p", 0, 30);
  const start = c.at(3, "10:00");
  const { id } = await firstLesson(await c.bookFor(start));
  const eventId = await eventIdOf(c, id);
  const balancesBefore = await c.balances();

  await watchCalendar(c.f.env);
  expect(await openAttention(c)).toEqual([]);

  // Moving the lesson in Google by one hour raises moved-in-google once.
  c.f.advance(MINUTE);
  c.google.put(event(eventId, c.at(3, "11:00")));
  await watchCalendar(c.f.env);
  await watchCalendar(c.f.env);
  expect(await openAttention(c)).toEqual([
    {
      kind: "moved-in-google",
      lessonId: id,
      details: textWith(new Date(c.at(3, "11:00")).toISOString()),
    },
  ]);
  expect(await c.lessonOf(id)).toMatchObject({
    startsAt: start,
    endsAt: start + LENGTH,
    state: "booked",
  });
  expect(await c.balances()).toEqual(balancesBefore);

  // Changing only the end time also counts as moved.
  c.f.advance(MINUTE);
  c.google.put(
    event(eventId, start, {
      end: { dateTime: new Date(start + 60 * MINUTE).toISOString(), timeZone: "UTC" },
    }),
  );
  await watchCalendar(c.f.env);
  expect(await openAttention(c)).toHaveLength(1);

  // Turning it into an all-day event also counts as moved.
  c.f.advance(MINUTE);
  c.google.put({
    id: eventId,
    status: "confirmed",
    start: { date: c.day(3) },
    end: { date: c.day(4) },
  });
  await watchCalendar(c.f.env);
  expect(await openAttention(c)).toHaveLength(1);

  // Restoring both start and end resolves it.
  c.f.advance(MINUTE);
  c.google.put(event(eventId, start));
  await watchCalendar(c.f.env);
  expect(await openAttention(c)).toEqual([]);
});

test("a lesson deleted in Google raises deleted-in-google once, and restoring resolves it", async () => {
  const c = await office();
  await c.pack("p", 0, 30);
  const start = c.at(3, "10:00");
  const { id } = await firstLesson(await c.bookFor(start));
  const eventId = await eventIdOf(c, id);
  const balancesBefore = await c.balances();

  // First move, then delete: deleted-in-google replaces moved-in-google.
  c.google.put(event(eventId, c.at(3, "11:00")));
  await watchCalendar(c.f.env);
  expect(await openAttention(c)).toMatchObject([{ kind: "moved-in-google", lessonId: id }]);

  c.f.advance(MINUTE);
  c.google.put(event(eventId, c.at(3, "11:00"), { status: "cancelled" }));
  await watchCalendar(c.f.env);
  await watchCalendar(c.f.env);
  expect(await openAttention(c)).toEqual([
    {
      kind: "deleted-in-google",
      lessonId: id,
      details: textWith("deleted"),
    },
  ]);
  expect(await c.lessonOf(id)).toMatchObject({ startsAt: start, state: "booked" });
  expect(await c.balances()).toEqual(balancesBefore);

  // Restoring at a different time resolves deleted-in-google and raises moved-in-google.
  c.f.advance(MINUTE);
  c.google.put(event(eventId, c.at(3, "12:00"), { status: "confirmed" }));
  await watchCalendar(c.f.env);
  expect(await openAttention(c)).toMatchObject([{ kind: "moved-in-google", lessonId: id }]);

  // Deleting again and restoring to the booked time resolves everything.
  c.f.advance(MINUTE);
  c.google.put(event(eventId, start, { status: "cancelled" }));
  await watchCalendar(c.f.env);
  c.f.advance(MINUTE);
  c.google.put(event(eventId, start, { status: "confirmed" }));
  await watchCalendar(c.f.env);
  expect(await openAttention(c)).toEqual([]);
});

test("a declined guest raises declined once, ignores the owner, and accepting resolves it", async () => {
  const c = await office();
  await c.pack("p", 0, 30);
  const start = c.at(3, "10:00");
  const { id } = await firstLesson(await c.bookFor(start));
  const eventId = await eventIdOf(c, id);
  const balancesBefore = await c.balances();

  // Owner declining is ignored.
  c.google.put(
    event(eventId, start, {
      attendees: [{ email: ACCOUNT, responseStatus: "declined" }],
    }),
  );
  await watchCalendar(c.f.env);
  expect(await openAttention(c)).toEqual([]);

  // Student declining raises declined once.
  c.f.advance(MINUTE);
  c.google.put(
    event(eventId, start, {
      attendees: [{ email: "s-mei@example.test", responseStatus: "declined" }],
    }),
  );
  await watchCalendar(c.f.env);
  await watchCalendar(c.f.env);
  expect(await openAttention(c)).toEqual([
    {
      kind: "declined",
      lessonId: id,
      details: textWith("declined"),
    },
  ]);
  expect(await c.lessonOf(id)).toMatchObject({ state: "booked" });
  expect(await c.balances()).toEqual(balancesBefore);

  // Student accepting resolves it.
  c.f.advance(MINUTE);
  c.google.put(
    event(eventId, start, {
      attendees: [{ email: "s-mei@example.test", responseStatus: "accepted" }],
    }),
  );
  await watchCalendar(c.f.env);
  expect(await openAttention(c)).toEqual([]);
});

test("personal events within 15 minutes raise overlap, ignore free/cancelled/15-min-away, and resolve only when clear", async () => {
  const c = await office();
  await c.pack("p", 0, 30);
  const start = c.at(3, "10:00");
  const { id } = await firstLesson(await c.bookFor(start));

  // Exactly 15 minutes before (09:00-09:45), 15 minutes after (11:05-12:00), transparent, and cancelled raise nothing.
  c.appointment("gap-before", c.at(3, "09:00"), c.at(3, "09:45"));
  c.appointment("gap-after", c.at(3, "11:05"), c.at(3, "12:00"));
  c.appointment("free-event", c.at(3, "10:10"), c.at(3, "10:40"), { transparency: "transparent" });
  c.appointment("cancelled-event", c.at(3, "10:10"), c.at(3, "10:40"), { status: "cancelled" });
  await watchCalendar(c.f.env);
  expect(await openAttention(c)).toEqual([]);

  // 14 minutes before raises overlap.
  c.f.advance(MINUTE);
  c.appointment("close-before", c.at(3, "09:00"), c.at(3, "09:46"));
  await watchCalendar(c.f.env);
  expect(await openAttention(c)).toMatchObject([{ kind: "overlap", lessonId: id }]);

  // Making it transparent resolves it.
  c.f.advance(MINUTE);
  c.appointment("close-before", c.at(3, "09:00"), c.at(3, "09:46"), {
    transparency: "transparent",
  });
  await watchCalendar(c.f.env);
  expect(await openAttention(c)).toEqual([]);

  // 14 minutes after and a second overlapping event raise overlap once.
  c.f.advance(MINUTE);
  c.appointment("close-after", c.at(3, "11:04"), c.at(3, "12:00"));
  c.appointment("during", c.at(3, "10:15"), c.at(3, "10:30"));
  await watchCalendar(c.f.env);
  await watchCalendar(c.f.env);
  expect(await openAttention(c)).toHaveLength(1);
  expect(await openAttention(c)).toMatchObject([{ kind: "overlap", lessonId: id }]);

  // Deleting only one of the two leaves overlap open.
  c.f.advance(MINUTE);
  c.appointment("close-after", c.at(3, "11:04"), c.at(3, "12:00"), { status: "cancelled" });
  await watchCalendar(c.f.env);
  expect(await openAttention(c)).toMatchObject([{ kind: "overlap", lessonId: id }]);

  // Moving the second event into the past (outside timeMin) resolves overlap.
  c.f.advance(MINUTE);
  c.appointment("during", c.f.env.now() - 2 * HOUR, c.f.env.now() - HOUR);
  await watchCalendar(c.f.env);
  expect(await openAttention(c)).toEqual([]);
});

test("all-day personal events use the calendar's own timezone", async () => {
  const c = await office();
  await c.pack("p", 0, 30);
  c.google.timeZone = "Asia/Taipei";
  // day(3) 00:00-24:00 in Asia/Taipei is day(2)T16:00Z to day(3)T16:00Z.
  const onDay = await firstLesson(await c.bookFor(Date.parse(c.day(2) + "T18:00:00Z")));
  const nextDay = await firstLesson(await c.bookFor(Date.parse(c.day(3) + "T18:00:00Z")));
  c.google.put({
    id: "all-day",
    status: "confirmed",
    start: { date: c.day(3) },
    end: { date: c.day(4) },
  });
  await watchCalendar(c.f.env);
  expect(await openAttention(c)).toMatchObject([{ kind: "overlap", lessonId: onDay.id }]);
  expect(await openAttention(c)).not.toEqual(
    expect.arrayContaining([expect.objectContaining({ lessonId: nextDay.id })]),
  );
});

test("the platform's own writes and open jobs raise nothing", async () => {
  const c = await office();
  await c.pack("p", 0, 30);
  const first = await firstLesson(await c.bookFor(c.at(3, "10:00")));
  await c.moveFor(first.id, c.at(3, "12:00"));
  const second = await firstLesson(await c.bookFor(c.at(4, "10:00")));
  await c.cancelFor(second.id);
  await watchCalendar(c.f.env);
  expect(await openAttention(c)).toEqual([]);

  // A booked lesson with an open move job whose Google event already moved raises nothing.
  const moving = await firstLesson(await c.bookFor(c.at(5, "10:00")));
  const movingEvent = await eventIdOf(c, moving.id);
  c.google.put(event(movingEvent, c.at(5, "12:00")));
  await queueJob(c.f.env, "move-open", {
    kind: "move",
    lessonId: moving.id,
    from: { from: c.at(5, "10:00"), to: c.at(5, "10:00") + LENGTH },
    to: { from: c.at(5, "12:00"), to: c.at(5, "12:00") + LENGTH },
  }).run();

  // A holding lesson whose event exists in Google raises neither mismatch nor overlap.
  const holdingEvent = "eholding1";
  await c.put("hold1", c.at(5, "14:00"), { state: "holding" });
  await c.run("UPDATE lessons SET event_id=? WHERE id='hold1'", holdingEvent);
  c.google.put(event(holdingEvent, c.at(5, "14:00")));

  // A lesson whose series has an open rest job ignores its pending new event for overlap and mismatch.
  await c.put("s1", c.at(6, "10:00"));
  await c.run(
    "UPDATE lessons SET series_id='ser', event_id='oldrep', occurrence_at=starts_at WHERE id='s1'",
  );
  c.google.put(event("oldrep", c.at(6, "10:00"), { status: "cancelled" }));
  const neighbor = await firstLesson(await c.bookFor(c.at(6, "11:10")));
  // New event from rest job overlaps neighbor temporarily while the rest job is open.
  c.google.put(event("newrep", c.at(6, "10:55"), { recurrence: ["RRULE:FREQ=WEEKLY;COUNT=2"] }));
  await queueJob(c.f.env, "rest-open", {
    kind: "rest",
    seriesId: "ser",
    from: c.at(6, "10:00"),
    events: [event("newrep", c.at(6, "10:55"), { recurrence: ["RRULE:FREQ=WEEKLY;COUNT=2"] })],
  }).run();

  await watchCalendar(c.f.env);
  expect(await openAttention(c)).toEqual([]);
  expect(neighbor.state).toBe("booked");
});

test("repeating event instances are matched by event_id and occurrence_at, never series_id", async () => {
  const c = await office();
  const t1 = c.at(3, "10:00");
  const t2 = c.at(10, "10:00");
  const t3 = c.at(17, "10:00");
  c.google.put(event("rep1", t1, { recurrence: ["RRULE:FREQ=WEEKLY;COUNT=2"] }));
  c.google.put(event("rep2", t3, { recurrence: ["RRULE:FREQ=WEEKLY;COUNT=1"] }));
  await c.put("a", t1);
  await c.put("b", t2);
  await c.put("c", t3);
  await c.run(
    "UPDATE lessons SET series_id='same', event_id='rep1', occurrence_at=starts_at WHERE id IN ('a','b')",
  );
  await c.run(
    "UPDATE lessons SET series_id='same', event_id='rep2', occurrence_at=starts_at WHERE id='c'",
  );

  // Moving only instance t1 flags only lesson a.
  c.f.advance(MINUTE);
  c.google.put(
    event(instanceId("rep1", t1), c.at(3, "12:00"), {
      recurringEventId: "rep1",
      originalStartTime: { dateTime: new Date(t1).toISOString(), timeZone: "UTC" },
    }),
  );
  // Deleting instance t3 of rep2 flags only lesson c.
  c.google.put(
    event(instanceId("rep2", t3), t3, {
      status: "cancelled",
      recurringEventId: "rep2",
      originalStartTime: { dateTime: new Date(t3).toISOString(), timeZone: "UTC" },
    }),
  );
  await watchCalendar(c.f.env);
  expect(await openAttention(c)).toMatchObject([
    { kind: "deleted-in-google", lessonId: "c" },
    { kind: "moved-in-google", lessonId: "a" },
  ]);
});

test("an unreachable Google raises calendar-unreachable once and the next success resolves it", async () => {
  const c = await office();
  await c.pack("p", 0, 30);
  const start = c.at(3, "10:00");
  const { id } = await firstLesson(await c.bookFor(start));
  const eventId = await eventIdOf(c, id);

  // Establish initial watch_since.
  const initialNow = c.f.env.now();
  await watchCalendar(c.f.env);
  const firstConn = await connection(c);
  expect(firstConn?.watchSince).toBe(initialNow);

  // Two failures raise calendar-unreachable once and preserve watch_since.
  c.f.advance(15 * MINUTE);
  c.google.failNext({ status: 503 });
  await watchCalendar(c.f.env);
  c.f.advance(15 * MINUTE);
  c.google.failNext({ status: 503 });
  await watchCalendar(c.f.env);
  expect(await openAttention(c)).toEqual([
    {
      kind: "calendar-unreachable",
      lessonId: null,
      details: textWith("reached"),
    },
  ]);
  expect((await connection(c))?.watchSince).toBe(initialNow);

  // A change while unreachable is still caught once Google answers again, and unreachable resolves.
  c.google.put(event(eventId, c.at(3, "11:00")));
  c.f.advance(15 * MINUTE);
  await watchCalendar(c.f.env);
  expect(await openAttention(c)).toMatchObject([{ kind: "moved-in-google", lessonId: id }]);

  // A revoked connection also raises calendar-unreachable and resolves after reconnecting.
  c.google.revoke();
  c.f.advance(15 * MINUTE);
  await watchCalendar(c.f.env);
  expect(await openAttention(c)).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ kind: "calendar-unreachable", lessonId: null }),
    ]),
  );
  await connectCalendar(c.f, c.google);
  c.f.advance(15 * MINUTE);
  await watchCalendar(c.f.env);
  expect(await openAttention(c)).not.toEqual(
    expect.arrayContaining([expect.objectContaining({ kind: "calendar-unreachable" })]),
  );
});

test("an academy with no connected calendar does nothing", async () => {
  const c = await office();
  await c.run("DELETE FROM calendar_connection");
  await watchCalendar(c.f.env);
  expect(await openAttention(c)).toEqual([]);
  expect(watchCalls(c)).toEqual([]);
});

test("runSchedule watches every 15 minutes and backs off 15 minutes on error", async () => {
  const c = await office();
  const initialNow = c.f.env.now();
  c.google.requests.length = 0;

  // First run executes watch immediately.
  await runSchedule(c.f.env, null);
  expect(watchCalls(c)).toHaveLength(1);
  expect(new URL(watchCalls(c)[0]?.url ?? "").searchParams.get("updatedMin")).toBeNull();

  // Within 15 minutes it does not run again.
  c.f.advance(14 * MINUTE);
  await runSchedule(c.f.env, null);
  expect(watchCalls(c)).toHaveLength(1);

  // At 15 minutes it runs again with updatedMin set to the last check start.
  c.f.advance(MINUTE);
  c.google.failNext({ status: 503 });
  await runSchedule(c.f.env, null);
  expect(watchCalls(c)).toHaveLength(2);
  expect(new URL(watchCalls(c)[1]?.url ?? "").searchParams.get("updatedMin")).toBe(
    new Date(initialNow).toISOString(),
  );
  expect(await openAttention(c)).toMatchObject([{ kind: "calendar-unreachable", lessonId: null }]);

  // Backs off for 15 minutes after failure too.
  c.f.advance(14 * MINUTE);
  await runSchedule(c.f.env, null);
  expect(watchCalls(c)).toHaveLength(2);

  c.f.advance(MINUTE);
  await runSchedule(c.f.env, null);
  expect(watchCalls(c)).toHaveLength(3);
  expect(await openAttention(c)).toEqual([]);
});

test("paging reads at most two pages of 100 events per run and continues on the next minute", async () => {
  const c = await office();
  await c.pack("p", 0, 30);
  // Put 249 unrelated events BEFORE booking so the moved lesson event lands on page 3 (Map insertion order).
  for (let i = 0; i < 249; i += 1)
    c.google.put(event("noise-" + i, c.at(20, "08:00") + i * MINUTE));
  const start = c.at(3, "10:00");
  const { id } = await firstLesson(await c.bookFor(start));
  const eventId = await eventIdOf(c, id);

  c.google.requests.length = 0;
  c.google.put(event(eventId, c.at(3, "12:00")));
  c.google.pageSize = 100;
  c.f.advance(MINUTE);
  const scanStart = c.f.env.now();

  // Run 1: reads pages 1 and 2 (100 each), leaves watch_page set and watch_since unset.
  await runSchedule(c.f.env, null);
  const firstRunCalls = watchCalls(c);
  expect(firstRunCalls).toHaveLength(2);
  for (const call of firstRunCalls)
    expect(new URL(call.url).searchParams.get("maxResults")).toBe("100");
  expect(new URL(firstRunCalls[1]?.url ?? "").searchParams.get("pageToken")).toBe("100");
  const midConn = await connection(c);
  expect(midConn?.watchPage).not.toBeNull();
  expect(midConn?.watchSince).toBeNull();

  // An event updated during the multi-page scan is on page 3 (index 250) and also covered by the
  // next fresh scan because watch_since is set to scanStart (Run 1's start).
  c.f.advance(MINUTE);
  const duringScan = c.at(3, "10:00");
  c.appointment("during-scan", duringScan, duringScan + 30 * MINUTE);

  // Run 2 (1 minute later): fails on page 3, raises calendar-unreachable, keeps watch_page.
  c.google.failNext({ status: 503 });
  await runSchedule(c.f.env, null);
  expect(watchCalls(c)).toHaveLength(3);
  expect(await openAttention(c)).toMatchObject([{ kind: "calendar-unreachable", lessonId: null }]);
  expect((await connection(c))?.watchPage).not.toBeNull();

  // Failure on continuation backs off 15 minutes, then resumes page 3 and preserves startedAt.
  c.f.advance(14 * MINUTE);
  await runSchedule(c.f.env, null);
  expect(watchCalls(c)).toHaveLength(3);

  c.f.advance(MINUTE);
  await runSchedule(c.f.env, null);
  expect(watchCalls(c)).toHaveLength(4);
  expect(new URL(watchCalls(c)[3]?.url ?? "").searchParams.get("pageToken")).toBe("200");
  expect(await openAttention(c)).toMatchObject([
    { kind: "moved-in-google", lessonId: id },
    { kind: "overlap", lessonId: id },
  ]);
  const doneConn = await connection(c);
  expect(doneConn?.watchPage).toBeNull();
  expect(doneConn?.watchSince).toBe(scanStart);

  // A run 1 minute later makes no requests.
  c.f.advance(MINUTE);
  await runSchedule(c.f.env, null);
  expect(watchCalls(c)).toHaveLength(4);

  // The next fresh scan 15 minutes later sends updatedMin = scanStart (Run 1's start).
  c.f.advance(14 * MINUTE);
  await runSchedule(c.f.env, null);
  expect(watchCalls(c)).toHaveLength(5);
  expect(new URL(watchCalls(c)[4]?.url ?? "").searchParams.get("updatedMin")).toBe(
    new Date(scanStart).toISOString(),
  );
});

test("stale watch entries for cancelled or past lessons resolve on the next watch run", async () => {
  const c = await office();
  await c.pack("p", 0, 30);
  const { id: cancelledId } = await firstLesson(await c.bookFor(c.at(3, "10:00")));
  const { id: pastId } = await firstLesson(await c.bookFor(c.at(4, "10:00")));
  c.google.put(event(await eventIdOf(c, cancelledId), c.at(3, "11:00")));
  c.google.put(event(await eventIdOf(c, pastId), c.at(4, "11:00")));
  await watchCalendar(c.f.env);
  expect(await openAttention(c)).toHaveLength(2);

  await c.cancelFor(cancelledId);
  await c.until(c.at(4, "11:00"));
  await watchCalendar(c.f.env);
  expect(await openAttention(c)).toEqual([]);
});

test("saving a new Zoom link queues one job per upcoming event with repeating-event lessons sharing it, and saving the same link queues none", async () => {
  const c = await office();
  // Two upcoming lessons sharing one repeating event, one standalone upcoming lesson, one holding lesson,
  // one cancelled lesson, and one past lesson.
  const t1 = c.at(3, "10:00");
  const t2 = c.at(10, "10:00");
  const t3 = c.at(4, "10:00");
  const t4 = c.at(5, "10:00");
  c.google.put(event("rep1", t1, { recurrence: ["RRULE:FREQ=WEEKLY;COUNT=2"] }));
  c.google.put(event("own1", t3));
  await c.put("r1", t1);
  await c.put("r2", t2);
  await c.run(
    "UPDATE lessons SET series_id='ser', event_id='rep1', occurrence_at=starts_at WHERE id IN ('r1','r2')",
  );
  await c.put("single", t3);
  await c.run("UPDATE lessons SET event_id='own1' WHERE id='single'");
  await c.put("hold", t4, { state: "holding" });
  await c.run("UPDATE lessons SET event_id='hold1' WHERE id='hold'");
  await c.put("gone", c.at(6, "10:00"), { state: "cancelled" });
  await c.put("past", c.f.env.now() - 2 * HOUR);

  const zoomJobs = () =>
    c.rows(
      "SELECT kind, lesson_id AS lessonId, payload FROM calendar_jobs WHERE kind='zoom' ORDER BY payload",
    );

  // Saving the same Zoom link queues no job.
  expect(
    (await c.ines("/admin/hours", "PATCH", rulesBody("https://zoom.example.test/ines"))).status,
  ).toBe(200);
  expect(await zoomJobs()).toEqual([]);

  // Saving a different Zoom link queues one job per distinct upcoming event.
  const nextZoom = "https://zoom.example.test/new-room";
  expect((await c.ines("/admin/hours", "PATCH", rulesBody(nextZoom))).status).toBe(200);
  expect(await zoomJobs()).toEqual([
    { kind: "zoom", lessonId: "hold", payload: JSON.stringify({ kind: "zoom", eventId: "hold1" }) },
    {
      kind: "zoom",
      lessonId: "single",
      payload: JSON.stringify({ kind: "zoom", eventId: "own1" }),
    },
    { kind: "zoom", lessonId: "r1", payload: JSON.stringify({ kind: "zoom", eventId: "rep1" }) },
  ]);

  // Saving the new link again queues nothing further.
  expect((await c.ines("/admin/hours", "PATCH", rulesBody(nextZoom))).status).toBe(200);
  expect(await zoomJobs()).toHaveLength(3);

  // Clearing zoomUrl to empty queues jobs too (so events don't keep a dead link).
  expect((await c.ines("/admin/hours", "PATCH", rulesBody(""))).status).toBe(200);
  expect(await zoomJobs()).toHaveLength(6);

  // Set back to nextZoom and confirm running the jobs updates Google without raising watch attention.
  await c.run("DELETE FROM calendar_jobs");
  expect((await c.ines("/admin/hours", "PATCH", rulesBody(nextZoom))).status).toBe(200);
  await c.run("UPDATE lessons SET state='booked' WHERE id='hold'");
  c.google.put(event("hold1", t4));
  await runDueJobs(c.f.env);
  expect(c.google.read("rep1")?.location).toBe(nextZoom);
  expect(c.google.read("own1")?.location).toBe(nextZoom);
  expect(c.google.read("hold1")?.location).toBe(nextZoom);
  await watchCalendar(c.f.env);
  expect(await openAttention(c)).toEqual([]);
});

test("continuation keeps original timeMin/timeMax as events age and clears wedged pageToken or updatedMin on 400/410", async () => {
  const c = await office();
  await c.pack("p", 0, 30);
  // Seed an event that ends right at now so it ages past now - GAP_MS after a 20-minute backoff.
  const agingStart = c.f.env.now() - 45 * MINUTE;
  c.google.put(event("aging", agingStart));
  for (let i = 0; i < 199; i += 1)
    c.google.put(event("noise-" + i, c.at(20, "08:00") + i * MINUTE));
  const { id } = await firstLesson(await c.bookFor(c.at(3, "10:00")));
  const movedEventId = await eventIdOf(c, id);
  c.google.put(event(movedEventId, c.at(3, "12:00")));
  c.google.requests.length = 0;
  c.google.pageSize = 100;

  // Run 1 reads pages 1 and 2 (200 events) and saves watch_page with the original timeMin/timeMax.
  await runSchedule(c.f.env, null);
  const page1 = new URL(watchCalls(c)[0]?.url ?? "").searchParams;
  const [savedMin, savedMax] = [page1.get("timeMin"), page1.get("timeMax")];
  expect(savedMin).not.toBeNull();
  expect(savedMax).not.toBeNull();
  expect((await connection(c))?.watchPage).not.toBeNull();

  // Fail page 3 with 503, then advance 20 minutes so "aging" is now older than now - GAP_MS.
  c.google.failNext({ status: 503 });
  c.f.advance(MINUTE);
  await runSchedule(c.f.env, null);
  expect((await connection(c))?.watchPage).not.toBeNull();

  c.f.advance(20 * MINUTE);
  await runSchedule(c.f.env, null);
  const page3Call = watchCalls(c).at(-1);
  const page3 = new URL(page3Call?.url ?? "").searchParams;
  expect(page3.get("pageToken")).toBe("200");
  expect(page3.get("timeMin")).toBe(savedMin);
  expect(page3.get("timeMax")).toBe(savedMax);
  // Because timeMin stayed fixed, offset 200 did not shift past movedEventId.
  expect(await openAttention(c)).toMatchObject([{ kind: "moved-in-google", lessonId: id }]);
  expect((await connection(c))?.watchPage).toBeNull();

  // A 400 on a continuation page clears watch_page while keeping watch_since.
  const establishedSince = (await connection(c))?.watchSince;
  expect(establishedSince).not.toBeNull();
  const rangeNow = { from: c.f.env.now(), to: c.f.env.now() + HOUR };
  await c.run(
    "UPDATE calendar_connection SET checked_at=0, watch_page=? WHERE id=1",
    JSON.stringify({ token: "stale", startedAt: c.f.env.now(), ...rangeNow }),
  );
  c.google.failNext({ status: 400, reason: "invalid" });
  await watchCalendar(c.f.env);
  const after400 = await connection(c);
  expect(after400?.watchPage).toBeNull();
  expect(after400?.watchSince).toBe(establishedSince);

  // Next run restarts cleanly from watch_since without the stale token and clears calendar-unreachable.
  const callsBeforeRestart = watchCalls(c).length;
  await watchCalendar(c.f.env);
  expect(
    new URL(watchCalls(c)[callsBeforeRestart]?.url ?? "").searchParams.get("pageToken"),
  ).toBeNull();
  expect(await openAttention(c)).toMatchObject([{ kind: "moved-in-google", lessonId: id }]);

  // A 410 on a fresh scan with watch_since clears watch_since so an expired updatedMin recovers.
  c.google.failNext({ status: 410, reason: "updatedMinTooLongAgo" });
  await watchCalendar(c.f.env);
  const after410 = await connection(c);
  expect(after410?.watchPage).toBeNull();
  expect(after410?.watchSince).toBeNull();

  await watchCalendar(c.f.env);
  expect(new URL(watchCalls(c).at(-1)?.url ?? "").searchParams.get("updatedMin")).toBeNull();
  expect((await connection(c))?.watchSince).not.toBeNull();
});

test("runSchedule caps combined watch and job requests within 50 and rotates open overlaps fairly", async () => {
  const c = await office();
  // Create 12 booked lessons spaced apart, each with an open overlap row.
  const lessonIds: string[] = [];
  for (let i = 0; i < 12; i += 1) {
    const lessonId = "ov-" + i;
    const start = c.at(3 + i, "10:00");
    // oxlint-disable-next-line no-await-in-loop -- they are created in this order
    await c.put(lessonId, start);
    lessonIds.push(lessonId);
    // Keep 0..10 overlapping in Google; omit the personal event for ov-11 so it should resolve.
    if (i < 11) c.appointment("pers-" + i, start, start + 30 * MINUTE);
    // oxlint-disable-next-line no-await-in-loop -- they are created in this order
    await c.run(
      "INSERT INTO attention (id,kind,lesson_id,details,seen_at) VALUES (?,'overlap',?,'overlap',?)",
      "att-" + i,
      lessonId,
      c.f.env.now() - (100 - i) * MINUTE,
    );
  }
  // Seed 249 events so watch reads 2 changedSince pages on Run 1.
  for (let i = 0; i < 249; i += 1)
    c.google.put(event("noise-" + i, c.at(25, "08:00") + i * MINUTE));

  // Establish watch_since before Run 1 so Run 1 uses incremental mode and re-checks open overlaps.
  const prior = c.f.env.now() - 20 * MINUTE;
  await c.run(
    "UPDATE calendar_connection SET watch_since=?, checked_at=? WHERE id=1",
    prior,
    prior,
  );

  // Queue two large create jobs (24 + 12 = 36 events) so runDueJobs hits its remaining budget cap.
  const seedBulk = async (jobId: string, prefix: string, count: number, startDay: number) => {
    const ids = Array.from({ length: count }, (_, i) => prefix + i);
    for (const [i, id] of ids.entries()) {
      // oxlint-disable-next-line no-await-in-loop -- they are created in this order
      await c.put(id, c.at(startDay + i, "10:00"), { state: "holding" });
      // oxlint-disable-next-line no-await-in-loop -- they are created in this order
      await c.run("UPDATE lessons SET event_id=? WHERE id=?", "e-" + id, id);
    }
    await queueJob(c.f.env, jobId, {
      kind: "create",
      seriesId: null,
      lessonIds: ids,
      events: ids.map((id, i) => event("e-" + id, c.at(startDay + i, "10:00"))),
    }).run();
  };
  await seedBulk("bulk-1", "bulk-a-", 24, 40);
  await seedBulk("bulk-2", "bulk-b-", 12, 70);

  c.google.requests.length = 0;
  c.google.pageSize = 100;
  await runSchedule(c.f.env, null);
  expect(c.google.requests.length).toBeLessThanOrEqual(40);
  expect(watchCalls(c)).toHaveLength(2);
  // Confirm the budget actually paused the second job instead of finishing all 36 creates.
  expect(
    await c.f.db.prepare("SELECT count(*) AS n FROM calendar_jobs WHERE state<>'done'").first("n"),
  ).toBeGreaterThan(0);

  // Clear pending job requests so subsequent ticks measure rotation cleanly.
  await c.run("DELETE FROM calendar_jobs");

  // Run 2 (1 min later): finishes page 3 and checks the next batch of open overlaps.
  c.f.advance(MINUTE);
  c.google.requests.length = 0;
  await runSchedule(c.f.env, null);
  expect(c.google.requests.length).toBeLessThanOrEqual(8);
  expect((await connection(c))?.watchPage).toBeNull();

  // Run 3 (15 min later): ov-11 rotates to the front and resolves automatically.
  c.f.advance(15 * MINUTE);
  await runSchedule(c.f.env, null);
  const remaining = (await openAttention(c))
    .filter((row) => row.kind === "overlap")
    .map((row) => row.lessonId);
  expect(remaining).not.toContain("ov-11");
  expect(remaining).toHaveLength(11);
  expect(lessonIds.slice(0, 11).every((id) => remaining.includes(id))).toBe(true);
});

test("malformed all-day end.date and bad personal event times never crash or raise calendar-unreachable", async () => {
  const c = await office();
  const t1 = c.at(3, "10:00");
  const t2 = c.at(4, "10:00");
  const t3 = c.at(5, "10:00");
  await c.put("l1", t1);
  await c.put("l2", t2);
  await c.put("l3", t3);
  const initial = c.f.env.now();

  const previousFetch = globalThis.fetch;
  let mode: "changed" | "overlap" = "changed";
  vi.stubGlobal("fetch", (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    if (url.pathname.endsWith("/events") && request.method === "GET") {
      if (mode === "changed" && url.searchParams.get("showDeleted") === "true") {
        return Promise.resolve(
          Response.json({
            timeZone: "UTC",
            items: [
              {
                id: "eventl1",
                status: "confirmed",
                start: { date: c.day(3) },
                end: { date: "not-a-date" },
              },
              {
                id: "bad-personal",
                status: "confirmed",
                start: { dateTime: "not-a-date" },
                end: { dateTime: "not-a-date" },
              },
              {
                id: "bad-all-day-1",
                status: "confirmed",
                start: { date: "not-a-date" },
                end: { date: "2027-01-06" },
              },
              {
                id: "bad-all-day-2",
                status: "confirmed",
                start: { date: "2027-02-30" },
                end: { date: "2027-03-01" },
              },
              {
                id: "eventl2",
                status: "cancelled",
                start: { dateTime: new Date(t2).toISOString() },
                end: { dateTime: new Date(t2 + LENGTH).toISOString() },
              },
              {
                id: "valid-personal",
                status: "confirmed",
                start: { dateTime: new Date(t3 + 10 * MINUTE).toISOString() },
                end: { dateTime: new Date(t3 + 30 * MINUTE).toISOString() },
              },
            ],
          }),
        );
      }
      if (mode === "overlap" && url.searchParams.get("showDeleted") === null) {
        return Promise.resolve(
          Response.json({
            timeZone: "UTC",
            items: [
              {
                id: "bad-personal-2",
                status: "confirmed",
                start: { dateTime: "not-a-date" },
                end: { dateTime: "not-a-date" },
              },
              {
                id: "bad-all-day-3",
                status: "confirmed",
                start: { date: "not-a-date" },
                end: { date: "2027-01-06" },
              },
              {
                id: "bad-all-day-4",
                status: "confirmed",
                start: { date: "2027-02-30" },
                end: { date: "2027-03-01" },
              },
              {
                id: "valid-personal",
                status: "confirmed",
                start: { dateTime: new Date(t3 + 10 * MINUTE).toISOString() },
                end: { dateTime: new Date(t3 + 30 * MINUTE).toISOString() },
              },
            ],
          }),
        );
      }
      return Promise.resolve(Response.json({ timeZone: "UTC", items: [] }));
    }
    return previousFetch(input, init);
  });
  onTestFinished(() => {
    vi.stubGlobal("fetch", previousFetch);
  });

  await watchCalendar(c.f.env);
  expect(await openAttention(c)).toEqual([
    {
      kind: "deleted-in-google",
      lessonId: "l2",
      details: "This lesson was deleted in Google Calendar.",
    },
    {
      kind: "moved-in-google",
      lessonId: "l1",
      details: "Google Calendar shows a different time for this lesson.",
    },
    {
      kind: "overlap",
      lessonId: "l3",
      details: textWith(new Date(t3 + 10 * MINUTE).toISOString()),
    },
  ]);
  const conn = await connection(c);
  expect(conn?.checkedAt).toBe(initial);
  expect(conn?.watchSince).toBe(initial);

  // Also verify a malformed event inside stillOverlaps keeps the valid overlap open without crashing
  // or raising calendar-unreachable.
  mode = "overlap";
  c.f.advance(15 * MINUTE);
  await watchCalendar(c.f.env);
  const kinds = (await openAttention(c)).map((row) => row.kind);
  expect(kinds).not.toContain("calendar-unreachable");
  expect(kinds).toContain("overlap");
});

test("corrupt stored watch page and pending rest job payload recover without logging raw values", async () => {
  const c = await office();
  const { entries, written } = captureLogs();
  const marker = "watch-secret-marker";
  await c.run(
    "UPDATE calendar_connection SET watch_page=? WHERE id=1",
    JSON.stringify({ token: marker, startedAt: 1, from: 10, to: 5 }),
  );
  await c.run(
    `INSERT INTO calendar_jobs (id,kind,series_id,payload,state,next_attempt,deadline,created_at)
     VALUES ('bad-rest','rest','ser',?,'queued',0,0,0)`,
    JSON.stringify({ kind: "rest", seriesId: marker, from: 0, events: "nope" }),
  );
  c.google.requests.length = 0;

  await watchCalendar(c.f.env);
  expect(new URL(watchCalls(c)[0]?.url ?? "").searchParams.get("pageToken")).toBeNull();
  expect(await openAttention(c)).toEqual([]);
  expect((await connection(c))?.watchPage).toBeNull();
  expect(entries()).toMatchObject([
    { operation: "CalendarWatch.readRestJob", failure: "Validation" },
    { operation: "CalendarWatch.readPage", failure: "Validation" },
  ]);
  expect(written()).not.toContain(marker);
});
