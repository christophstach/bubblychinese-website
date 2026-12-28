import type { Range } from "@bubblychinese/contracts";
import { eq } from "drizzle-orm";
import { expect, onTestFinished, test, vi } from "vitest";
import type { Write } from "../src/batch";
import { instanceId } from "../src/calendar/events";
import type { GoogleEvent } from "../src/calendar/google";
import { queueJob, runDueJobs, runJob, type Job } from "../src/calendar/jobs";
import { openDb } from "../src/db";
import { runSchedule } from "../src/index";
import { creditEntry } from "../src/packages";
import { lessons, slots } from "../src/schema/lessons";
import { packages as packagesTable } from "../src/schema/orders";
import { fixture } from "./fixture";
import { connectCalendar, googleCalendar } from "./google";
import { captureLogs } from "./logs";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const WEEK = 7 * DAY;
const NOW = Date.parse("2027-01-04T12:00:00Z");
// A Tuesday, 10:00 in Berlin.
const TUESDAY = Date.parse("2027-01-12T09:00:00Z");
const LENGTH = 50 * MINUTE;
const DOWN = { status: 503 };
const NO = { status: 403, reason: "forbidden" };

const at = (startsAt: number): Range => ({ from: startsAt, to: startsAt + LENGTH });
const event = (id: string, startsAt: number, change: Partial<GoogleEvent> = {}): GoogleEvent => ({
  id,
  summary: "Lesson",
  start: { dateTime: new Date(startsAt).toISOString(), timeZone: "Europe/Berlin" },
  end: { dateTime: new Date(startsAt + LENGTH).toISOString(), timeZone: "Europe/Berlin" },
  ...change,
});
const weekly = (id: string, startsAt: number, count: number) =>
  event(id, startsAt, { recurrence: ["RRULE:FREQ=WEEKLY;BYDAY=TU;COUNT=" + count] });

const rules = (zoomUrl: string) =>
  JSON.stringify({
    weekly: [[], [], [], [], [], [], []],
    exceptions: [],
    noticeHours: 24,
    weeksAhead: 16,
    cutoffHours: 24,
    zoomUrl,
  });

async function calendar({ connected = true } = {}) {
  const f = await fixture(NOW);
  onTestFinished(f.dispose);
  const google = googleCalendar(f.env.now);
  const logs = captureLogs();
  await f.seedStudent("s");
  const db = openDb(f.db);
  await db.batch([
    db.insert(packagesTable).values({
      id: "p",
      studentId: "s",
      startsOn: "2027-01-01",
      lastDay: "2027-12-31",
      expiresAt: NOW + 300 * DAY,
      createdAt: 0,
    }),
    creditEntry(f.env, { packageId: "p", kind: "grant", lessons: 30, reason: "", actor: "ines" }),
  ]);
  if (connected) await connectCalendar(f, google);
  const share = (zoomUrl: string) =>
    f.db
      .prepare(
        "INSERT INTO settings (key,value) VALUES ('booking',?1) ON CONFLICT DO UPDATE SET value=?1",
      )
      .bind(rules(zoomUrl))
      .run();
  await share("https://zoom.example.test/j/1");

  const holdSlot = (id: string, time: Range, seriesId: string | null, changeId: string | null) =>
    db.insert(slots).values({
      lessonId: id,
      seriesId,
      startsAt: time.from,
      endsAt: time.to,
      changeId,
    });
  // What the booking code writes together with a job.
  const lesson = (
    id: string,
    startsAt: number,
    {
      eventId = "e" + id,
      occurrenceAt = null,
      seriesId = null,
      state = "holding",
    }: {
      eventId?: string;
      occurrenceAt?: number | null;
      seriesId?: string | null;
      state?: "holding" | "booked" | "cancelled" | "failed";
    } = {},
  ): [Write, ...Write[]] => [
    db.insert(lessons).values({
      id,
      kind: "lesson",
      studentId: "s",
      startsAt,
      endsAt: startsAt + LENGTH,
      timezone: "Europe/Berlin",
      cutoffHours: 24,
      seriesId,
      packageId: "p",
      eventId,
      occurrenceAt,
      state,
      createdAt: 0,
    }),
    holdSlot(id, at(startsAt), seriesId, null),
    creditEntry(f.env, {
      packageId: "p",
      kind: "reserve",
      lessons: -1,
      reason: "",
      actor: "s",
      lessonId: id,
    }),
  ];
  const queue = (id: string, job: Job, before: Write[] = []) => {
    const jobWrite = queueJob(f.env, id, job);
    const [first, ...more] = before;
    return first ? db.batch([first, ...more, jobWrite]) : db.batch([jobWrite]);
  };
  const rows = async (sql: string) => (await f.db.prepare(sql).all()).results;
  return {
    f,
    google,
    logs,
    // Changes the link that bookings without a room of their own use.
    share,
    lesson,
    holdSlot,
    queue,
    rows,
    // Queues the booking of single lessons, each with its own event.
    book: (starts: Record<string, number>, job = "job") =>
      queue(
        job,
        {
          kind: "create",
          seriesId: null,
          lessonIds: Object.keys(starts),
          events: Object.entries(starts).map(([id, startsAt]) => event("e" + id, startsAt)),
        },
        Object.entries(starts).flatMap(([id, startsAt]) => lesson(id, startsAt)),
      ),
    states: async (): Promise<unknown> =>
      Object.fromEntries(
        (await rows("SELECT id,state FROM lessons")).map(({ id, state }) => [id, state]),
      ),
    slots: async () =>
      (await rows("SELECT lesson_id,starts_at FROM slots ORDER BY starts_at")).map((slot) => [
        slot.lesson_id,
        slot.starts_at,
      ]),
    balance: () => f.db.prepare("SELECT sum(lessons) AS n FROM credit_entries").first("n"),
    job: (id = "job") =>
      f.db.prepare("SELECT state,retries FROM calendar_jobs WHERE id=?").bind(id).first(),
    concerns: async () =>
      (await rows("SELECT kind,lesson_id FROM attention WHERE resolved_at IS NULL")).map((row) => [
        row.kind,
        row.lesson_id,
      ]),
    // The calls about events, without those for access.
    calls: () =>
      google.requests
        .filter(({ url }) => url.includes("/events"))
        .map(({ method, url }) =>
          [method, new URL(url).pathname.split("/events/")[1]].join(" ").trim(),
        ),
    minutes: async (count: number) => {
      f.advance(count * MINUTE);
      await runDueJobs(f.env);
    },
  };
}

