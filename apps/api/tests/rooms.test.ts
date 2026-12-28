import { BookingRulesSchema, type LessonKind } from "@bubblychinese/contracts";
import { Schema } from "effect";
import { expect, test } from "vitest";
import { runJob } from "../src/calendar/jobs";
import { DAY, DOWN, HOUR, readLesson, ZOOM } from "./classroom";
import { connectZoom, zoomAccount } from "./google";
import { adminLessonsIn, nth, planner, queriesOf, type Planner } from "./planner";
import { website } from "./visitors";

const readRules = Schema.decodeUnknownSync(BookingRulesSchema);

// The office with a Zoom account. Mei has lessons left.
async function studio(rooms: "shared" | "own" = "own") {
  const c = await planner();
  const zoom = zoomAccount();
  await connectZoom(c.f, rooms);
  await c.pack("p", 0, 110, 20);
  return {
    ...c,
    zoom,
    choose: async (choice: "shared" | "own") =>
      (await c.ines("/admin/zoom", "PATCH", { rooms: choice })).status,
    unlink: async () => (await c.ines("/admin/zoom/unlink", "POST")).status,
    // The links of all events that weren't deleted, in no particular order.
    locations: () => liveLocations(c),
    stored: () => c.rows("SELECT booking_id,join_url FROM zoom_rooms ORDER BY rowid"),
    zoomState: () => c.f.db.prepare("SELECT state FROM zoom_connection").first("state"),
    // A little more than a job has to succeed.
    passDeadline: async () => {
      for (let count = 0; count < 16; count += 1)
        // oxlint-disable-next-line no-await-in-loop -- one minute after another
        await c.minutes(1);
    },
    // Runs the schedule until nothing is left to do at the moment.
    settle: async () => {
      for (let run = 0; run < 5; run += 1)
        // oxlint-disable-next-line no-await-in-loop -- one run after another
        await c.minutes(0);
    },
  };
}
type Studio = Awaited<ReturnType<typeof studio>>;
const liveLocations = ({ google }: Pick<Planner, "google">) =>
  google
    .all()
    .filter(({ status }) => status !== "cancelled")
    .map(({ location }) => location);
const ordered = (links: readonly unknown[]) =>
  links.map(String).toSorted((a, b) => a.localeCompare(b));
const linksOf = async (c: Studio) => (await c.lessons()).map(({ zoomUrl }) => zoomUrl);
// Changes are the calls that make Google write to the guests.
const patches = (c: Studio) => c.google.requests.filter(({ method }) => method === "PATCH").length;
// Four Tuesdays or whichever day it is, with the third one two hours later than the rule.
const uneven = async (c: Studio) => {
  const dates = c.weeks(3, "10:00", 4);
  const starts = [dates[0], dates[1], dates[2] + 2 * HOUR, dates[3]];
  return { lessons: await c.bookedWeekly(c.rule(3, "10:00", 4), starts), starts };
};

test("each single lesson gets a room of its own, without any shared link", async () => {
  const c = await studio();
  await c.rules({ zoomUrl: "" });
  const first = await c.booked(c.at(3, "10:00"));
  const second = await c.booked(c.at(4, "10:00"));
  expect([first.state, second.state]).toEqual(["booked", "booked"]);
  expect(first.zoomUrl).not.toBe(second.zoomUrl);
  expect([first.zoomUrl, second.zoomUrl]).toEqual(c.zoom.links());
  expect(c.locations()).toEqual(c.zoom.links());
  // Both portals show the link of the invitation.
  expect(await linksOf(c)).toEqual(c.zoom.links());
  expect((await c.lessonOf(first.id)).zoomUrl).toBe(first.zoomUrl);
  expect(JSON.stringify(c.zoom.requests)).not.toMatch(/mei/iu);
});

