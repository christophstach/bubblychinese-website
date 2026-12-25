import { expect, onTestFinished, test, vi } from "vitest";
import type { GoogleEvent } from "../src/calendar/google";
import { queueJob, runJob, type Job } from "../src/calendar/jobs";
import { ACCOUNT } from "./calendarGoogle";
import { firstLesson, MINUTE, NO, office } from "./classroom";
import { connectCalendar } from "./google";

type Office = Awaited<ReturnType<typeof office>>;
const LENGTH = 50 * MINUTE;
const event = (id: string, startsAt: number, change: Partial<GoogleEvent> = {}): GoogleEvent => ({
  id,
  start: { dateTime: new Date(startsAt).toISOString(), timeZone: "UTC" },
  end: { dateTime: new Date(startsAt + LENGTH).toISOString(), timeZone: "UTC" },
  ...change,
});
const weekly = { recurrence: ["RRULE:FREQ=WEEKLY;COUNT=2"] };
const slots = async (c: Office) =>
  (await c.rows("SELECT starts_at FROM slots ORDER BY starts_at")).map((slot) => slot.starts_at);
const jobs = (c: Office) =>
  c.rows("SELECT kind,state,payload FROM calendar_jobs WHERE state<>'done' ORDER BY rowid");

// Ines loses her Google account, and what is still open becomes unclear.
async function lose(c: Office) {
  c.google.revoke();
  await c.minutes(16);
}
// The only entry of the list, with its only doubt.
async function doubtOf(c: Office) {
  const { items } = (await c.today()).attention;
  const entry = items.find(({ kind }) => kind === "unclear-event");
  const [doubt] = entry?.doubts ?? [];
  if (!entry || !doubt) throw new Error("Nothing is unclear");
  return { entry, doubt };
}
async function answer(c: Office, choice: "done" | "undone") {
  const { entry, doubt } = await doubtOf(c);
  const response = await c.resolve(entry.id, { job: doubt.job, answer: choice });
  const body: unknown = await response.json();
  return [response.status, ...(response.ok ? [body] : [])];
}

async function unclearBooking() {
  const c = await office();
  await c.pack("p", 0, 30);
  c.google.failNext("none");
  c.google.failNext("lost-after");
  const { id } = await firstLesson(await c.bookFor(c.at(3, "10:00")));
  await lose(c);
  return { ...c, id };
}
async function unclearMove() {
  const c = await office();
  await c.pack("p", 0, 5);
  await c.pack("next", 6, 30);
  const { id } = await firstLesson(await c.bookFor(c.at(3, "10:00")));
  c.google.failNext("none");
  c.google.failNext("none");
  c.google.failNext("lost-after");
  await c.moveFor(id, c.at(8, "10:00"));
  await lose(c);
  return { ...c, id };
}
async function unclearCancellation() {
  const c = await office();
  await c.pack("p", 0, 30);
  const { id } = await firstLesson(await c.bookFor(c.at(3, "10:00")));
  c.google.revoke();
  await c.cancelFor(id);
  await c.minutes(16);
  return { ...c, id };
}
// Two weekly lessons at 10:00 that change to 12:00.
async function changingRest(prepare: (c: Office) => void) {
  const c = await office();
  const [first, second] = [c.at(3, "10:00"), c.at(10, "10:00")];
  c.google.put(event("old", first, weekly));
  await c.put("a", first);
  await c.put("b", second);
  await c.run("UPDATE lessons SET series_id='series',event_id='old',occurrence_at=starts_at");
  await c.run("DELETE FROM slots");
  const slot =
    "INSERT INTO slots (lesson_id,series_id,starts_at,ends_at,change_id) VALUES (?,'series',?,?,?)";
  for (const [id, startsAt, change] of [
    ["a", first, null],
    ["b", second, null],
    ["a", first + 120 * MINUTE, "rest"],
    ["b", second + 120 * MINUTE, "rest"],
  ] as const)
    // The trigger looks at the ones before.
    // oxlint-disable-next-line no-await-in-loop
    await c.run(slot, id, startsAt, startsAt + LENGTH, change);
  const job: Job = {
    kind: "rest",
    seriesId: "series",
    from: first,
    events: [event("new", first + 120 * MINUTE, weekly)],
  };
  await queueJob(c.f.env, "rest", job).run();
  prepare(c);
  await runJob(c.f.env, "rest");
  await lose(c);
  return { ...c, first, second };
}