test("a booking counts once Google has its event", async () => {
  const c = await calendar();
  await c.book({ a: TUESDAY });
  expect(await c.states()).toEqual({ a: "holding" });
  expect(await runJob(c.f.env, "job")).toBe("done");
  expect(await c.states()).toEqual({ a: "booked" });
  expect(c.google.read("ea")).toMatchObject(event("ea", TUESDAY));
  expect(await c.slots()).toEqual([["a", TUESDAY]]);
  expect(await c.balance()).toBe(29);
  // Nobody needs its content any more, and it can hold a visitor's link.
  expect(await c.rows("SELECT payload FROM calendar_jobs")).toEqual([{ payload: "{}" }]);
  // A repeated request gets the same answer and writes nothing.
  expect(await runJob(c.f.env, "job")).toBe("done");
  expect(c.calls()).toEqual(["POST"]);
});

test("after an unclear answer the event is looked up before writing again", async () => {
  const c = await calendar();
  await c.book({ a: TUESDAY });
  c.google.failNext("lost-after");
  expect(await runJob(c.f.env, "job")).toBe("waiting");
  expect(await c.states()).toEqual({ a: "holding" });
  await c.minutes(1);
  expect(await c.states()).toEqual({ a: "booked" });
  expect(c.calls()).toEqual(["POST", "GET ea"]);

  await c.book({ b: TUESDAY + DAY }, "second");
  c.google.failNext("lost-before");
  expect(await runJob(c.f.env, "second")).toBe("waiting");
  c.google.requests.length = 0;
  await c.minutes(1);
  expect(await c.states()).toEqual({ a: "booked", b: "booked" });
  expect(c.calls()).toEqual(["GET eb", "POST"]);
});

test("a refusal after an unclear answer proves nothing", async () => {
  const c = await calendar();
  await c.book({ a: TUESDAY });
  c.google.failNext("lost-after");
  await runJob(c.f.env, "job");
  c.google.failNext(NO);
  await c.minutes(1);
  expect(await c.states()).toEqual({ a: "holding" });
  expect(await c.slots()).toHaveLength(1);
  await c.minutes(2);
  expect(await c.states()).toEqual({ a: "booked" });
});

test("a refused second event removes the first one and releases everything", async () => {
  const c = await calendar();
  await c.book({ a: TUESDAY, b: TUESDAY + DAY });
  await c.f.db
    .prepare("INSERT INTO introductions (email_key,kind,lesson_id) VALUES ('x','trial','a')")
    .run();
  c.google.failNext("none");
  c.google.failNext(NO);
  expect(await runJob(c.f.env, "job")).toBe("failed");
  expect(c.google.read("ea")).toMatchObject({ status: "cancelled" });
  expect(c.google.read("eb")).toBeUndefined();
  expect(await c.states()).toEqual({ a: "failed", b: "failed" });
  expect(await c.slots()).toEqual([]);
  expect(await c.balance()).toBe(30);
  expect(await c.job()).toMatchObject({ state: "failed" });
  expect(await c.concerns()).toEqual([["failed-booking", "a"]]);
  // The visitor may try again.
  expect(await c.rows("SELECT * FROM introductions")).toEqual([]);
  expect(await runJob(c.f.env, "job")).toBe("failed");
});

test("while the first event can't be removed, nothing is released", async () => {
  const c = await calendar();
  await c.book({ a: TUESDAY, b: TUESDAY + DAY });
  c.google.failNext("none");
  c.google.failNext(NO);
  c.google.failNext("lost-after");
  expect(await runJob(c.f.env, "job")).toBe("waiting");
  expect(await c.slots()).toHaveLength(2);
  await c.minutes(1);
  expect(await c.states()).toEqual({ a: "failed", b: "failed" });
  expect(await c.balance()).toBe(30);
  expect(c.google.read("eb")).toBeUndefined();
});

test("a lesson that was given back already isn't given back twice", async () => {
  const c = await calendar();
  await c.book({ a: TUESDAY });
  await creditEntry(c.f.env, {
    packageId: "p",
    kind: "release",
    lessons: 1,
    reason: "",
    actor: "ines",
    lessonId: "a",
  }).run();
  c.google.failNext(NO);
  expect(await runJob(c.f.env, "job")).toBe("failed");
  expect(await c.balance()).toBe(30);
});

test("the ID of a deleted event doesn't count as booked", async () => {
  const c = await calendar();
  c.google.put(event("ea", TUESDAY, { status: "cancelled" }));
  await c.book({ a: TUESDAY });
  expect(await runJob(c.f.env, "job")).toBe("failed");
  expect(await c.states()).toEqual({ a: "failed" });
});

test("two runs at once write one event", async () => {
  const c = await calendar();
  await c.book({ a: TUESDAY });
  const results = await Promise.all([
    runJob(c.f.env, "job"),
    runJob(c.f.env, "job"),
    runDueJobs(c.f.env),
  ]);
  expect(results).toContain("done");
  expect(c.calls()).toEqual(["POST"]);
  expect(await c.states()).toEqual({ a: "booked" });
});

test("a run that died is taken over, and its late result is ignored", async () => {
  const c = await calendar();
  await c.book({ a: TUESDAY });
  const answered = globalThis.fetch;
  onTestFinished(() => {
    vi.stubGlobal("fetch", answered);
  });
  // The first run is so slow that another one takes over and finishes before it hears back.
  let slow = true;
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const response = await answered(input, init);
    if (slow && init?.method === "POST" && new Request(input).url.includes("/events")) {
      slow = false;
      await runDueJobs(c.f.env);
      expect(await c.states()).toEqual({ a: "holding" });
      await c.minutes(2);
      expect(await c.states()).toEqual({ a: "booked" });
      return Response.json({}, { status: 403 });
    }
    return response;
  });
  expect(await runJob(c.f.env, "job")).toBe("done");
  expect(await c.states()).toEqual({ a: "booked" });
  expect(await c.balance()).toBe(29);
  expect(await c.concerns()).toEqual([]);
  expect(await c.job()).toEqual({ state: "done", retries: 0 });
});