test.each<[LessonKind, string]>([
  ["call", "Free call"],
  ["trial", "Trial lesson"],
])("a visitor's %s gets a room, and Zoom hears nothing about the visitor", async (kind, topic) => {
  const c = await website();
  const zoom = zoomAccount();
  await connectZoom(c.f);
  await c.rules({ zoomUrl: "" });
  const { state } = await c.booked(c.at(3, "10:00"), {
    kind,
    goals: "Order food",
    ...(kind === "trial" ? { method: "wise" } : {}),
  });
  expect(state).toBe("booked");
  expect([...zoom.rooms.values()].map((room) => room.topic)).toEqual([topic]);
  expect(liveLocations(c)).toEqual(zoom.links());
  expect(JSON.stringify(zoom.requests)).not.toMatch(/lena|food/iu);
});

test("all dates of a series share one room, also those off the weekly time", async () => {
  const c = await studio();
  const { lessons } = await uneven(c);
  await c.booked(c.at(5, "10:00"));
  const [series, single] = c.zoom.links();
  expect(c.zoom.links()).toHaveLength(2);
  expect(lessons.map(({ zoomUrl }) => zoomUrl)).toEqual([series, series, series, series]);
  expect(ordered(c.locations())).toEqual(ordered([series, series, single]));
});

test("moving, cancelling one date, and changing or extending a series keep the room", async () => {
  const c = await studio();
  const { lessons } = await uneven(c);
  const [link] = c.zoom.links();
  const first = nth(lessons, 0);
  const moved = await c.move(first.id, first.startsAt + DAY);
  expect(readLesson(await moved.json())).toMatchObject({ state: "booked", zoomUrl: link });
  await c.cancel(nth(lessons, 1).id);
  // The two that are left get another time, and two more dates join them.
  const starts = c.weeks(18, "14:00", 4);
  const changed = await adminLessonsIn(
    await c.rest(nth(lessons, 2).id, c.rule(18, "14:00", 4), starts),
  );
  expect(changed.map(({ startsAt }) => startsAt)).toEqual(starts);
  expect(new Set(changed.map(({ zoomUrl }) => zoomUrl))).toEqual(new Set([link]));
  expect(new Set(c.locations())).toEqual(new Set([link]));
  expect([c.zoom.count("create"), c.zoom.count("remove")]).toEqual([1, 0]);
  expect(c.zoom.links()).toEqual([link]);
});

test("dates added to a series with a room join it, whatever is chosen now", async () => {
  const c = await studio();
  const lessons = await c.bookedWeekly(c.rule(3, "10:00", 2), c.weeks(3, "10:00", 2));
  await c.choose("shared");
  const starts = c.weeks(3, "14:00", 3);
  const changed = await adminLessonsIn(
    await c.rest(nth(lessons, 0).id, c.rule(3, "14:00", 3), starts),
  );
  expect(new Set(changed.map(({ zoomUrl }) => zoomUrl))).toEqual(new Set(c.zoom.links()));
  // Something new uses the shared link.
  expect((await c.booked(c.at(5, "10:00"))).zoomUrl).toBe(ZOOM);
  expect(c.zoom.links()).toHaveLength(1);
});

test("with the shared link, a linked account changes nothing", async () => {
  const c = await studio("shared");
  expect((await c.booked(c.at(3, "10:00"))).zoomUrl).toBe(ZOOM);
  expect(c.locations()).toEqual([ZOOM]);
  await c.rules({ zoomUrl: "" });
  expect((await c.book(c.at(4, "10:00"))).status).toBe(503);
  expect(c.zoom.requests).toEqual([]);
});

test("a lost answer from Google doesn't cost a second room", async () => {
  const c = await studio();
  c.google.failNext("none");
  c.google.failNext("lost-before");
  const lesson = await c.booked(c.at(3, "10:00"));
  expect(lesson).toMatchObject({ state: "holding", zoomUrl: null });
  await c.minutes(1);
  expect(await linksOf(c)).toEqual(c.zoom.links());
  expect(c.locations()).toEqual(c.zoom.links());
  expect(c.zoom.count("create")).toBe(1);
});

test("a booking waits for Zoom, and nothing reaches Google until there is a room", async () => {
  const c = await studio();
  c.zoom.failNext("create", DOWN);
  expect(await c.booked(c.at(3, "10:00"))).toMatchObject({ state: "holding", zoomUrl: null });
  expect(c.locations()).toEqual([]);
  expect(await c.zoomState()).toBe("connected");
  await c.minutes(1);
  expect(await c.lessons()).toMatchObject([{ state: "booked", zoomUrl: c.zoom.links()[0] }]);
  expect(c.logs.operations()).toEqual(["CalendarJobs.openRoom"]);
});