test("Ines finds an unclear booking in her calendar, so it is booked", async () => {
  const c = await unclearBooking();
  const { entry, doubt } = await doubtOf(c);
  expect(entry.lesson).toMatchObject({ id: c.id, state: "holding", name: "Test" });
  expect(doubt).toMatchObject({ kind: "create", movingTo: null, answers: ["done", "undone"] });
  expect(await answer(c, "done")).toEqual([200, { resolved: true }]);
  expect(await c.lessonOf(c.id)).toMatchObject({ state: "booked", covered: "package" });
  expect(await slots(c)).toEqual([c.at(3, "10:00")]);
  expect(await c.balances()).toEqual({ p: 4 });
  expect(await c.concerns()).toEqual([]);
  // What was sent can hold a visitor's link.
  expect(await c.rows("SELECT state,payload FROM calendar_jobs")).toEqual([
    { state: "done", payload: "{}" },
  ]);
  expect(await c.rows("SELECT actor,reason FROM audit WHERE action='attention.resolve'")).toEqual([
    { actor: "ines", reason: "Google Calendar has the change, says the administrator" },
  ]);
});

test("Ines doesn't find it, so everything is released", async () => {
  const c = await unclearBooking();
  await c.run("INSERT INTO introductions (email_key,kind,lesson_id) VALUES ('x','trial',?)", c.id);
  expect(await answer(c, "undone")).toEqual([200, { resolved: true }]);
  // Its lesson is back in the package, so nothing covers it any more.
  expect(await c.lessonOf(c.id)).toMatchObject({ state: "failed", covered: null });
  expect(await slots(c)).toEqual([]);
  expect(await c.balances()).toEqual({ p: 5 });
  expect(await c.rows("SELECT * FROM introductions")).toEqual([]);
  // The student still has to hear about it.
  expect(await c.concerns()).toEqual([{ kind: "failed-booking", lesson_id: c.id }]);
  expect(await c.rows("SELECT state,payload FROM calendar_jobs")).toEqual([
    { state: "failed", payload: "{}" },
  ]);
});

test("a booking whose events are being removed can only end as not booked", async () => {
  const c = await office();
  await c.put("a", c.at(3, "10:00"), { state: "holding" });
  await c.put("b", c.at(4, "10:00"), { state: "holding" });
  const events = [event("eventa", c.at(3, "10:00")), event("eventb", c.at(4, "10:00"))];
  await queueJob(c.f.env, "job", {
    kind: "create",
    seriesId: null,
    lessonIds: ["a", "b"],
    events,
  }).run();
  for (const mishap of ["none", NO, "lost-before"] as const) c.google.failNext(mishap);
  await runJob(c.f.env, "job");
  await lose(c);
  expect((await doubtOf(c)).doubt.answers).toEqual(["undone"]);
  expect((await answer(c, "done"))[0]).toBe(409);
  expect(await answer(c, "undone")).toEqual([200, { resolved: true }]);
  expect(await c.rows("SELECT state FROM lessons")).toEqual([
    { state: "failed" },
    { state: "failed" },
  ]);
});