test("a superseded run attempting to save progress leaves the active winner's lease unchanged", async () => {
  const c = await calendar();
  await c.book({ a: TUESDAY, b: TUESDAY + DAY });
  const answered = globalThis.fetch;
  onTestFinished(() => {
    vi.stubGlobal("fetch", answered);
  });
  let posts = 0;
  const winnerPayload = JSON.stringify({
    kind: "create",
    seriesId: null,
    lessonIds: ["a", "b"],
    events: [event("ea", TUESDAY), event("eb", TUESDAY + DAY)],
    progress: { step: "sent", landedBy: NOW + 99 * MINUTE, live: ["ea"], undo: null, ended: [] },
  });
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const response = await answered(input, init);
    if (init?.method === "POST" && new Request(input).url.includes("/events")) {
      posts += 1;
      if (posts === 2) {
        c.f.advance(3 * MINUTE);
        await c.f.db
          .prepare(
            "UPDATE calendar_jobs SET lease_id='winner',lease_until=?,payload=? WHERE id='job'",
          )
          .bind(c.f.env.now() + 2 * MINUTE, winnerPayload)
          .run();
        return Response.json({}, { status: 403 });
      }
    }
    return response;
  });
  expect(await runJob(c.f.env, "job")).toBe("waiting");
  expect(
    await c.f.db
      .prepare(
        "SELECT state,lease_id AS leaseId,lease_until AS leaseUntil,payload FROM calendar_jobs WHERE id='job'",
      )
      .first(),
  ).toEqual({
    state: "queued",
    leaseId: "winner",
    leaseUntil: c.f.env.now() + 2 * MINUTE,
    payload: winnerPayload,
  });
  expect(await c.states()).toEqual({ a: "holding", b: "holding" });
});

test("a write is tried again after 1, 2, 4 and 7 minutes and given up after 15", async () => {
  const c = await calendar();
  await c.book({ a: TUESDAY });
  c.google.failNext(DOWN);
  await runJob(c.f.env, "job");
  for (const minutes of [1, 2, 4, 7]) {
    c.google.requests.length = 0;
    c.f.advance(minutes * MINUTE - 1);
    // oxlint-disable-next-line no-await-in-loop -- the clock moves between runs, so they must stay in order
    await runDueJobs(c.f.env);
    expect(c.calls()).toEqual([]);
    c.f.advance(1);
    c.google.failNext("none");
    c.google.failNext(DOWN);
    // oxlint-disable-next-line no-await-in-loop -- the clock moves between runs
    await runDueJobs(c.f.env);
    expect(c.calls()).toEqual(["GET ea", "POST"]);
  }
  expect(await c.states()).toEqual({ a: "holding" });
  c.google.requests.length = 0;
  // The last write was just sent and could still arrive.
  await c.minutes(1);
  expect(c.calls()).toEqual([]);
  await c.minutes(1);
  // By now a new event would come too late. Google only has to say that there is none.
  expect(c.calls()).toEqual(["GET ea"]);
  expect(await c.states()).toEqual({ a: "failed" });
  expect(await c.slots()).toEqual([]);
  expect(await c.balance()).toBe(30);
  expect(await c.concerns()).toEqual([["failed-booking", "a"]]);
});

test("a booking that reaches Google late still counts", async () => {
  const c = await calendar();
  await c.book({ a: NOW + 2 * MINUTE });
  c.f.advance(MINUTE);
  c.google.failNext("lost-late");
  await runJob(c.f.env, "job");
  // The lesson starts, but the event may still be on its way.
  await c.minutes(1);
  expect(await c.states()).toEqual({ a: "holding" });
  c.google.land();
  await c.minutes(1);
  expect(await c.states()).toEqual({ a: "booked" });
  expect(await c.concerns()).toEqual([]);
});

test("a refused repetition waits for the first write, which can be late", async () => {
  const c = await calendar();
  await c.book({ a: TUESDAY });
  c.google.failNext("lost-late");
  await runJob(c.f.env, "job");
  c.google.failNext("none");
  c.google.failNext(NO);
  await c.minutes(1);
  expect(await c.states()).toEqual({ a: "holding" });
  c.google.land();
  await c.minutes(1);
  expect(await c.states()).toEqual({ a: "booked" });
});

test("while a later event may be on its way, a failed booking isn't released", async () => {
  const c = await calendar();
  await c.book({ a: TUESDAY, b: TUESDAY + DAY });
  c.google.failNext("lost-after");
  await runJob(c.f.env, "job");
  c.google.put(event("ea", TUESDAY, { status: "cancelled" }));
  await c.minutes(1);
  expect(await c.states()).toEqual({ a: "holding", b: "holding" });
  await c.minutes(1);
  expect(await c.states()).toEqual({ a: "failed", b: "failed" });
});

test("retries end when the lesson starts, if that is sooner", async () => {
  const c = await calendar();
  await c.book({ a: NOW + 5 * MINUTE });
  c.google.failNext(DOWN);
  await runJob(c.f.env, "job");
  c.google.failNext("none");
  c.google.failNext(DOWN);
  await c.minutes(1);
  c.google.failNext("none");
  c.google.failNext(DOWN);
  await c.minutes(2);
  expect(await c.states()).toEqual({ a: "holding" });
  await c.minutes(2);
  expect(await c.states()).toEqual({ a: "failed" });
});

// Leaves a booking that Google may or may not have.
async function unclear(first: "lost-before" | "lost-after") {
  const c = await calendar();
  await c.book({ a: TUESDAY });
  c.google.failNext(first);
  await runJob(c.f.env, "job");
  c.google.failNext(DOWN);
  await c.minutes(15);
  expect(await c.job()).toMatchObject({ state: "unclear" });
  expect(await c.states()).toEqual({ a: "holding" });
  expect(await c.slots()).toHaveLength(1);
  expect(await c.balance()).toBe(29);
  expect(await c.concerns()).toEqual([["unclear-event", "a"]]);
  expect(await runJob(c.f.env, "job")).toBe("waiting");
  c.google.requests.length = 0;
  await c.minutes(14);
  expect(c.calls()).toEqual([]);
  return c;
}

test("a booking that can't be checked keeps its time until Google answers", async () => {
  const c = await unclear("lost-after");
  // Another check without an answer adds no second entry.
  c.google.failNext(DOWN);
  await c.minutes(1);
  expect(await c.concerns()).toHaveLength(1);
  await c.minutes(15);
  expect(await c.states()).toEqual({ a: "booked" });
  expect(await c.job()).toMatchObject({ state: "done" });
  expect(await c.concerns()).toEqual([]);
});

test("an unclear booking that Google doesn't have is released later", async () => {
  const c = await unclear("lost-before");
  await c.minutes(1);
  expect(await c.states()).toEqual({ a: "failed" });
  expect(await c.balance()).toBe(30);
  expect(await c.concerns()).toEqual([["failed-booking", "a"]]);
  expect(c.google.read("ea")).toBeUndefined();
});

test("without a connection a booking waits, then is released", async () => {
  const c = await calendar({ connected: false });
  await c.book({ a: TUESDAY });
  expect(await runJob(c.f.env, "job")).toBe("waiting");
  await c.minutes(14);
  expect(await c.states()).toEqual({ a: "holding" });
  await c.minutes(1);
  expect(await c.states()).toEqual({ a: "failed" });
  expect(await c.balance()).toBe(30);
});