test("a booking without a room at its deadline fails, and Ines learns that it was Zoom", async () => {
  const c = await studio();
  c.zoom.away = true;
  await c.booked(c.at(3, "10:00"));
  expect(await c.balances()).toEqual({ p: 19 });
  await c.passDeadline();
  expect(await c.lessons()).toMatchObject([{ state: "failed", zoomUrl: null }]);
  expect(await c.held()).toEqual([]);
  expect(await c.balances()).toEqual({ p: 20 });
  expect((await c.today()).attention.items).toMatchObject([
    {
      kind: "failed-booking",
      details: "Zoom didn't give this booking a link. Its time is free again.",
    },
  ]);
  expect(c.google.all()).toEqual([]);
  expect(await c.stored()).toEqual([]);
});

test("new times for a series that never got a room fail without touching the old ones", async () => {
  const c = await studio("shared");
  const dates = c.weeks(3, "10:00", 2);
  const lessons = await c.bookedWeekly(c.rule(3, "10:00", 2), dates);
  await c.run("UPDATE zoom_connection SET rooms='own'");
  c.zoom.away = true;
  await c.rest(nth(lessons, 0).id, c.rule(3, "14:00", 2), c.weeks(3, "14:00", 2));
  await c.passDeadline();
  expect(c.inGoogle()).toEqual(dates);
  expect((await c.today()).attention.items).toMatchObject([
    { kind: "failed-move", details: /^Zoom didn't give the new times a link/u },
  ]);
});

test("a room whose link lacks the passcode is not used", async () => {
  const c = await studio();
  c.zoom.embedsPasscode = false;
  expect(await c.booked(c.at(3, "10:00"))).toMatchObject({ state: "holding" });
  expect([c.zoom.links(), await c.stored(), c.locations()]).toEqual([[], [], []]);
  c.zoom.embedsPasscode = true;
  await c.minutes(1);
  expect(await linksOf(c)).toEqual(c.zoom.links());
});

test("choosing own rooms gives every booking ahead a room, and until then it keeps its link", async () => {
  const c = await studio("shared");
  const single = await c.booked(c.at(5, "10:00"));
  await uneven(c);
  expect(new Set(await linksOf(c))).toEqual(new Set([ZOOM]));
  expect(await c.choose("own")).toBe(200);
  // Nothing has run yet.
  expect(new Set(await linksOf(c))).toEqual(new Set([ZOOM]));
  c.google.requests.length = 0;
  await c.settle();
  expect(c.zoom.links()).toHaveLength(2);
  const lessons = await c.lessons();
  const own = lessons.find(({ id }) => id === single.id)?.zoomUrl;
  const series = new Set(lessons.filter(({ id }) => id !== single.id).map((each) => each.zoomUrl));
  expect(series.size).toBe(1);
  expect(ordered([own, ...series])).toEqual(ordered(c.zoom.links()));
  expect(ordered(c.locations())).toEqual(ordered([own, ...series, ...series]));
  expect(patches(c)).toBe(3);

  // Going back and forth, and another shared link, disturb nobody who has a room.
  await c.choose("shared");
  const hours = readRules(await (await c.ines("/admin/hours")).json());
  await c.ines("/admin/hours", "PATCH", { ...hours, zoomUrl: "https://zoom.example.test/new" });
  await c.choose("own");
  c.google.requests.length = 0;
  await c.settle();
  await c.settle();
  expect(await c.rows("SELECT id FROM calendar_jobs WHERE state<>'done'")).toEqual([]);
  expect(patches(c)).toBe(0);
  expect(await c.lessons()).toEqual(lessons);
  expect(c.zoom.count("create")).toBe(2);
});

test("two jobs of one series at once end up with the same room", async () => {
  const c = await studio("shared");
  await uneven(c);
  await c.choose("own");
  const [first, second] = await c.rows("SELECT id FROM calendar_jobs WHERE state='queued'");
  // The other job starts and ends while Zoom is still creating a room for this one.
  c.zoom.arrived = async (step) => {
    if (step !== "create") return;
    c.zoom.arrived = () => {};
    await runJob(c.f.env, String(second?.id));
  };
  await runJob(c.f.env, String(first?.id));
  expect(c.zoom.count("create")).toBe(2);
  expect(c.zoom.links()).toHaveLength(1);
  expect(new Set(c.locations())).toEqual(new Set(c.zoom.links()));
  expect(await c.stored()).toHaveLength(1);
});

test("a booking ahead gets its room later if Zoom is away when own rooms are chosen", async () => {
  const c = await studio("shared");
  await c.booked(c.at(3, "10:00"));
  await c.choose("own");
  c.zoom.away = true;
  await c.passDeadline();
  expect(await linksOf(c)).toEqual([ZOOM]);
  expect(c.locations()).toEqual([ZOOM]);
  c.zoom.away = false;
  await c.minutes(15);
  expect(await linksOf(c)).toEqual(c.zoom.links());
  expect(c.locations()).toEqual(c.zoom.links());
  expect(await c.concerns()).toEqual([]);
});

test("unlinking keeps the rooms of booked lessons, and new ones use the shared link", async () => {
  const c = await studio();
  const { zoomUrl } = await c.booked(c.at(3, "10:00"));
  expect(await c.unlink()).toBe(200);
  expect((await c.booked(c.at(4, "10:00"))).zoomUrl).toBe(ZOOM);
  expect(await linksOf(c)).toEqual([zoomUrl, ZOOM]);
  expect(c.zoom.links()).toEqual([zoomUrl]);
});

test("refused access stops bookings only while own rooms are chosen", async () => {
  const c = await studio();
  const book = async () => (await c.book(c.at(4, "10:00"))).status;
  expect((await c.today()).zoomBroken).toBe(false);
  c.zoom.revoke();
  // The first booking finds out.
  expect(await c.booked(c.at(3, "10:00"))).toMatchObject({ state: "holding" });
  expect(await c.zoomState()).toBe("disconnected");
  expect(await book()).toBe(503);
  expect((await c.today()).zoomBroken).toBe(true);
  // The shared link works without the account.
  expect(await c.choose("shared")).toBe(200);
  expect((await c.today()).zoomBroken).toBe(false);
  expect(await book()).toBe(200);
  expect(await c.zoomState()).toBe("disconnected");
});

test("after linking again, bookings are possible and the waiting one gets its room", async () => {
  const c = await studio();
  await c.run("UPDATE zoom_connection SET state='disconnected'");
  expect((await c.book(c.at(3, "10:00"))).status).toBe(503);
  await connectZoom(c.f);
  expect((await c.book(c.at(3, "10:00"))).status).toBe(200);
  expect(await linksOf(c)).toEqual(c.zoom.links());
});

test("access sealed with another secret counts as refused", async () => {
  const c = await studio();
  await c.run("UPDATE zoom_connection SET sealed_secret='AAAA.AAAA'");
  await c.booked(c.at(3, "10:00"));
  expect(await c.zoomState()).toBe("disconnected");
  expect(c.zoom.requests).toEqual([]);
});

test("a long series with a room stays within what one run may do", async () => {
  const c = await studio();
  await c.rules({ weeksAhead: 30, zoomUrl: "" });
  await c.pack("long", 0, 200, 24);
  const dates = c.weeks(3, "10:00", 24);
  const starts = dates.map((start, index) => start + (index % 2) * 2 * HOUR);
  c.google.requests.length = 0;
  const queries = await queriesOf(c, () => c.bookWeekly(c.rule(3, "10:00", 24), starts));
  expect(queries).toBeLessThanOrEqual(50);
  expect(c.google.requests.length + c.zoom.requests.length).toBeLessThanOrEqual(45);
  await c.settle();
  expect(new Set(await linksOf(c))).toEqual(new Set(c.zoom.links()));
  expect(c.zoom.links()).toHaveLength(1);
}, 30_000);