test("an unclear move ends at the new time or the old one, with the right package", async () => {
  const moved = await unclearMove();
  expect((await doubtOf(moved)).doubt).toMatchObject({
    kind: "move",
    movingTo: moved.at(8, "10:00"),
    answers: ["done", "undone"],
  });
  expect(await moved.balances()).toEqual({ p: 4, next: 4 });
  expect(await answer(moved, "done")).toEqual([200, { resolved: true }]);
  expect(await moved.lessonOf(moved.id)).toMatchObject({
    startsAt: moved.at(8, "10:00"),
    packageId: "next",
    changing: null,
  });
  expect(await slots(moved)).toEqual([moved.at(8, "10:00")]);
  expect(await moved.balances()).toEqual({ p: 5, next: 4 });
  expect(await moved.concerns()).toEqual([]);

  const stayed = await unclearMove();
  expect(await answer(stayed, "undone")).toEqual([200, { resolved: true }]);
  expect(await stayed.lessonOf(stayed.id)).toMatchObject({
    startsAt: stayed.at(3, "10:00"),
    packageId: "p",
    changing: null,
  });
  expect(await slots(stayed)).toEqual([stayed.at(3, "10:00")]);
  expect(await stayed.balances()).toEqual({ p: 4, next: 5 });
  expect(await stayed.concerns()).toEqual([{ kind: "failed-move", lesson_id: stayed.id }]);
});

test("an unclear cancellation only ends once the event is gone", async () => {
  const c = await unclearCancellation();
  expect((await doubtOf(c)).doubt).toMatchObject({ kind: "cancel", answers: ["done"] });
  expect((await answer(c, "undone"))[0]).toBe(409);
  expect(await c.lessonOf(c.id)).toMatchObject({ state: "booked", changing: "cancel" });
  expect(await answer(c, "done")).toEqual([200, { resolved: true }]);
  expect(await c.lessonOf(c.id)).toMatchObject({ state: "cancelled", changing: null });
  expect(await slots(c)).toEqual([]);
  expect(await c.balances()).toEqual({ p: 5 });
});

test("after that, Ines can change to another calendar", async () => {
  const c = await unclearCancellation();
  await connectCalendar(c.f, c.google);
  const choose = () => c.ines("/admin/calendar", "PATCH", { calendarId: ACCOUNT });
  expect((await choose()).status).toBe(409);
  await answer(c, "done");
  expect((await choose()).status).toBe(200);
});

const lost = (c: Office) => {
  c.google.failNext("lost-after");
};

test("an unclear change to the rest of a series ends with the new times or the old ones", async () => {
  const changed = await changingRest(lost);
  expect((await doubtOf(changed)).doubt).toMatchObject({
    kind: "rest",
    answers: ["done", "undone"],
  });
  expect(await answer(changed, "done")).toEqual([200, { resolved: true }]);
  const [first, second] = [changed.at(3, "12:00"), changed.at(10, "12:00")];
  expect(await changed.rows("SELECT starts_at,event_id,occurrence_at FROM lessons")).toEqual([
    { starts_at: first, event_id: "new", occurrence_at: first },
    { starts_at: second, event_id: "new", occurrence_at: second },
  ]);
  expect(await slots(changed)).toEqual([first, second]);

  const kept = await changingRest(lost);
  expect(await answer(kept, "undone")).toEqual([200, { resolved: true }]);
  expect(await slots(kept)).toEqual([kept.first, kept.second]);
  expect(await kept.lessonOf("a")).toMatchObject({ startsAt: kept.first });
  expect(await kept.concerns()).toEqual([{ kind: "failed-move", lesson_id: "a" }]);
});

test("once old events may have ended, a change to the rest can't be undone", async () => {
  const c = await changingRest(({ google }) => {
    google.failNext("none");
    google.failNext("lost-before");
  });
  expect((await doubtOf(c)).doubt.answers).toEqual(["done"]);
  expect((await answer(c, "undone"))[0]).toBe(409);
  expect(await slots(c)).toHaveLength(4);
  expect(await answer(c, "done")).toEqual([200, { resolved: true }]);
  expect(await slots(c)).toEqual([c.at(3, "12:00"), c.at(10, "12:00")]);
});