test.each(["ended", "out of reach"])(
  "a booking that was never sent is released when access is %s",
  async (access) => {
    const c = await calendar();
    if (access === "ended") c.google.revoke();
    await c.book({ a: TUESDAY });
    c.google.failNext(DOWN, "token");
    expect(await runJob(c.f.env, "job")).toBe("waiting");
    c.google.failNext(DOWN, "token");
    await c.minutes(1);
    await c.minutes(14);
    expect(await c.states()).toEqual({ a: "failed" });
    expect(c.calls()).toEqual([]);
  },
);

test("a sent booking stays unclear when the connection ends", async () => {
  const c = await calendar();
  await c.book({ a: TUESDAY });
  c.google.failNext("lost-after");
  await runJob(c.f.env, "job");
  c.google.revoke();
  await c.minutes(1);
  await c.minutes(14);
  expect(await c.job()).toMatchObject({ state: "unclear" });
  expect(await c.states()).toEqual({ a: "holding" });
  await connectCalendar(c.f, c.google);
  await c.minutes(15);
  expect(await c.states()).toEqual({ a: "booked" });
});

// A booked lesson with its event, about to move two hours later.
async function moving() {
  const c = await calendar();
  const later = TUESDAY + 2 * HOUR;
  c.google.put(event("ea", TUESDAY));
  await openDb(c.f.db).batch(c.lesson("a", TUESDAY, { state: "booked" }));
  await c.queue("job", { kind: "move", lessonId: "a", from: at(TUESDAY), to: at(later) }, [
    c.holdSlot("a", at(later), null, null),
  ]);
  return {
    ...c,
    later,
    startsAt: () => c.f.db.prepare("SELECT starts_at FROM lessons").first("starts_at"),
  };
}

test("a move holds both times until Google has the new one", async () => {
  const c = await moving();
  c.google.failNext("none");
  c.google.failNext("lost-after");
  expect(await runJob(c.f.env, "job")).toBe("waiting");
  expect(await c.slots()).toEqual([
    ["a", TUESDAY],
    ["a", c.later],
  ]);
  expect(await c.startsAt()).toBe(TUESDAY);
  await c.minutes(1);
  expect(await c.slots()).toEqual([["a", c.later]]);
  expect(await c.startsAt()).toBe(c.later);
  expect(await c.states()).toEqual({ a: "booked" });
  // The guest hears about the move once.
  expect(c.calls()).toEqual(["GET ea", "PATCH ea", "GET ea"]);
  expect(c.google.read("ea")).toMatchObject(event("ea", c.later));
});

test("a refused move keeps the old time", async () => {
  const c = await moving();
  c.google.failNext("none");
  c.google.failNext(NO);
  expect(await runJob(c.f.env, "job")).toBe("failed");
  expect(await c.slots()).toEqual([["a", TUESDAY]]);
  expect(await c.startsAt()).toBe(TUESDAY);
  expect(await c.states()).toEqual({ a: "booked" });
  expect(await c.balance()).toBe(29);
  expect(await c.concerns()).toEqual([["failed-move", "a"]]);
});

// A move to a day that package p doesn't cover. If q does, the lesson is reserved in both.
async function changingPackage(to: "q" | null = "q") {
  const c = await calendar();
  const later = TUESDAY + 2 * HOUR;
  c.google.put(event("ea", TUESDAY));
  const db = openDb(c.f.db);
  await db.batch([
    ...c.lesson("a", TUESDAY, { state: "booked" }),
    db.insert(packagesTable).values({
      id: "q",
      studentId: "s",
      startsOn: "2027-01-01",
      lastDay: "2027-12-31",
      expiresAt: NOW + 300 * DAY,
      createdAt: 0,
    }),
    creditEntry(c.f.env, { packageId: "q", kind: "grant", lessons: 3, reason: "", actor: "ines" }),
  ]);
  const packages = { from: "p", to };
  await c.queue(
    "job",
    { kind: "move", lessonId: "a", from: at(TUESDAY), to: at(later), packages },
    [
      c.holdSlot("a", at(later), null, null),
      ...(to === null
        ? []
        : [
            creditEntry(c.f.env, {
              packageId: to,
              kind: "reserve",
              lessons: -1,
              reason: "",
              actor: "s",
              lessonId: "a",
            }),
          ]),
    ],
  );
  return {
    ...c,
    held: async () => [
      ...(await c.rows("SELECT package_id FROM lessons")).map((row) => row.package_id),
      ...(
        await c.rows("SELECT sum(lessons) AS n FROM credit_entries GROUP BY package_id ORDER BY 1")
      ).map((row) => row.n),
    ],
  };
}

test("a move to another package gives the lesson back to the old one once", async () => {
  const c = await changingPackage();
  c.google.failNext("none");
  c.google.failNext("lost-after");
  expect(await runJob(c.f.env, "job")).toBe("waiting");
  expect(await c.held()).toEqual(["p", 2, 29]);
  await c.minutes(1);
  expect(await c.held()).toEqual(["q", 2, 30]);
  expect(await runJob(c.f.env, "job")).toBe("done");
  expect(await c.held()).toEqual(["q", 2, 30]);
});

test("a failed move to another package gives the lesson back to the new one once", async () => {
  const c = await changingPackage();
  c.google.failNext("none");
  c.google.failNext(NO);
  expect(await runJob(c.f.env, "job")).toBe("failed");
  expect(await c.held()).toEqual(["p", 3, 29]);
  expect(await runJob(c.f.env, "job")).toBe("failed");
  expect(await c.held()).toEqual(["p", 3, 29]);
});

test("a move out of every package gives the lesson back once and leaves it without one", async () => {
  const c = await changingPackage(null);
  c.google.failNext("none");
  c.google.failNext("lost-after");
  expect(await runJob(c.f.env, "job")).toBe("waiting");
  expect(await c.held()).toEqual(["p", 3, 29]);
  await c.minutes(1);
  expect(await c.held()).toEqual([null, 3, 30]);
  expect(await runJob(c.f.env, "job")).toBe("done");
  expect(await c.held()).toEqual([null, 3, 30]);
});

test("a failed move out of every package releases nothing", async () => {
  const c = await changingPackage(null);
  c.google.failNext("none");
  c.google.failNext(NO);
  expect(await runJob(c.f.env, "job")).toBe("failed");
  expect(await runJob(c.f.env, "job")).toBe("failed");
  expect(await c.held()).toEqual(["p", 3, 29]);
});

