import { LESSON_MINUTES, type Me } from "@bubblychinese/contracts";
import { expect, test, vi } from "vitest";
import { lessonLink } from "../src/calendar/events";
import { readIntroductions } from "../src/guests";
import { DAY, DOWN, holdCommits, HOUR, MINUTE, NO, PAYMENT, statuses, WAIVER } from "./classroom";
import { CALL, plain, TRIAL, website, type Booked, type Website } from "./visitors";

const ADDRESS = "lena@example.test";
const REFUSED = { status: 409 };
const count = async (c: Website, table: string) =>
  (await c.rows("SELECT count(*) AS n FROM " + table))[0]?.n;
const eventOf = async (c: Website, id: string) => {
  const [row] = await c.rows(`SELECT event_id FROM lessons WHERE id='${id}'`);
  return c.google.read(String(row?.event_id));
};
// Google accepts the question about free times and then does this with the event.
const failEvent = (c: Website, mishap: Parameters<Website["google"]["failNext"]>[0]) => {
  c.google.failNext("none");
  c.google.failNext(mishap);
};

/* Booking */

test("a visitor books a call and gets a private link, but no account", async () => {
  const c = await website();
  const startsAt = c.at(3, "10:00");
  const before = [await count(c, "students"), await count(c, "user")];
  const answer = await c.book(startsAt, { goals: "Order food\nin Taipei" });
  expect(answer.status).toBe(200);
  const [lesson] = await c.rows("SELECT * FROM lessons");
  const link = await lessonLink(c.f.env, String(lesson?.id), true);
  expect(await answer.json()).toEqual({ link, startsAt, state: "booked" });
  expect(await c.rows("SELECT id,name,email,email_key,student_id FROM contacts")).toEqual([
    {
      id: lesson?.contact_id,
      name: "Lena Koch",
      email: "Lena@Example.test",
      email_key: ADDRESS,
      student_id: null,
    },
  ]);
  expect(lesson).toMatchObject({
    kind: "call",
    student_id: null,
    ends_at: startsAt + LESSON_MINUTES.call * MINUTE,
    timezone: "Europe/Berlin",
    cutoff_hours: 24,
    goals: "Order food\nin Taipei",
    payment_method: null,
    state: "booked",
  });
  expect(await c.used()).toEqual([{ email_key: ADDRESS, kind: "call", lesson_id: lesson?.id }]);
  expect([await count(c, "students"), await count(c, "user")]).toEqual(before);
  expect(await eventOf(c, String(lesson?.id))).toMatchObject({
    summary: "Free call: Lena Koch",
    description: expect.stringContaining(link) as unknown,
  });
  expect(await c.rows("SELECT actor,action,reason FROM audit")).toEqual([
    { actor: "guest", action: "guest.book", reason: "Booked on the website" },
  ]);
});

test("a trial names its payment method and waits for the money", async () => {
  const c = await website();
  const { id } = await c.booked(c.at(3, "10:00"), TRIAL);
  expect(await c.lessonOf(id)).toMatchObject({
    kind: "trial",
    name: "Lena Koch",
    email: "Lena@Example.test",
    paymentMethod: "wise",
    outstanding: true,
    endsAt: c.at(3, "10:50"),
  });
  expect((await c.today()).unpaidTrials.items).toMatchObject([{ id }]);
});

test("each address gets one call and one trial, however it is written", async () => {
  const c = await website();
  await c.booked(c.at(3, "10:00"));
  const again = await c.book(c.at(3, "12:00"), { email: "LENA@example.TEST" });
  expect(again.status).toBe(409);
  await c.booked(c.at(3, "14:00"), { ...TRIAL, email: ADDRESS });
  expect((await c.book(c.at(4, "14:00"), TRIAL)).status).toBe(409);
  expect(await count(c, "lessons")).toBe(2);
  // The same person, so Ines has them once.
  expect(await count(c, "contacts")).toBe(1);
  expect((await c.book(c.at(3, "12:00"), { email: "bo@example.test" })).status).toBe(200);
});