const unclearLink = async () => {
  const c = await office();
  await c.pack("p", 0, 30);
  const { id } = await firstLesson(await c.bookFor(c.at(3, "10:00")));
  const [row] = await c.rows("SELECT event_id FROM lessons");
  await queueJob(c.f.env, "zoom", { kind: "zoom", eventId: String(row?.event_id) }).run();
  await lose(c);
  return { ...c, id };
};

test("a Zoom link that isn't there stays listed until Ines has put it there", async () => {
  const there = await unclearLink();
  expect((await doubtOf(there)).doubt).toMatchObject({
    kind: "zoom",
    answers: ["done", "undone"],
  });
  expect(await answer(there, "done")).toEqual([200, { resolved: true }]);

  const c = await unclearLink();
  const { entry } = await doubtOf(c);
  expect(await answer(c, "undone")).toEqual([200, { resolved: false }]);
  expect((await c.today()).attention.items).toMatchObject([
    { id: entry.id, doubts: [], details: expect.stringContaining("doesn't have") as unknown },
  ]);
  expect(await jobs(c)).toEqual([{ kind: "zoom", state: "failed", payload: "{}" }]);
  expect((await c.resolve(entry.id)).status).toBe(200);
  expect(await c.concerns()).toEqual([]);
});

test("an entry with two doubts closes with the second answer", async () => {
  const c = await unclearMove();
  await c.run(
    `INSERT INTO calendar_jobs (id,kind,lesson_id,payload,state,next_attempt,deadline,created_at)
     VALUES ('zoom','zoom',?,'{"kind":"zoom","eventId":"x"}','unclear',9e15,0,0)`,
    c.id,
  );
  expect(await answer(c, "done")).toEqual([200, { resolved: false }]);
  expect((await doubtOf(c)).entry.doubts).toMatchObject([{ job: "zoom" }]);
  expect(await answer(c, "done")).toEqual([200, { resolved: true }]);
});

// A Zoom link that Google refused some time ago, with the entry it left.
async function refusedLink(c: Office, id: string, closedAfter: number | null) {
  const then = c.f.env.now() - MINUTE;
  await c.run(
    `INSERT INTO calendar_jobs (id,kind,lesson_id,payload,state,next_attempt,deadline,created_at)
     VALUES ('zoom','zoom',?,'{}','failed',?,0,0)`,
    id,
    then,
  );
  if (closedAfter !== null)
    await c.run(
      `INSERT INTO attention (id,kind,lesson_id,details,seen_at,resolved_at)
       VALUES ('old','unclear-event',?,'',0,?)`,
      id,
      then + closedAfter,
    );
}

test("a refused Zoom link that Ines has dealt with doesn't keep a later entry open", async () => {
  const c = await unclearMove();
  await refusedLink(c, c.id, 0);
  expect(await answer(c, "done")).toEqual([200, { resolved: true }]);
  expect(await c.concerns()).toEqual([]);
  // What she closed before the link was refused says nothing about it.
  const open = await unclearMove();
  await refusedLink(open, open.id, -1);
  expect(await answer(open, "done")).toEqual([200, { resolved: false }]);
});

test("a refused Zoom link no longer matters once its lesson is cancelled or over", async () => {
  const cancelled = await unclearCancellation();
  await refusedLink(cancelled, cancelled.id, null);
  expect(await answer(cancelled, "done")).toEqual([200, { resolved: true }]);

  const over = await unclearMove();
  await refusedLink(over, over.id, null);
  await over.until(over.at(9, "10:00"));
  expect(await answer(over, "done")).toEqual([200, { resolved: true }]);

  // Another date of the same event still needs the link.
  const series = await unclearMove();
  await refusedLink(series, series.id, null);
  await series.put("next", series.at(20, "10:00"));
  await series.run("UPDATE lessons SET event_id=(SELECT event_id FROM lessons WHERE id<>'next')");
  await series.until(series.at(9, "10:00"));
  expect(await answer(series, "done")).toEqual([200, { resolved: false }]);
});