test("a lesson that was deleted in Google can't be moved", async () => {
  const c = await moving();
  c.google.put(event("ea", TUESDAY, { status: "cancelled" }));
  expect(await runJob(c.f.env, "job")).toBe("failed");
  expect(await c.concerns()).toEqual([["failed-move", "a"]]);
});

test("a move that Google never got ends at the old time, an unclear one holds both", async () => {
  const c = await moving();
  c.google.failNext("none");
  c.google.failNext(DOWN);
  await runJob(c.f.env, "job");
  c.google.failNext(DOWN);
  await c.minutes(15);
  expect(await c.job()).toMatchObject({ state: "unclear" });
  expect(await c.slots()).toHaveLength(2);
  expect(await c.concerns()).toEqual([["unclear-event", "a"]]);
  c.google.requests.length = 0;
  await c.minutes(15);
  expect(c.calls()).toEqual(["GET ea"]);
  expect(await c.slots()).toEqual([["a", TUESDAY]]);
  expect(await c.concerns()).toEqual([["failed-move", "a"]]);
});

test("a move that reaches Google late still counts", async () => {
  const c = await moving();
  c.f.advance(14 * MINUTE);
  c.google.failNext("none");
  c.google.failNext("lost-late");
  await runJob(c.f.env, "job");
  await c.minutes(1);
  expect(await c.slots()).toHaveLength(2);
  c.google.land();
  await c.minutes(1);
  expect(await c.slots()).toEqual([["a", c.later]]);
  expect(await c.startsAt()).toBe(c.later);
});

test("a cancelled lesson frees its time only after Google confirms", async () => {
  const c = await calendar();
  c.google.put(event("ea", TUESDAY));
  await c.queue(
    "job",
    { kind: "cancel", lessonId: "a" },
    c.lesson("a", TUESDAY, { state: "booked" }),
  );
  c.google.failNext("lost-after");
  expect(await runJob(c.f.env, "job")).toBe("waiting");
  expect(await c.slots()).toHaveLength(1);
  expect(await c.states()).toEqual({ a: "booked" });
  await c.minutes(1);
  expect(await c.slots()).toEqual([]);
  expect(await c.states()).toEqual({ a: "cancelled" });
  // Whoever cancelled decided about the lesson. The job doesn't.
  expect(await c.balance()).toBe(29);
});

test.each(["refused", "unanswered", "disconnected"])(
  "a %s cancellation is never undone",
  async (problem) => {
    const c = await calendar();
    c.google.put(event("ea", TUESDAY));
    await c.queue(
      "job",
      { kind: "cancel", lessonId: "a" },
      c.lesson("a", TUESDAY, { state: "booked" }),
    );
    if (problem === "disconnected") c.google.revoke();
    else c.google.failNext(problem === "refused" ? NO : DOWN);
    expect(await runJob(c.f.env, "job")).toBe("waiting");
    if (problem !== "refused") {
      if (problem === "unanswered") c.google.failNext(DOWN);
      await c.minutes(15);
    }
    expect(await c.job()).toMatchObject({ state: "unclear" });
    expect(await c.slots()).toHaveLength(1);
    expect(await c.concerns()).toEqual([["unclear-event", "a"]]);
    if (problem === "disconnected") await connectCalendar(c.f, c.google);
    await c.minutes(15);
    expect(await c.states()).toEqual({ a: "cancelled" });
    expect(await c.slots()).toEqual([]);
    expect(await c.concerns()).toEqual([]);
  },
);

const part = (occurrenceAt: number) => ({
  eventId: "old",
  occurrenceAt,
  seriesId: "series",
  state: "booked" as const,
});
// Three Tuesdays in one repeating event. b was moved to Wednesday before.
async function series() {
  const c = await calendar();
  const dates = [TUESDAY, TUESDAY + WEEK, TUESDAY + 2 * WEEK] as const;
  c.google.put(weekly("old", TUESDAY, 3));
  c.google.put(event(instanceId("old", dates[1]), dates[1] + DAY, { recurringEventId: "old" }));
  await openDb(c.f.db).batch([
    ...c.lesson("a", dates[0], part(dates[0])),
    ...c.lesson("b", dates[1] + DAY, part(dates[1])),
    ...c.lesson("c", dates[2], part(dates[2])),
  ]);
  return { ...c, dates };
}

test("one date of a series is moved or cancelled by itself", async () => {
  const c = await series();
  const [first, second, third] = c.dates;
  await c.queue(
    "job",
    { kind: "move", lessonId: "b", from: at(second + DAY), to: at(second + 2 * DAY) },
    [c.holdSlot("b", at(second + 2 * DAY), "series", null)],
  );
  await c.queue("cancel", { kind: "cancel", lessonId: "c" });
  expect(await runJob(c.f.env, "job")).toBe("done");
  expect(await runJob(c.f.env, "cancel")).toBe("done");
  expect(c.google.read(instanceId("old", second))).toMatchObject({
    start: { dateTime: new Date(second + 2 * DAY).toISOString() },
  });
  expect(c.google.read(instanceId("old", third))).toMatchObject({ status: "cancelled" });
  expect(c.google.read(instanceId("old", first))).not.toHaveProperty("status", "cancelled");
  expect(await c.slots()).toEqual([
    ["a", first],
    ["b", second + 2 * DAY],
  ]);
});

test("a refused cancellation is only done if Google no longer has the date", async () => {
  const c = await series();
  await c.queue("job", { kind: "cancel", lessonId: "c" });
  c.google.failNext({ status: 400, reason: "badRequest" });
  expect(await runJob(c.f.env, "job")).toBe("waiting");
  expect(await c.job()).toMatchObject({ state: "unclear" });
  expect(await c.slots()).toHaveLength(3);
  // The calendar's owner ends the event before that date.
  c.google.put({ ...weekly("old", TUESDAY, 2) });
  await c.minutes(15);
  expect(await c.job()).toMatchObject({ state: "done" });
  expect(await c.slots()).toHaveLength(2);
});

// b and c change to 15:00: b on its Tuesday in a new repeating event, c on a Thursday by itself.
async function rest() {
  const c = await series();
  const [, second, third] = c.dates;
  const starts = { b: second + 5 * HOUR, c: third + 2 * DAY };
  const change: Job = {
    kind: "rest",
    seriesId: "series",
    from: second,
    events: [weekly("new", starts.b, 1), event("extra", starts.c)],
  };
  return { ...c, starts, change };
}
const heldBy = (c: Awaited<ReturnType<typeof rest>>) => [
  c.holdSlot("b", at(c.starts.b), "series", "job"),
  c.holdSlot("c", at(c.starts.c), "series", "job"),
];
const lessonRows = "SELECT id,starts_at,ends_at,event_id,occurrence_at FROM lessons ORDER BY id";