test("of two bookings at once with one address, one stays", async () => {
  const c = await website();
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
  const answers = await Promise.all([
    c.book(c.at(3, "10:00")),
    c.book(c.at(4, "10:00"), { email: ADDRESS, name: "Someone else" }),
  ]);
  stop();
  expect(statuses(answers)).toEqual([200, 409]);
  expect(await count(c, "lessons")).toBe(1);
  expect(await count(c, "slots")).toBe(1);
  expect(await count(c, "contacts")).toBe(1);
  expect(await count(c, "calendar_jobs")).toBe(1);
  expect(await c.used()).toHaveLength(1);
});

test("a time taken right before the commit is refused, and nothing is kept", async () => {
  const c = await website();
  await c.pack("p", 0, 30);
  c.beforeCommit(() => c.booked(c.at(3, "10:00"), { email: "bo@example.test" }));
  expect((await c.book(c.at(3, "10:00"))).status).toBe(409);
  expect(await c.used()).toMatchObject([{ email_key: "bo@example.test" }]);
  expect(await count(c, "contacts")).toBe(1);
});

test("every refusal looks the same and changes nothing", async () => {
  const c = await website();
  await c.booked(c.at(3, "10:00"));
  c.appointment("dentist", c.at(5, "10:00"), c.at(5, "11:00"));
  const before = await c.everything();
  const refused = [
    // The address is used, with another name.
    await c.book(c.at(4, "10:00"), { name: "Mallory", goals: "x" }),
    // Another lesson, less than 15 minutes from one, and an appointment.
    await c.book(c.at(3, "10:00"), { email: "bo@example.test" }),
    await c.book(c.at(3, "10:40"), { email: "bo@example.test" }),
    await c.book(c.at(5, "10:30"), { email: "bo@example.test" }),
    // Never offered: outside the hours, within the notice, too far ahead, off the steps.
    await c.book(c.at(4, "20:00"), { email: "bo@example.test" }),
    await c.book(c.at(0, "10:00"), { email: "bo@example.test" }),
    await c.book(c.at(150, "10:00"), { email: "bo@example.test" }),
    await c.book(c.at(4, "10:00") + 1, { email: "bo@example.test" }),
  ];
  const answers = await Promise.all(refused.map((answer) => plain(answer)));
  expect(answers[0]).toMatchObject(REFUSED);
  expect(answers).toEqual(answers.map(() => answers[0]));
  expect(await c.everything()).toEqual(before);
});