test("without an answer, an unclear entry stays, and a wrong job answers nothing", async () => {
  const c = await unclearBooking();
  const { entry, doubt } = await doubtOf(c);
  expect((await c.resolve(entry.id)).status).toBe(409);
  expect((await c.resolve(entry.id, { job: "nothing", answer: "done" })).status).toBe(409);
  expect((await c.resolve("nothing", { job: doubt.job, answer: "done" })).status).toBe(404);
  await c.run(
    "INSERT INTO attention (id,kind,details,seen_at) VALUES ('other','unclear-event','',0)",
  );
  expect((await c.resolve("other", { job: doubt.job, answer: "done" })).status).toBe(409);
  expect((await c.resolve(entry.id, { job: doubt.job, answer: "perhaps" })).status).toBe(400);
  expect(await c.lessonOf(c.id)).toMatchObject({ state: "holding" });
  // Repeating the right one is safe.
  const right = () => c.resolve(entry.id, { job: doubt.job, answer: "undone" }, "same-key-1");
  expect((await right()).status).toBe(200);
  expect((await right()).status).toBe(200);
  expect((await c.resolve(entry.id, { job: doubt.job, answer: "done" })).status).toBe(409);
  expect(await c.balances()).toEqual({ p: 5 });
});

test("Ines can't answer for a job that is queued, at work, or still on its way", async () => {
  const c = await unclearBooking();
  const { entry, doubt } = await doubtOf(c);
  const status = async () =>
    (await c.resolve(entry.id, { job: doubt.job, answer: "undone" })).status;
  await c.run("UPDATE calendar_jobs SET lease_id='run',lease_until=?", c.f.env.now() + MINUTE);
  expect(await status()).toBe(409);
  await c.run("UPDATE calendar_jobs SET lease_id=NULL,lease_until=NULL,state='queued'");
  expect(await status()).toBe(409);
  await c.run(
    "UPDATE calendar_jobs SET state='unclear',payload=json_set(payload,'$.progress.landedBy',?)",
    c.f.env.now() + 1,
  );
  expect(await status()).toBe(409);
  // A run that starts right before the answer is committed wins.
  c.f.advance(1);
  c.beforeCommit(() =>
    c.run("UPDATE calendar_jobs SET lease_id='run',lease_until=?", c.f.env.now() + MINUTE),
  );
  expect(await status()).toBe(409);
  c.f.advance(MINUTE);
  // So does one that has started to remove the events by then.
  c.beforeCommit(() =>
    c.run(`UPDATE calendar_jobs SET payload=json_set(payload,'$.progress.undo',json('["x"]'))`),
  );
  expect(await status()).toBe(409);
  expect(await c.lessonOf(c.id)).toMatchObject({ state: "holding" });
  expect(await status()).toBe(200);
});

test("a run that ends after Ines's answer changes nothing", async () => {
  const c = await unclearBooking();
  const { entry, doubt } = await doubtOf(c);
  await connectCalendar(c.f, c.google);
  // It finds the event, but its lease is over before it can say so.
  c.beforeCommit(async () => {
    c.f.advance(3 * MINUTE);
    const answered = await c.resolve(entry.id, { job: doubt.job, answer: "undone" });
    expect(answered.status).toBe(200);
  });
  await c.minutes(15);
  expect(await c.lessonOf(c.id)).toMatchObject({ state: "failed" });
  expect(await slots(c)).toEqual([]);
  expect(await c.balances()).toEqual({ p: 5 });
  expect(await jobs(c)).toEqual([{ kind: "create", state: "failed", payload: "{}" }]);
});

const list = (c: Office, kind: string, lessonId: string | null = null) =>
  c.run(
    "INSERT INTO attention (id,kind,lesson_id,details,seen_at) VALUES ('a',?,?,'',0)",
    kind,
    lessonId,
  );