test("the rest of a series moves to new events, and past lessons keep theirs", async () => {
  const c = await rest();
  await c.queue("job", c.change, heldBy(c));
  expect(await runJob(c.f.env, "job")).toBe("done");
  const [first, second] = c.dates;
  // The new events come first. Ending the old one also removes its dates moved before.
  expect(c.calls()).toEqual(["POST", "POST", "GET old", "PATCH old"]);
  expect(c.google.read("old")?.recurrence).toEqual([
    "RRULE:FREQ=WEEKLY;BYDAY=TU;UNTIL=" +
      new Date(second - 1000).toISOString().replaceAll(/[-:]|\.000/gu, ""),
  ]);
  expect(await c.rows(lessonRows)).toEqual([
    { id: "a", starts_at: first, ends_at: at(first).to, event_id: "old", occurrence_at: first },
    {
      id: "b",
      starts_at: c.starts.b,
      ends_at: at(c.starts.b).to,
      event_id: "new",
      occurrence_at: c.starts.b,
    },
    {
      id: "c",
      starts_at: c.starts.c,
      ends_at: at(c.starts.c).to,
      event_id: "extra",
      occurrence_at: null,
    },
  ]);
  expect(await c.slots()).toEqual([
    ["a", first],
    ["b", c.starts.b],
    ["c", c.starts.c],
  ]);
});

test("a refused change to the rest leaves the series as it was", async () => {
  const c = await rest();
  const before = await c.rows(lessonRows);
  const heldSlots = await c.slots();
  await c.queue("job", c.change, heldBy(c));
  c.google.failNext("none");
  c.google.failNext(NO);
  expect(await runJob(c.f.env, "job")).toBe("failed");
  expect(c.google.read("new")).toMatchObject({ status: "cancelled" });
  expect(c.google.read("old")).toEqual(weekly("old", TUESDAY, 3));
  expect(await c.rows(lessonRows)).toEqual(before);
  expect(await c.slots()).toEqual(heldSlots);
  expect(await c.concerns()).toEqual([["failed-move", "b"]]);
});

test("once the old event may have ended, a change to the rest only goes forward", async () => {
  const c = await rest();
  await c.queue("job", c.change, heldBy(c));
  for (const mishap of ["none", "none", "none", "lost-after"] as const) c.google.failNext(mishap);
  expect(await runJob(c.f.env, "job")).toBe("waiting");
  expect(await c.slots()).toHaveLength(5);
  c.google.failNext(NO);
  await c.minutes(15);
  expect(await c.job()).toMatchObject({ state: "unclear" });
  expect(await c.slots()).toHaveLength(5);
  expect(await c.concerns()).toEqual([["unclear-event", "b"]]);
  await c.minutes(15);
  expect(await c.job()).toMatchObject({ state: "done" });
  expect(await c.slots()).toHaveLength(3);
  expect(await c.concerns()).toEqual([]);
});

test("a change to the rest without a time for every lesson changes nothing", async () => {
  const c = await rest();
  await c.queue("job", c.change, heldBy(c).slice(0, 1));
  expect(await runJob(c.f.env, "job")).toBe("failed");
  expect(c.calls()).toEqual([]);
  expect(await c.slots()).toHaveLength(3);
});

// A booking of its own in the same series, confirmed while a change to the rest is under way.
const extra = (c: Awaited<ReturnType<typeof rest>>) => {
  const startsAt = c.dates[2] + 5 * DAY;
  c.google.put(event("own", startsAt));
  return openDb(c.f.db).batch(
    c.lesson("d", startsAt, { eventId: "own", seriesId: "series", state: "booked" }),
  );
};

test.each([
  ["before", ["none", "lost-after"]],
  ["while", ["none", "none", "none", "lost-after"]],
] as const)("a lesson booked %s the old event ends stays out of the change", async (_, mishaps) => {
  const c = await rest();
  await c.queue("job", c.change, heldBy(c));
  for (const mishap of mishaps) c.google.failNext(mishap);
  expect(await runJob(c.f.env, "job")).toBe("waiting");
  await extra(c);
  await c.minutes(1);
  expect(await c.job()).toMatchObject({ state: "done" });
  expect(c.google.read("own")).not.toHaveProperty("status");
  expect(
    await c.rows("SELECT event_id,state FROM lessons WHERE id IN ('b','d') ORDER BY id"),
  ).toEqual([
    { event_id: "new", state: "booked" },
    { event_id: "own", state: "booked" },
  ]);
  expect(await c.slots()).toHaveLength(4);
});

test("a change that fails after its first events were sent removes them", async () => {
  const c = await rest();
  await c.queue("job", c.change, heldBy(c));
  c.google.failNext("none");
  c.google.failNext("lost-after");
  await runJob(c.f.env, "job");
  await c.f.db.prepare("DELETE FROM slots WHERE lesson_id='c' AND change_id='job'").run();
  await c.minutes(2);
  expect(await c.job()).toMatchObject({ state: "failed" });
  expect(c.google.read("new")).toMatchObject({ status: "cancelled" });
  expect(c.google.read("extra")).toMatchObject({ status: "cancelled" });
  expect(c.google.read("old")).toEqual(weekly("old", TUESDAY, 3));
});

// b was moved from its Tuesday to before the change, which starts with that Tuesday.
async function movedAhead() {
  const c = await rest();
  const [first, second] = c.dates;
  const db = openDb(c.f.db);
  await db.batch([
    db.delete(slots).where(eq(slots.lessonId, "b")),
    db
      .update(lessons)
      .set({ startsAt: first + DAY, endsAt: first + DAY + LENGTH })
      .where(eq(lessons.id, "b")),
    c.holdSlot("b", at(first + DAY), "series", null),
  ]);
  c.google.put(event(instanceId("old", second), first + DAY, { recurringEventId: "old" }));
  return c;
}

test("a lesson moved ahead of the change needs a new time too", async () => {
  const c = await movedAhead();
  await c.queue("job", c.change, heldBy(c).slice(1));
  expect(await runJob(c.f.env, "job")).toBe("failed");
  expect(c.calls()).toEqual([]);
  await c.queue("again", c.change, [
    c.holdSlot("b", at(c.starts.b), "series", "again"),
    c.holdSlot("c", at(c.starts.c), "series", "again"),
  ]);
  expect(await runJob(c.f.env, "again")).toBe("done");
  expect(await c.slots()).toEqual([
    ["a", c.dates[0]],
    ["b", c.starts.b],
    ["c", c.starts.c],
  ]);
});