test("an address that is known already is answered like a new one", async () => {
  const c = await website();
  await c.f.seedContact("c-old", "old@example.test");
  const answers: object[] = [];
  // A stranger, a student, and a contact, who all ask for the first time.
  for (const [index, email] of [
    "new@example.test",
    "s-mei@example.test",
    "Old@example.test",
  ].entries()) {
    const startsAt = c.at(3 + index, "10:00");
    // oxlint-disable-next-line no-await-in-loop -- each needs the calendar for itself
    const { status, text, headers } = await plain(await c.book(startsAt, { email }));
    answers.push({ status, headers, text: text.replace(/#[^"]+/u, "").replace(/\d{13}/u, "") });
  }
  expect(answers[0]).toMatchObject({ status: 200 });
  expect(answers).toEqual(answers.map(() => answers[0]));
  // Knowing an address is not enough to rename anyone, or to be taken for them.
  expect(await c.rows("SELECT name FROM contacts WHERE id='c-old'")).toEqual([{ name: "Test" }]);
  expect(await c.rows("SELECT name FROM students WHERE id='s-mei'")).toEqual([{ name: "Test" }]);
  expect(await count(c, "contacts")).toBe(4);
});

test("a contact that belongs to a student isn't used for a visitor", async () => {
  const c = await website();
  await c.f.seedContact("c-mei", "lena@example.test");
  await c.run("UPDATE contacts SET student_id='s-mei',name='Lena Koch' WHERE id='c-mei'");
  const { id } = await c.booked(c.at(3, "10:00"));
  const lesson = await c.lessonOf(id);
  expect(lesson.contactId).not.toBe("c-mei");
});

test("only calls and trials with complete, short and plain details are accepted", async () => {
  const c = await website();
  const startsAt = c.at(3, "10:00");
  const wrong: object[] = [
    { kind: "lesson" },
    { kind: "lesson", method: "wise" },
    { kind: "other" },
    // A trial without a way to pay, or with one that doesn't exist.
    { kind: "trial" },
    { ...TRIAL, method: "cash" },
    { name: " " },
    { name: "x".repeat(121) },
    { name: "Lena\nKoch" },
    { name: "Lena \u202Ehcok" },
    { email: "lena" },
    { goals: "x".repeat(1001) },
    { goals: "a\u0000b" },
    { goals: "" },
    { timezone: "Mars/Base" },
    { timezone: "+01:00" },
    { startsAt: "soon" },
  ];
  const answers = await Promise.all(wrong.map((change) => c.book(startsAt, change)));
  expect(answers.map(({ status }) => status)).toEqual(wrong.map(() => 400));
  // Nothing that was sent comes back.
  expect(await answers[6]?.text()).not.toContain("xxx");
  const range = `&from=${startsAt}&to=${startsAt + HOUR}`;
  expect((await c.read("/times?kind=lesson" + range)).status).toBe(400);
  expect((await c.read("/times?kind=call" + range)).status).toBe(200);
  expect(await count(c, "contacts")).toBe(0);
  expect((await c.book(startsAt, { goals: "x".repeat(1000), name: "許小姐" })).status).toBe(200);
});

test("HTML from a visitor is plain text in the calendar", async () => {
  const c = await website();
  const { id } = await c.booked(c.at(3, "10:00"), {
    name: "<b>Lena</b>",
    goals: '<a href="https://evil.example">HSK</a>\nsoon',
  });
  const event = await eventOf(c, id);
  // Google shows a title as it is written.
  expect(event?.summary).toBe("Free call: <b>Lena</b>");
  expect(event?.description).toContain("&lt;b&gt;Lena&lt;/b&gt;");
  expect(event?.description).toContain("HSK&lt;/a&gt;<br>soon");
  expect(event?.description?.match(/<a /gu)).toHaveLength(1);
});

test("outside production Google never writes to the visitor", async () => {
  const c = await website();
  const first = await c.booked(c.at(3, "10:00"));
  expect((await eventOf(c, first.id))?.attendees).toEqual([]);
  c.f.env.MAIL_REDIRECT = "inbox@example.test";
  const second = await c.booked(c.at(4, "10:00"), TRIAL);
  expect((await eventOf(c, second.id))?.attendees).toEqual([{ email: "inbox@example.test" }]);
  expect(JSON.stringify(c.google.requests)).not.toMatch(/lena@/iu);
});

test("while the calendar can't be read, nobody can book", async () => {
  const c = await website();
  await c.booked(c.at(3, "10:00"));
  c.google.revoke();
  // The same for an address that is used and one that isn't.
  expect((await c.book(c.at(4, "10:00"))).status).toBe(503);
  expect((await c.book(c.at(4, "10:00"), { email: "bo@example.test" })).status).toBe(503);
});

test("free times fit the kind, and the terms say how far they go", async () => {
  const c = await website();
  const [from, to] = [c.at(3, "00:00"), c.at(4, "00:00")];
  const times = async (kind: string): Promise<unknown> =>
    (await c.read(`/times?kind=${kind}&from=${from}&to=${to}`)).json();
  expect(await times("call")).toEqual([{ from: c.at(3, "08:00"), to: c.at(3, "19:30") }]);
  expect(await times("trial")).toEqual([{ from: c.at(3, "08:00"), to: c.at(3, "19:10") }]);
  await c.rules({ cutoffHours: 48, weeksAhead: 2 });
  expect(await (await c.read("/terms")).json()).toEqual({
    cutoffHours: 48,
    lastStart: c.f.env.now() + 14 * DAY,
  });
  await c.rules({ zoomUrl: "" });
  expect((await c.read("/terms")).status).toBe(503);
});

/* Repeating a request */

test("a repeated booking gives the same link and is made once", async () => {
  const c = await website();
  const startsAt = c.at(3, "10:00");
  const book = () => c.book(startsAt, {}, { key: "same-key-1" });
  const answers = [...(await Promise.all([book(), book()])), await book()];
  expect(statuses(answers)).toEqual([200, 200, 200]);
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  const bodies = (await Promise.all(answers.map((answer) => answer.json()))) as Booked[];
  expect(new Set(bodies.map(({ link }) => link)).size).toBe(1);
  // The state is the one of the moment, not of the first answer.
  expect(bodies.at(-1)).toMatchObject({ startsAt, state: "booked" });
  expect(await count(c, "lessons")).toBe(1);
  expect((await c.book(startsAt, { name: "Bo" }, { key: "same-key-1" })).status).toBe(409);
});

test("the link's code is kept nowhere and never logged", async () => {
  const c = await website();
  const log = vi.mocked(console.error);
  failEvent(c, DOWN);
  const { token } = await c.booked(c.at(3, "10:00"));
  await c.minutes(1);
  await c.moveIt(token, c.at(4, "10:00"));
  failEvent(c, DOWN);
  await c.cancelIt(token);
  await c.minutes(1);
  expect(await c.show(token)).toMatchObject({ status: 404 });
  const code = token.slice(token.indexOf(".") + 1);
  expect(log.mock.calls.length).toBeGreaterThan(0);
  expect(JSON.stringify(log.mock.calls)).not.toContain(code);
  expect(JSON.stringify(await c.everything())).not.toContain(code);
});

/* What gives an address back */

test("cancelling in time allows another, cancelling late doesn't", async () => {
  const c = await website();
  const first = await c.booked(c.at(3, "10:00"));
  expect((await c.cancelIt(first.token)).status).toBe(200);
  expect(await c.used()).toEqual([]);
  const second = await c.booked(c.at(3, "10:00"));
  await c.pastWindow(second.startsAt);
  // Only after the question.
  expect((await c.cancelIt(second.token)).status).toBe(409);
  expect(await c.shown(second.token)).toMatchObject({ state: "booked", changing: null });
  expect((await c.cancelIt(second.token, true)).status).toBe(200);
  expect(await c.used()).toMatchObject([{ lesson_id: second.id }]);
  expect((await c.book(c.at(5, "10:00"))).status).toBe(409);
});

test("the address is free with the cancellation, not only once Google has it", async () => {
  const c = await website();
  const { token, id } = await c.booked(c.at(3, "10:00"));
  c.google.failNext(DOWN);
  expect(await (await c.cancelIt(token)).json()).toMatchObject({
    state: "booked",
    changing: "cancel",
  });
  expect(await c.used()).toEqual([]);
  // The time isn't, but another one works.
  expect((await c.book(c.at(3, "10:00"))).status).toBe(409);
  const next = await c.booked(c.at(4, "10:00"));
  await c.minutes(1);
  expect(await c.rows(`SELECT state FROM lessons WHERE id='${id}'`)).toEqual([
    { state: "cancelled" },
  ]);
  expect(await c.used()).toMatchObject([{ lesson_id: next.id }]);
});

test("if Ines cancels, the address is free unless she uses up the lesson", async () => {
  const c = await website();
  const call = await c.booked(c.at(3, "10:00"));
  const trial = await c.booked(c.at(4, "10:00"), TRIAL);
  // However late it is.
  await c.pastWindow(call.startsAt);
  expect((await c.cancelFor(call.id)).status).toBe(200);
  expect((await c.cancelFor(trial.id, true)).status).toBe(200);
  expect(await c.used()).toEqual([{ email_key: ADDRESS, kind: "trial", lesson_id: trial.id }]);
  expect((await c.book(c.at(6, "10:00"))).status).toBe(200);
  expect((await c.book(c.at(7, "10:00"), TRIAL)).status).toBe(409);
});

test("a booking that Google refuses gives the address back at once", async () => {
  const c = await website();
  failEvent(c, NO);
  const { token, state } = await c.booked(c.at(3, "10:00"));
  expect(state).toBe("failed");
  expect(await c.used()).toEqual([]);
  expect(await c.shown(token)).toMatchObject({ state: "failed", startsAt: c.at(3, "10:00") });
  expect((await c.book(c.at(3, "10:00"))).status).toBe(200);
  expect(await c.concerns()).toMatchObject([{ kind: "failed-booking" }]);
});

/* The private link */

test("the link shows what the page needs and nothing else", async () => {
  const c = await website();
  const startsAt = c.at(3, "10:00");
  const { token, id } = await c.booked(startsAt, { ...TRIAL, goals: "HSK 3" });
  const expected = {
    kind: "trial",
    startsAt,
    endsAt: startsAt + 50 * MINUTE,
    timezone: "Europe/Berlin",
    state: "booked",
    changing: null,
    freeUntil: startsAt - DAY,
    payment: "open",
  };
  expect(await c.shown(token)).toEqual(expected);
  await c.settle(id, PAYMENT);
  expect(await c.shown(token)).toEqual({ ...expected, payment: "paid" });
  await c.run("DELETE FROM settlements");
  await c.settle(id, WAIVER);
  expect(await c.shown(token)).toEqual({ ...expected, payment: null });
  const call = await c.booked(c.at(4, "10:00"));
  expect(await c.shown(call.token)).toMatchObject({ kind: "call", payment: null });
});

test("a wrong link is not found before anything is read", async () => {
  const c = await website();
  const { token, id } = await c.booked(c.at(3, "10:00"));
  const other = await c.booked(c.at(4, "10:00"), { email: "bo@example.test" });
  const [, code = ""] = token.split(".");
  const wrong = [
    "",
    id,
    code,
    id + "." + code.slice(0, -2) + "AA",
    other.id + "." + code,
    token + "x",
    "x".repeat(5000),
  ];
  const { DB } = c.f.env;
  c.f.env.DB = new Proxy(DB, {
    get: () => {
      throw new Error("The database was asked");
    },
  });
  const answers = await Promise.all(
    wrong.flatMap((value) => [
      c.show(value),
      c.moveIt(value, c.at(5, "10:00")),
      c.cancelIt(value, true),
      c.guest("/booking/times", { token: value, from: c.at(3, "00:00"), to: c.at(4, "00:00") }),
    ]),
  );
  c.f.env.DB = DB;
  expect(new Set(answers.map(({ status }) => status))).toEqual(new Set([404]));
  expect((await c.show(token)).status).toBe(200);
});

test("a link never reaches a student's lesson", async () => {
  const c = await website();
  await c.pack("p", 0, 30);
  await c.put("own", c.at(5, "10:00"));
  const link = await lessonLink(c.f.env, "own", true);
  const token = link.slice(link.indexOf("#") + 1);
  expect((await c.show(token)).status).toBe(404);
  expect((await c.moveIt(token, c.at(6, "10:00"))).status).toBe(404);
  expect((await c.cancelIt(token)).status).toBe(404);
});

test("a link changes its own booking only", async () => {
  const c = await website();
  const mine = await c.booked(c.at(3, "10:00"));
  const other = await c.booked(c.at(4, "10:00"), { email: "bo@example.test" });
  const before = await c.shown(other.token);
  expect((await c.moveIt(mine.token, c.at(5, "10:00"))).status).toBe(200);
  expect((await c.cancelIt(mine.token)).status).toBe(200);
  expect(await c.shown(other.token)).toEqual(before);
});

test("opening the link changes nothing", async () => {
  const c = await website();
  const { token } = await c.booked(c.at(3, "10:00"));
  const before = await c.everything();
  const asked = c.google.requests.length;
  await Promise.all([c.show(token), c.show(token)]);
  expect(await c.everything()).toEqual(before);
  expect(c.google.requests).toHaveLength(asked);
  expect((await c.read("/booking")).status).toBe(404);
});

test("the link ends with the cancellation, whoever cancels", async () => {
  const c = await website();
  const mine = await c.booked(c.at(3, "10:00"));
  const hers = await c.booked(c.at(4, "10:00"), TRIAL);
  const late = await c.booked(c.at(5, "10:00"), { email: "bo@example.test" });
  // Even while Google hasn't confirmed it.
  c.google.failNext(DOWN);
  await c.cancelIt(mine.token, false, { key: "same-key-1" });
  expect((await c.show(mine.token)).status).toBe(404);
  expect((await c.moveIt(mine.token, c.at(6, "10:00"))).status).toBe(404);
  expect((await c.cancelIt(mine.token)).status).toBe(404);
  // A request that is repeated still hears that it worked.
  expect((await c.cancelIt(mine.token, false, { key: "same-key-1" })).status).toBe(200);
  await c.cancelFor(hers.id);
  expect((await c.show(hers.token)).status).toBe(404);
  await c.pastWindow(late.startsAt);
  await c.cancelIt(late.token, true);
  expect((await c.show(late.token)).status).toBe(404);
});

test("the link ends at the end of the lesson", async () => {
  const c = await website();
  const { token, startsAt } = await c.booked(c.at(3, "10:00"));
  const end = startsAt + LESSON_MINUTES.call * MINUTE;
  await c.until(end - 1);
  expect(await c.shown(token)).toMatchObject({ state: "booked" });
  // It has begun, so nothing can be changed any more.
  expect((await c.cancelIt(token, true)).status).toBe(409);
  await c.until(end);
  expect((await c.show(token)).status).toBe(404);
  expect((await c.cancelIt(token, true)).status).toBe(404);
});

test("the link shows a booking that is still being confirmed", async () => {
  const c = await website();
  failEvent(c, DOWN);
  const { token, state } = await c.booked(c.at(3, "10:00"));
  expect(state).toBe("holding");
  expect(await c.shown(token)).toMatchObject({ state: "holding" });
  expect((await c.cancelIt(token)).status).toBe(409);
  await c.minutes(1);
  expect(await c.shown(token)).toMatchObject({ state: "booked" });
});

/* Moving and cancelling */

test("a visitor moves in time, over the old time too, and keeps the link", async () => {
  const c = await website();
  const { token, startsAt } = await c.booked(c.at(3, "10:00"));
  const range = { from: c.at(3, "09:30"), to: c.at(3, "10:30") };
  // For anyone else its time is taken.
  expect(await (await c.read(`/times?kind=call&from=${range.from}&to=${range.to}`)).json()).toEqual(
    [],
  );
  expect(await (await c.guest("/booking/times", { token, ...range })).json()).toEqual([range]);
  const later = startsAt + 10 * MINUTE;
  await c.until(startsAt - DAY);
  const answer = await c.moveIt(token, later + DAY);
  expect(answer.status).toBe(200);
  expect(await answer.json()).toMatchObject({ startsAt: later + DAY, freeUntil: later });
  expect(await c.shown(token)).toMatchObject({ startsAt: later + DAY });
  expect((await c.moveIt(token, later + DAY)).status).toBe(400);
  expect((await c.moveIt(token, c.at(5, "20:00"))).status).toBe(400);
  expect(await c.rows("SELECT actor,reason FROM audit WHERE action='lesson.move'")).toEqual([
    { actor: "guest", reason: "Moved by the visitor" },
  ]);
  expect(await c.used()).toHaveLength(1);
});

test("a visitor can't move late", async () => {
  const c = await website();
  const { token, startsAt } = await c.booked(c.at(3, "10:00"));
  await c.pastWindow(startsAt);
  expect((await c.moveIt(token, c.at(5, "10:00"))).status).toBe(409);
  expect(await c.shown(token)).toMatchObject({ startsAt });
});

test("a move that Google refuses keeps the old time", async () => {
  const c = await website();
  const { token, startsAt } = await c.booked(c.at(3, "10:00"));
  c.google.failNext("none");
  c.google.failNext("none");
  c.google.failNext(NO);
  expect(await (await c.moveIt(token, c.at(5, "10:00"))).json()).toMatchObject({
    startsAt,
    changing: null,
  });
  expect(await c.concerns()).toMatchObject([{ kind: "failed-move" }]);
});

test("a cancelled trial that was paid is on Ines's list", async () => {
  const c = await website();
  const paid = await c.booked(c.at(3, "10:00"), TRIAL);
  const open = await c.booked(c.at(4, "10:00"), { ...TRIAL, email: "bo@example.test" });
  await c.settle(paid.id, PAYMENT);
  await c.cancelIt(paid.token);
  await c.cancelIt(open.token);
  expect(await c.concerns()).toEqual([{ kind: "paid-cancellation", lesson_id: paid.id }]);
  // Nothing is owed for what was cancelled in time.
  expect((await c.today()).unpaidTrials.items).toEqual([]);
});

test("a trial cancelled late still has to be paid", async () => {
  const c = await website();
  const { id, token, startsAt } = await c.booked(c.at(3, "10:00"), TRIAL);
  await c.pastWindow(startsAt);
  expect(await (await c.cancelIt(token, true)).json()).toMatchObject({
    state: "cancelled",
    payment: "open",
  });
  expect((await c.today()).unpaidTrials.items).toMatchObject([{ id, outcome: "late" }]);
  expect(await c.rows("SELECT actor,reason FROM audit WHERE action='lesson.cancel'")).toEqual([
    { actor: "guest", reason: "Cancelled late by the visitor" },
  ]);
});

/* Limits and the way in */

const sorted = async (requests: number, next: (index: number) => Promise<Response>) => {
  const answers = [];
  for (let index = 0; index < requests; index += 1)
    // oxlint-disable-next-line no-await-in-loop -- in the order in which they are counted
    answers.push((await next(index)).status);
  return answers;
};

test("the eleventh booking in ten minutes from one source has to wait", async () => {
  const c = await website();
  const next = (index: number) =>
    c.book(c.at(3 + index, "10:00"), { email: index + "@example.test" }, { source: "one" });
  expect(await sorted(11, next)).toEqual([...Array.from({ length: 10 }, () => 200), 429]);
  expect(await count(c, "lessons")).toBe(10);
  expect((await c.book(c.at(20, "10:00"), {}, { source: "two" })).status).toBe(200);
  // A repeated request was counted already.
  const key = "same-key-1";
  await c.book(c.at(21, "10:00"), TRIAL, { source: "three", key });
  const again = () => c.book(c.at(21, "10:00"), TRIAL, { source: "three", key });
  expect(new Set(await sorted(11, again))).toEqual(new Set([200]));
  c.f.advance(10 * MINUTE);
  expect((await next(12)).status).toBe(200);
});

test("nobody can send many invitations to one address", async () => {
  const c = await website();
  const answers = await sorted(11, () => c.book(c.at(3, "10:00"), { email: "x@example.test" }));
  expect(answers.slice(0, 10)).toEqual([200, ...Array.from({ length: 9 }, () => 409)]);
  expect(answers[10]).toBe(429);
});

test("looking, moving and cancelling are limited apart from booking", async () => {
  const c = await website();
  const { token } = await c.booked(c.at(3, "10:00"));
  const source = { source: "one" };
  const unchanged = () => c.moveIt(token, c.at(3, "10:00"), source);
  expect((await sorted(11, unchanged)).slice(9)).toEqual([400, 429]);
  // Enough for a page that waits for Google, but not without end.
  const looks = await sorted(101, () => c.show(token, source));
  expect(looks.slice(99)).toEqual([200, 429]);
  const terms = await sorted(61, () => c.read("/terms", "one"));
  expect(terms.slice(59)).toEqual([200, 429]);
  expect((await c.cancelIt(token, false, source)).status).toBe(200);
});

test("only the website reaches any of it", async () => {
  const c = await website();
  const { token } = await c.booked(c.at(3, "10:00"));
  const startsAt = c.at(5, "10:00");
  const bodies: [string, object][] = [
    ["/bookings", { ...CALL, email: "bo@example.test", startsAt }],
    ["/booking", { token }],
    ["/booking/times", { token, from: startsAt, to: startsAt }],
    ["/booking/move", { token, startsAt }],
    ["/booking/cancel", { token, acceptLate: true }],
  ];
  const ask = (site: "members" | "admin") =>
    bodies
      .map(([path, body]) => c.guest(path, body, { site }))
      .concat(
        ["/terms", `/times?kind=call&from=${startsAt}&to=${startsAt}`].map((path) =>
          c.f.request("/api/v1/guest" + path, undefined, site),
        ),
      );
  const answers = await Promise.all([...ask("members"), ...ask("admin")]);
  expect(new Set(answers.map(({ status }) => status))).toEqual(new Set([403]));
  // Nor does another site through a visitor's browser.
  const foreign = new Request("https://public.example.test/api/v1/guest/booking/cancel", {
    method: "POST",
    headers: { "x-academy-site": "public", origin: "https://evil.example" },
  });
  const { handle } = await import("../src/index");
  expect((await handle(foreign, c.f.env)).status).toBe(403);
  expect(await c.shown(token)).toMatchObject({ state: "booked" });
});

/* Ines decides who gets another one */

const FREE = { state: "free", lesson: null };
const uses = (c: Website, email: string) => c.post("/introductions", { email });
const setUsed = (c: Website, kind: string, used: boolean, email = ADDRESS, key?: string) =>
  c.ines("/admin/introductions", "PATCH", { email, kind, used }, key);

test("Ines marks an address as used before it has ever booked", async () => {
  const c = await website();
  expect(await (await uses(c, "Lena@example.test")).json()).toEqual({ call: FREE, trial: FREE });
  const answer = await setUsed(c, "call", true, "LENA@example.test");
  expect(await answer.json()).toEqual({ call: { state: "used", lesson: null }, trial: FREE });
  // Once more changes nothing.
  expect((await setUsed(c, "call", true)).status).toBe(200);
  expect(await c.used()).toEqual([{ email_key: ADDRESS, kind: "call", lesson_id: null }]);
  expect((await c.book(c.at(3, "10:00"))).status).toBe(409);
  expect((await c.book(c.at(3, "10:00"), TRIAL)).status).toBe(200);
  expect(await count(c, "students")).toBe(2);
  const audit = await c.rows("SELECT actor,reason,target FROM audit WHERE actor='ines'");
  expect(audit).toMatchObject([{ reason: "Marked the free call as used" }]);
  expect(JSON.stringify(audit)).not.toContain("example");
});

test("Ines allows another one after the first", async () => {
  const c = await website();
  const { id, startsAt } = await c.booked(c.at(3, "10:00"));
  const lesson = { id, startsAt };
  await c.until(startsAt + HOUR);
  expect(await (await uses(c, ADDRESS)).json()).toEqual({
    call: { state: "used", lesson },
    trial: FREE,
  });
  const answer = await setUsed(c, "call", false);
  expect(await answer.json()).toEqual({ call: FREE, trial: FREE });
  expect((await setUsed(c, "call", false)).status).toBe(200);
  expect((await c.book(c.at(6, "10:00"))).status).toBe(200);
});

test("while a booking is ahead, another one has to wait for its cancellation", async () => {
  const c = await website();
  const { id, startsAt } = await c.booked(c.at(3, "10:00"));
  const booked = { call: { state: "booked", lesson: { id, startsAt } }, trial: FREE };
  expect(await (await uses(c, ADDRESS)).json()).toEqual(booked);
  expect((await setUsed(c, "call", false)).status).toBe(409);
  // It is used already, so that changes nothing.
  expect(await (await setUsed(c, "call", true)).json()).toEqual(booked);
  expect(await c.used()).toMatchObject([{ lesson_id: id }]);
  await c.cancelFor(id, true);
  expect(await (await uses(c, ADDRESS)).json()).toMatchObject({ call: { state: "used" } });
  expect((await setUsed(c, "call", false)).status).toBe(200);
  expect((await c.book(c.at(3, "10:00"))).status).toBe(200);
});

test("a visitor who books at that moment isn't given another one", async () => {
  const c = await website();
  await setUsed(c, "call", true);
  c.beforeCommit(async () => {
    await c.run("DELETE FROM introductions");
    await c.booked(c.at(3, "10:00"));
  });
  expect((await setUsed(c, "call", false)).status).toBe(409);
  expect(await c.used()).toMatchObject([
    { kind: "call", lesson_id: expect.any(String) as unknown },
  ]);
});

test("a repeated decision isn't made again", async () => {
  const c = await website();
  await setUsed(c, "call", true);
  await setUsed(c, "call", false, ADDRESS, "same-key-1");
  await setUsed(c, "call", true);
  expect(await (await setUsed(c, "call", false, ADDRESS, "same-key-1")).json()).toMatchObject({
    call: { state: "used" },
  });
});

test("only Ines asks or decides about addresses", async () => {
  const c = await website();
  const body = { email: ADDRESS, kind: "call", used: true };
  expect((await c.mei("/admin/introductions", "PATCH", body)).status).toBe(403);
  const asked = await Promise.all(
    (["public", "members", "admin"] as const).map((site) =>
      c.f.request(
        "/api/v1/admin/introductions",
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ email: ADDRESS }),
        },
        site,
      ),
    ),
  );
  expect(asked.map(({ status }) => status)).toEqual([403, 403, 401]);
  // Even if a request came through by mistake.
  const member: Me = { userId: "mei", portal: "members", roles: ["member"], studentId: "s-mei" };
  await expect(readIntroductions(c.f.env, member, ADDRESS)).rejects.toMatchObject({
    tag: "Forbidden",
  });
  expect((await setUsed(c, "lesson", true)).status).toBe(400);
  expect((await setUsed(c, "call", true, "lena")).status).toBe(400);
  expect(await c.used()).toEqual([]);
});