test.each(["failed-booking", "failed-move", "paid-cancellation", "overlap", "declined"])(
  "Ines closes %s once she has dealt with it",
  async (kind) => {
    const c = await office();
    await c.put("l", c.at(3, "10:00"));
    await list(c, kind, "l");
    expect((await c.resolve("a", { job: "x", answer: "done" })).status).toBe(409);
    const close = () => c.resolve("a", null, "same-key-1");
    expect(await (await close()).json()).toEqual({ resolved: true });
    expect((await close()).status).toBe(200);
    expect(await c.concerns()).toEqual([]);
    expect((await c.resolve("a")).status).toBe(409);
    // The next one is listed again.
    await c.run(
      "INSERT INTO attention (id,kind,lesson_id,details,seen_at) VALUES ('b',?,'l','',0)",
      kind,
    );
  },
);

test.each(["moved-in-google", "deleted-in-google"])(
  "%s stays listed while Google and the platform differ",
  async (kind) => {
    const c = await office();
    await c.put("l", c.at(3, "10:00"));
    await list(c, kind, "l");
    expect((await c.resolve("a")).status).toBe(409);
    c.google.put(event("eventl", c.at(3, "11:00")));
    expect((await c.resolve("a")).status).toBe(409);
    // The start alone isn't enough.
    c.google.put(
      event("eventl", c.at(3, "10:00"), {
        end: { dateTime: new Date(c.at(3, "11:30")).toISOString() },
      }),
    );
    expect((await c.resolve("a")).status).toBe(409);
    c.google.failNext({ status: 503 });
    expect((await c.resolve("a")).status).toBe(503);
    c.google.put(event("eventl", c.at(3, "10:00")));
    expect((await c.resolve("a")).status).toBe(200);
    // It no longer matters once the lesson is over or cancelled.
    c.google.put(event("eventl", c.at(3, "11:00")));
    await c.run("DELETE FROM attention");
    await list(c, kind, "l");
    await c.until(c.at(3, "10:50"));
    expect((await c.resolve("a")).status).toBe(200);
  },
);

test("an unreachable calendar stays listed until it answers", async () => {
  const c = await office();
  await list(c, "calendar-unreachable");
  c.google.failNext({ status: 503 });
  expect((await c.resolve("a")).status).toBe(409);
  c.google.revoke();
  expect((await c.resolve("a")).status).toBe(409);
  await connectCalendar(c.f, c.google);
  expect((await c.resolve("a")).status).toBe(200);
});

test("a malformed unclear job payload fails closed without releasing lesson, slot or credit", async () => {
  const c = await unclearBooking();
  const written = vi.spyOn(console, "error").mockImplementation(() => {});
  onTestFinished(() => {
    written.mockRestore();
  });
  const [entry] = await c.rows("SELECT id FROM attention WHERE kind='unclear-event'");
  const [job] = await c.rows("SELECT id FROM calendar_jobs WHERE state='unclear'");
  const marker = "resolution-secret-marker";
  await c.run(
    "UPDATE calendar_jobs SET payload=json_set(payload,'$.progress',json(?)) WHERE id=?",
    JSON.stringify({ step: marker }),
    String(job?.id),
  );
  const response = await c.resolve(String(entry?.id), {
    job: String(job?.id),
    answer: "undone",
  });
  expect(response.status).toBe(503);
  expect(await c.lessonOf(c.id)).toMatchObject({ state: "holding" });
  expect(await slots(c)).toEqual([c.at(3, "10:00")]);
  expect(await c.balances()).toEqual({ p: 4 });
  expect(await c.concerns()).toEqual([{ kind: "unclear-event", lesson_id: c.id }]);
  const logged = JSON.stringify(written.mock.calls);
  expect(logged).toContain("InvalidJobPayloadError");
  expect(logged).not.toContain(marker);
});