test("a past lesson that was moved ahead of the change stays as it is", async () => {
  const c = await movedAhead();
  c.f.advance(c.dates[0] + 2 * DAY - NOW);
  const before = await c.rows("SELECT * FROM lessons WHERE id='b'");
  await c.queue(
    "job",
    { kind: "rest", seriesId: "series", from: c.dates[1], events: [event("extra", c.starts.c)] },
    heldBy(c).slice(1),
  );
  expect(await runJob(c.f.env, "job")).toBe("done");
  // Ending the event at its original date would remove it.
  expect(c.google.read(instanceId("old", c.dates[1]))).not.toHaveProperty("status", "cancelled");
  expect(c.google.read(instanceId("old", c.dates[2]))).toMatchObject({ status: "cancelled" });
  expect(await c.rows("SELECT * FROM lessons WHERE id='b'")).toEqual(before);
});

test("old events of their own and dates moved past the change are cancelled one by one", async () => {
  const c = await calendar();
  const next = TUESDAY + WEEK;
  // a was moved from the first Tuesday to behind the change, and b has an event of its own.
  c.google.put(weekly("old", TUESDAY, 2));
  c.google.put(event("own", next));
  await openDb(c.f.db).batch([
    ...c.lesson("a", next + DAY, {
      eventId: "old",
      occurrenceAt: TUESDAY,
      seriesId: "series",
      state: "booked",
    }),
    ...c.lesson("b", next, { eventId: "own", seriesId: "series", state: "booked" }),
  ]);
  // b keeps its time, so its slot is removed and held again.
  await c.queue(
    "job",
    {
      kind: "rest",
      seriesId: "series",
      from: next,
      events: [weekly("new", next, 2)],
    },
    [
      openDb(c.f.db).delete(slots).where(eq(slots.lessonId, "b")),
      c.holdSlot("b", at(next), "series", "job"),
      c.holdSlot("a", at(next + WEEK), "series", "job"),
    ],
  );
  expect(await runJob(c.f.env, "job")).toBe("done");
  expect(c.google.read("own")).toMatchObject({ status: "cancelled" });
  expect(c.google.read(instanceId("old", TUESDAY))).toMatchObject({ status: "cancelled" });
  expect(await c.slots()).toEqual([
    ["b", next],
    ["a", next + WEEK],
  ]);
});

test("a new Zoom link changes only the location, once the event exists", async () => {
  const c = await calendar();
  const zoomUrl = "https://zoom.example.test/j/2";
  await c.book({ a: TUESDAY });
  await c.queue("zoom", { kind: "zoom", eventId: "ea" });
  expect(await runJob(c.f.env, "zoom")).toBe("waiting");
  expect(await runJob(c.f.env, "job")).toBe("done");
  await c.share(zoomUrl);
  c.google.requests.length = 0;
  await c.minutes(1);
  expect(c.google.read("ea")).toMatchObject({ ...event("ea", TUESDAY), location: zoomUrl });
  expect(c.google.requests.map(({ body }) => body).at(-1)).toBe(
    JSON.stringify({ location: zoomUrl }),
  );
  // Without a lesson ahead there is nothing to change.
  await c.queue("late", { kind: "zoom", eventId: "gone" });
  c.google.requests.length = 0;
  expect(await runJob(c.f.env, "late")).toBe("done");
  expect(c.calls()).toEqual([]);
});

test("Ines sees a Zoom link that Google refused", async () => {
  const c = await calendar();
  await openDb(c.f.db).batch(c.lesson("a", TUESDAY, { state: "booked" }));
  await c.queue("job", { kind: "zoom", eventId: "ea" });
  expect(await runJob(c.f.env, "job")).toBe("failed");
  expect(await c.concerns()).toEqual([["unclear-event", "a"]]);
  expect(await c.states()).toEqual({ a: "booked" });
});

test("a scheduled run takes three jobs, and one bad job doesn't stop the others", async () => {
  const c = await calendar();
  const starts = [0, 1, 2, 3].map((days) => TUESDAY + days * DAY);
  for (const [index, startsAt] of starts.entries()) {
    // oxlint-disable-next-line no-await-in-loop -- the first job must be the oldest
    await c.book({ ["l" + index]: startsAt }, "job" + index);
    c.f.advance(1);
  }
  await c.f.db.prepare("UPDATE calendar_jobs SET payload='broken' WHERE id='job0'").run();
  await runDueJobs(c.f.env);
  expect(await c.states()).toEqual({
    l0: "holding",
    l1: "booked",
    l2: "booked",
    l3: "holding",
  });
  expect(await c.job("job0")).toMatchObject({ state: "queued" });
  await runDueJobs(c.f.env);
  expect(await c.states()).toMatchObject({ l3: "booked" });
});

test("a long job spreads its requests over several runs", async () => {
  const c = await calendar();
  const starts = Object.fromEntries(
    Array.from({ length: 24 }, (_, index) => ["l" + index, TUESDAY + index * DAY]),
  );
  await c.book(starts);
  // The second run has to look up everything the first one wrote.
  for (let count = 0; count < 23; count += 1) c.google.failNext("none");
  c.google.failNext("lost-before");
  await runJob(c.f.env, "job");
  // Another job in the same run shares the allowance.
  await c.book({ x: TUESDAY + 30 * DAY }, "other");
  c.google.failNext(DOWN);
  c.google.requests.length = 0;
  await c.minutes(1);
  expect(c.google.requests.length).toBeLessThanOrEqual(40);
  await c.minutes(2);
  await c.minutes(1);
  expect(await c.rows("SELECT DISTINCT state FROM lessons")).toEqual([{ state: "booked" }]);
  expect(await c.balance()).toBe(5);
});

test("removing many events continues where the allowance ended", async () => {
  const c = await calendar();
  const starts = Object.fromEntries(
    Array.from({ length: 24 }, (_, index) => ["l" + index, TUESDAY + index * DAY]),
  );
  await c.book(starts);
  for (let count = 0; count < 23; count += 1) c.google.failNext("none");
  c.google.failNext(NO);
  expect(await runJob(c.f.env, "job")).toBe("waiting");
  expect(c.google.requests.length).toBeLessThanOrEqual(40);
  await c.minutes(0);
  expect(await c.job()).toMatchObject({ state: "failed" });
  expect(await c.balance()).toBe(30);
});

const many = (count: number, prefix = "l", from = TUESDAY) =>
  Object.fromEntries(
    Array.from({ length: count }, (_, index) => [prefix + index, from + index * DAY]),
  );

test("a slow Google finishes a long job bit by bit and lets others have their turn", async () => {
  const c = await calendar();
  await c.book(many(24));
  c.f.advance(1);
  await c.book({ x: TUESDAY + 30 * DAY }, "other");
  // Each request takes seven seconds, so a run has time for nine.
  c.google.arrived = () => {
    c.f.advance(7000);
  };
  await runDueJobs(c.f.env);
  expect(await c.job()).toMatchObject({ state: "queued" });
  await runDueJobs(c.f.env);
  expect(await c.job("other")).toMatchObject({ state: "done" });
  for (let count = 0; count < 4; count += 1) {
    // oxlint-disable-next-line no-await-in-loop -- one run after another
    await runDueJobs(c.f.env);
  }
  expect(await c.job()).toMatchObject({ state: "done" });
  // A run that starts over would look up everything again.
  const lookups = c.calls().filter((call) => call.startsWith("GET"));
  expect(lookups.length).toBeLessThanOrEqual(24);
  expect(c.calls().filter((call) => call === "POST")).toHaveLength(25);
  expect(await c.concerns()).toEqual([]);
});

test("after the deadline a job that is still under way shows in Ines's list", async () => {
  const c = await calendar();
  await c.book(many(24));
  // The last event is refused, and Google gets slow while the others are removed.
  for (let count = 0; count < 23; count += 1) c.google.failNext("none");
  c.google.failNext(NO);
  c.google.arrived = () => {
    c.f.advance(1000);
  };
  await runJob(c.f.env, "job");
  c.google.arrived = () => {
    c.f.advance(20_000);
  };
  await c.minutes(15);
  expect(await c.job()).toMatchObject({ state: "unclear" });
  expect(await c.concerns()).toEqual([["unclear-event", "l0"]]);
  expect(await c.slots()).toHaveLength(24);
  // It goes on at once, not only after a quarter of an hour.
  c.google.arrived = () => {};
  await runDueJobs(c.f.env);
  expect(await c.job()).toMatchObject({ state: "failed" });
  expect(await c.concerns()).toEqual([["failed-booking", "l0"]]);
});

test("a job that breaks every time goes behind the others", async () => {
  const c = await calendar();
  for (const [id, startsAt] of Object.entries(many(3, "bad"))) {
    // oxlint-disable-next-line no-await-in-loop -- they must be the oldest
    await c.book({ [id]: startsAt }, id);
  }
  await c.f.db.prepare("UPDATE calendar_jobs SET payload='broken'").run();
  await runDueJobs(c.f.env);
  c.f.advance(MINUTE);
  await c.book({ x: TUESDAY + 30 * DAY }, "other");
  await c.minutes(1);
  expect(await c.job("other")).toMatchObject({ state: "done" });
});

test("malformed active progress fails closed without calling Google or releasing credit or slot", async () => {
  const c = await calendar();
  await c.book({ a: TUESDAY });
  const marker = "bad-progress-secret-marker";
  await c.f.db
    .prepare(
      "UPDATE calendar_jobs SET payload=json_set(payload,'$.progress',json(?)) WHERE id='job'",
    )
    .bind(JSON.stringify({ step: marker, landedBy: 0, live: [], undo: null, ended: [] }))
    .run();
  expect(await runJob(c.f.env, "job")).toBe("waiting");
  expect(c.google.requests).toEqual([]);
  expect(c.calls()).toEqual([]);
  expect(await c.states()).toEqual({ a: "holding" });
  expect(await c.slots()).toEqual([["a", TUESDAY]]);
  expect(await c.balance()).toBe(29);
  expect(await c.job()).toMatchObject({ state: "queued" });
  expect(await c.concerns()).toEqual([]);
  expect(c.logs.entries()).toMatchObject([
    { operation: "CalendarJobs.run", failure: "Validation" },
  ]);
  expect(c.logs.written()).not.toContain(marker);
});

test("a problem stays listed until every job behind it is settled", async () => {
  const c = await calendar();
  await openDb(c.f.db).batch(c.lesson("a", TUESDAY, { state: "booked" }));
  await c.queue("zoom", { kind: "zoom", eventId: "ea" });
  expect(await runJob(c.f.env, "zoom")).toBe("failed");
  c.google.put(event("ea", TUESDAY));
  // A move with an unclear end, on the same lesson.
  await c.queue("job", { kind: "move", lessonId: "a", from: at(TUESDAY), to: at(TUESDAY + DAY) }, [
    c.holdSlot("a", at(TUESDAY + DAY), null, null),
  ]);
  c.google.failNext("none");
  c.google.failNext("lost-after");
  await runJob(c.f.env, "job");
  c.google.failNext(DOWN);
  await c.minutes(15);
  expect(await c.job()).toMatchObject({ state: "unclear" });
  await c.minutes(15);
  expect(await c.job()).toMatchObject({ state: "done" });
  expect(await c.concerns()).toEqual([["unclear-event", "a"]]);
  await c.queue("link", { kind: "zoom", eventId: "ea" });
  expect(await runJob(c.f.env, "link")).toBe("done");
  expect(await c.concerns()).toEqual([]);
});

test("a new link leaves another unclear end listed, and closes its own on a later date", async () => {
  const c = await series();
  await c.queue("zoom", { kind: "zoom", eventId: "old" });
  c.google.failNext(NO);
  await runJob(c.f.env, "zoom");
  c.google.failNext(NO);
  await c.queue("cancel", { kind: "cancel", lessonId: "c" });
  await runJob(c.f.env, "cancel");
  expect(await c.concerns()).toHaveLength(2);
  // The first lesson is over, so the next job stands for the second one.
  c.f.advance(TUESDAY + DAY - NOW);
  await c.queue("link", { kind: "zoom", eventId: "old" });
  expect(await runJob(c.f.env, "link")).toBe("done");
  expect(await c.concerns()).toEqual([["unclear-event", "c"]]);
});

test("the schedule runs jobs, and their failure stops neither mail nor cleanup", async () => {
  const c = await calendar();
  await c.book({ a: TUESDAY });
  await runSchedule(c.f.env, null);
  expect(await c.states()).toEqual({ a: "booked" });
  await c.f.db.batch([
    c.f.db.prepare("INSERT INTO rate_limits (key,count,expires_at) VALUES ('old',1,0)"),
    c.f.db.prepare("DROP TABLE calendar_jobs"),
  ]);
  await runSchedule(c.f.env, null);
  expect(await c.rows("SELECT * FROM rate_limits")).toEqual([]);
  expect(c.logs.operations()).toContain("Schedule.calendarJobs");
  expect(c.logs.operations()).not.toContain("Schedule.mail");
  expect(c.logs.operations()).not.toContain("Schedule.cleanUp");
});
