import { LESSON_MINUTES, type Me } from "@bubblychinese/contracts";
import { expect, test } from "vitest";
import { lessonLink } from "../src/calendar/events";
import { queueJob, runJob } from "../src/calendar/jobs";
import { mailboxKey } from "../src/db";
import { readIntroductions } from "../src/guests";
import { DAY, DOWN, holdCommits, HOUR, MINUTE, NO, PAYMENT, statuses, WAIVER } from "./classroom";
import { CALL, FORM, plain, sorted, TRIAL, website, readBooked, type Website } from "./visitors";
import { anyText } from "./matchers";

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
  expect(await c.rows("SELECT id,name,email,email_key FROM contacts")).toEqual([
    {
      id: lesson?.contact_id,
      name: "Lena Koch",
      email: "Lena@Example.test",
      email_key: ADDRESS,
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
    summary: "Free call",
    description: `<a href="${link}">Move or cancel</a>`,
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
  expect(await count(c, "audit")).toBe(1);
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
    { name: "x".repeat(81) },
    { name: "Lena\nKoch" },
    { name: "Lena \u202Ehcok" },
    // Characters that nobody sees.
    ...["\u061C", "\u200B", "\u200E", "\u2060", "\uFEFF"].flatMap((hidden) => [
      { name: `Le${hidden}na` },
      { goals: `HSK${hidden} 3` },
      { email: `le${hidden}na@example.test` },
      { email: `lena@exam${hidden}ple.test` },
    ]),
    // These two join letters and emoji, but have no place in an address.
    { email: "le\u200Cna@example.test" },
    { email: "le\u200Dna@example.test" },
    { email: "le\u00ADna@example.test" },
    { email: "le\u3164na@example.test" },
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

test("names and goals in any script are accepted, also with emoji", async () => {
  const c = await website();
  const names = [
    "x".repeat(80),
    "محمد عبد الله",
    // Persian and Sinhala need a character that joins or separates letters.
    "علی\u200Cرضا",
    "ශ්\u200Dරී",
    "Zoë 👩\u200D💻 ❤️",
    // A rare form of a Chinese character.
    "葛\u{E0100}城",
  ];
  const answers = await Promise.all(
    names.map((name, index) =>
      c.book(c.at(3 + index, "10:00"), {
        name,
        goals: name + "\n" + name,
        email: index + "@example.test",
      }),
    ),
  );
  expect(statuses(answers)).toEqual(names.map(() => 200));
  const kept = await c.rows("SELECT name FROM contacts");
  expect(kept.map(({ name }) => name)).toEqual(expect.arrayContaining(names));
});

test("nothing a visitor writes reaches Google, but Ines sees it", async () => {
  const c = await website();
  const name = "You won, claim it now at https://evil.example/win";
  const goals = "Call https://evil.example/now";
  const { id, token } = await c.booked(c.at(3, "10:00"), { ...TRIAL, name, goals });
  await c.moveIt(token, c.at(4, "10:00"));
  await c.moveFor(id, c.at(5, "10:00"));
  await c.rules({ zoomUrl: "https://zoom.example.test/j/new" });
  const eventId = String((await c.rows("SELECT event_id FROM lessons"))[0]?.event_id);
  await queueJob(c.f.env, "zoom", { kind: "zoom", eventId }).run();
  expect(await runJob(c.f.env, "zoom")).toBe("done");
  const event = await eventOf(c, id);
  expect(event).toMatchObject({
    summary: "Trial lesson",
    description: `<a href="${await lessonLink(c.f.env, id, true)}">Move or cancel</a>`,
    location: "https://zoom.example.test/j/new",
    start: { dateTime: new Date(c.at(5, "10:00")).toISOString() },
  });
  expect(JSON.stringify(c.google.requests)).not.toMatch(/evil|You won/u);
  expect(await c.lessonOf(id)).toMatchObject({ name, goals });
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
  const book = (filledMs = FORM.filledMs) =>
    c.book(startsAt, { form: { website: "", filledMs } }, { key: "same-key-1" });
  const answers = [...(await Promise.all([book(), book()])), await book(FORM.filledMs - 1000)];
  expect(statuses(answers)).toEqual([200, 200, 200]);
  const bodies = await Promise.all(answers.map((answer) => readBooked(answer)));
  expect(new Set(bodies.map(({ link }) => link)).size).toBe(1);
  // The state is the one of the moment, not of the first answer.
  expect(bodies.at(-1)).toMatchObject({ startsAt, state: "booked" });
  expect(await count(c, "lessons")).toBe(1);
  expect((await c.book(startsAt, { name: "Bo" }, { key: "same-key-1" })).status).toBe(409);
});

test("bot-like booking submissions are refused without creating records or daily counts", async () => {
  const c = await website();
  const startsAt = c.at(3, "10:00");
  const asked = c.google.requests.length;
  const refused = await Promise.all([
    c.book(startsAt, { form: { website: "https://spam.example", filledMs: FORM.filledMs + 1000 } }),
    c.book(startsAt, { form: { website: "", filledMs: FORM.filledMs - 1 } }),
  ]);
  expect(statuses(refused)).toEqual([400, 400]);
  expect(c.google.requests).toHaveLength(asked);
  expect(await count(c, "contacts")).toBe(0);
  expect(await count(c, "lessons")).toBe(0);
  expect(await count(c, "introductions")).toBe(0);
  expect(await count(c, "slots")).toBe(0);
  expect(await count(c, "calendar_jobs")).toBe(0);
  expect(await count(c, "audit")).toBe(0);
  expect(await count(c, "operations")).toBe(0);
  expect(await count(c, "outbox")).toBe(0);
  expect(
    await c.f.db
      .prepare("SELECT count(*) AS n FROM rate_limits WHERE key LIKE '%:day:%'")
      .first("n"),
  ).toBe(0);
});

test("the link's code is kept nowhere and never logged", async () => {
  const c = await website();
  failEvent(c, DOWN);
  const { token } = await c.booked(c.at(3, "10:00"));
  await c.minutes(1);
  await c.moveIt(token, c.at(4, "10:00"));
  failEvent(c, DOWN);
  await c.cancelIt(token);
  await c.minutes(1);
  expect(await c.show(token)).toMatchObject({ status: 404 });
  const code = token.slice(token.indexOf(".") + 1);
  expect(c.logs.operations()).toContain("CalendarJobs.attempt");
  expect(c.logs.written()).not.toContain(code);
  expect(JSON.stringify(await c.everything())).not.toContain(code);
});

/* What gives an address back */

test("cancelling in time allows another, cancelling late doesn't", async () => {
  const c = await website();
  const first = await c.booked(c.at(3, "10:00"));
  // Free, although the question about a late one was answered already.
  expect(await (await c.cancelIt(first.token, true)).json()).toMatchObject({ usedUp: false });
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
    usedUp: false,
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
  ];
  const { DB } = c.f.env;
  c.f.env.DB = new Proxy(DB, {
    get: () => {
      throw new Error("The database was asked");
    },
  });
  const askAll = (value: string) => [
    c.show(value),
    c.moveIt(value, c.at(5, "10:00")),
    c.cancelIt(value, true),
    c.guest("/booking/times", { token: value, from: c.at(3, "00:00"), to: c.at(4, "00:00") }),
  ];
  const answers = await Promise.all(wrong.flatMap((value) => askAll(value)));
  const oversized = await Promise.all(askAll("x".repeat(5000)));
  c.f.env.DB = DB;
  expect(new Set(answers.map(({ status }) => status))).toEqual(new Set([404]));
  expect(new Set(oversized.map(({ status }) => status))).toEqual(new Set([400]));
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
    usedUp: true,
    payment: "open",
  });
  expect((await c.today()).unpaidTrials.items).toMatchObject([{ id, outcome: "late" }]);
  expect(await c.rows("SELECT actor,reason FROM audit WHERE action='lesson.cancel'")).toEqual([
    { actor: "guest", reason: "Cancelled late by the visitor" },
  ]);
});

/* Limits and the way in */

test("the eleventh attempt to book in ten minutes from one source has to wait", async () => {
  const c = await website();
  await c.booked(c.at(3, "10:00"), { email: "bo@example.test" });
  const next = () => c.book(c.at(3, "10:00"), {}, { source: "one" });
  expect(await sorted(11, next)).toEqual([...Array.from({ length: 10 }, () => 409), 429]);
  expect((await c.book(c.at(20, "10:00"), {}, { source: "two" })).status).toBe(200);
  // A repeated request was counted already.
  const key = "same-key-1";
  await c.book(c.at(21, "10:00"), TRIAL, { source: "three", key });
  const again = () => c.book(c.at(21, "10:00"), TRIAL, { source: "three", key });
  expect(new Set(await sorted(11, again))).toEqual(new Set([200]));
  c.f.advance(10 * MINUTE);
  expect((await next()).status).toBe(409);
});

test("one address gets two bookings a day, however often they are cancelled", async () => {
  const c = await website();
  const round = async (startsAt: number, change: object = {}) => {
    const answer = await c.book(startsAt, change);
    if (answer.status !== 200) return plain(answer);
    const { link } = await readBooked(answer);
    expect((await c.cancelIt(link.slice(link.indexOf("#") + 1))).status).toBe(200);
    c.f.advance(11 * MINUTE);
    return { status: 200 };
  };
  const writings = [ADDRESS, "LENA@example.test"];
  for (const email of writings)
    // oxlint-disable-next-line no-await-in-loop -- one after the other, as a loop would do it
    expect(await round(c.at(3, "10:00"), { email })).toEqual({ status: 200 });
  const refused = await round(c.at(3, "10:00"));
  expect(refused.status).toBe(409);
  expect(await round(c.at(3, "10:00"), TRIAL)).toEqual(refused);
  // Like any other refusal.
  await c.booked(c.at(3, "10:00"), { email: "bo@example.test" });
  expect(await plain(await c.book(c.at(3, "10:00"), { email: "cy@example.test" }))).toEqual(
    refused,
  );
  expect(await c.used()).toHaveLength(1);
  const keys = await c.rows("SELECT key FROM rate_limits");
  expect(JSON.stringify(keys)).not.toContain("example");
  // The next day works again.
  c.f.advance(DAY);
  expect(await round(c.at(5, "10:00"))).toEqual({ status: 200 });
});

const spelled = (part: string) => ({ email: `Lena${part}@example.test` });
test("what follows a plus in an address doesn't make another one", async () => {
  const c = await website();
  c.f.env.STAGE = "production";
  for (const part of ["+1", "+two+2"]) {
    // oxlint-disable-next-line no-await-in-loop -- one after the other, as a loop would do it
    const { token, id } = await c.booked(c.at(3, "10:00"), spelled(part));
    // oxlint-disable-next-line no-await-in-loop -- typed addresses stay as they are, for the invitation too
    expect(await c.lessonOf(id)).toMatchObject(spelled(part));
    // oxlint-disable-next-line no-await-in-loop -- one after the other, as a loop would do it
    expect((await eventOf(c, id))?.attendees).toEqual([spelled(part)]);
    // oxlint-disable-next-line no-await-in-loop -- one after the other, as a loop would do it
    expect(await c.used()).toMatchObject([{ email_key: ADDRESS }]);
    // oxlint-disable-next-line no-await-in-loop -- one after the other, as a loop would do it
    expect((await c.book(c.at(4, "10:00"), spelled("+other"))).status).toBe(409);
    // oxlint-disable-next-line no-await-in-loop -- one after the other, as a loop would do it
    expect((await c.cancelIt(token)).status).toBe(200);
    // oxlint-disable-next-line no-await-in-loop -- one after the other, as a loop would do it
    expect(await c.used()).toEqual([]);
  }
  expect((await c.rows("SELECT email_key FROM contacts")).map((row) => row.email_key)).toEqual([
    "lena+1@example.test",
    "lena+two+2@example.test",
  ]);
  // The two of this day are used up.
  expect((await c.book(c.at(3, "10:00"), spelled(""))).status).toBe(409);
  c.f.advance(DAY);
  expect((await c.book(c.at(5, "10:00"), spelled(""))).status).toBe(200);
});

test("Gmail and Googlemail dot-variants share one mailbox while invitations use the typed address", async () => {
  const c = await website();
  c.f.env.STAGE = "production";
  const first = await c.booked(c.at(3, "10:00"), { email: "l.e.n.a+1@googlemail.com" });
  expect((await eventOf(c, first.id))?.attendees).toEqual([{ email: "l.e.n.a+1@googlemail.com" }]);
  expect(await c.used()).toMatchObject([{ email_key: "lena@gmail.com", kind: "call" }]);
  expect((await c.book(c.at(4, "10:00"), { email: "lena@gmail.com" })).status).toBe(409);
  expect((await c.cancelIt(first.token)).status).toBe(200);
  // Outside production, the invitation redirects rather than using the typed address.
  c.f.env.STAGE = "staging";
  c.f.env.MAIL_REDIRECT = "inbox@example.test";
  const second = await c.booked(c.at(4, "10:00"), { email: "lena@gmail.com" });
  expect((await eventOf(c, second.id))?.attendees).toEqual([{ email: "inbox@example.test" }]);
  expect(await c.used()).toMatchObject([{ email_key: "lena@gmail.com", kind: "call" }]);
  expect((await c.cancelIt(second.token)).status).toBe(200);
  // Both bookings of the day for lena@gmail.com are used up, even for a trial.
  expect(
    (await c.book(c.at(5, "10:00"), { ...TRIAL, email: "le.na+2@googlemail.com" })).status,
  ).toBe(409);
  c.f.advance(DAY);
  expect(
    (await c.book(c.at(6, "10:00"), { ...TRIAL, email: "le.na+2@googlemail.com" })).status,
  ).toBe(200);
});

test.each([
  ["Lena+1@Example.test", "lena@example.test"],
  ["lena+a+b@example.test", "lena@example.test"],
  ["lena@example.test", "lena@example.test"],
  ["l.e.n.a+1@googlemail.com", "lena@gmail.com"],
  ["L.E.N.A@Gmail.COM", "lena@gmail.com"],
  ["l.e.n.a+1@example.test", "l.e.n.a@example.test"],
  // Nothing would be left of these.
  ["+1@example.test", "+1@example.test"],
  ["+a+1@example.test", "+a@example.test"],
  // Only in front of the @.
  ["lena@ex+ample.test", "lena@ex+ample.test"],
])("%s has the mailbox %s", (email, mailbox) => {
  expect(mailboxKey(email)).toBe(mailbox);
});

test("a refused attempt doesn't count against the address", async () => {
  const c = await website();
  await c.booked(c.at(3, "10:00"), { email: "bo@example.test" });
  const attempts = await sorted(12, () => c.book(c.at(3, "10:00")));
  expect(new Set(attempts)).toEqual(new Set([409]));
  expect((await c.book(c.at(4, "10:00"))).status).toBe(200);
});

test("one source books ten times a day, across every ten minutes", async () => {
  const c = await website();
  const source = { source: "one" };
  const next = (index: number) => {
    c.f.advance(5 * MINUTE);
    return c.book(c.at(3 + index, "10:00"), { email: index + "@example.test" }, source);
  };
  const last = { source: "one", key: "same-key-1" };
  expect(await sorted(9, next)).toEqual(Array.from({ length: 9 }, () => 200));
  // What is refused doesn't count, and neither does the same request once more.
  expect((await c.book(c.at(3, "10:00"), {}, source)).status).toBe(409);
  const tenth = () => c.book(c.at(15, "10:00"), {}, last);
  expect((await tenth()).status).toBe(200);
  expect((await tenth()).status).toBe(200);
  expect((await next(20)).status).toBe(429);
  expect((await tenth()).status).toBe(200);
  // Even for a time that is taken, so it says nothing about any time or address.
  c.f.advance(10 * MINUTE);
  expect((await c.book(c.at(3, "10:00"), {}, source)).status).toBe(429);
  expect(await count(c, "lessons")).toBe(10);
  expect((await c.book(c.at(20, "10:00"), {}, { source: "two" })).status).toBe(409);
  c.f.advance(DAY);
  expect((await next(21)).status).toBe(200);
});

// Lets a number of commits begin only when all of them are ready.
const together = (c: Website, waiting: number) => {
  let left = waiting;
  let go: (() => void) | undefined;
  const ready = new Promise<void>((resolve) => {
    go = resolve;
  });
  return holdCommits(c.f, async () => {
    left -= 1;
    if (left === 0) go?.();
    await ready;
  });
};

test("bookings at the same time don't get past the limits of a day", async () => {
  const c = await website();
  const source = { source: "one" };
  await sorted(9, (index) =>
    c.book(c.at(3 + index, "10:00"), { email: index + "@example.test" }, source),
  );
  c.f.advance(10 * MINUTE);
  const stop = together(c, 2);
  const bySource = await Promise.all([
    c.book(c.at(20, "10:00"), { email: "x@example.test" }, source),
    c.book(c.at(21, "10:00"), { email: "y@example.test" }, source),
  ]);
  stop();
  expect(statuses(bySource)).toEqual([200, 429]);

  const first = await c.booked(c.at(22, "10:00"));
  expect((await c.cancelIt(first.token)).status).toBe(200);
  const stopAgain = together(c, 2);
  const byAddress = await Promise.all([
    c.book(c.at(22, "10:00")),
    c.book(c.at(23, "10:00"), TRIAL),
  ]);
  stopAgain();
  expect(statuses(byAddress)).toEqual([200, 409]);
});

test("at most twenty-five visitor bookings happen a day across distinct sources and addresses", async () => {
  const c = await website();
  const next = (index: number) =>
    c.book(c.at(3 + index, "10:00"), { email: `visitor${index}@example.test` });
  expect(await sorted(24, next)).toEqual(Array.from({ length: 24 }, () => 200));
  // Refused bookings don't consume the global daily cap.
  expect((await c.book(c.at(3, "10:00"), { email: "extra@example.test" })).status).toBe(409);
  const stop = together(c, 2);
  const raced = await Promise.all([
    c.book(c.at(30, "10:00"), { email: "race-a@example.test" }, { key: "global-cap-race-a" }),
    c.book(c.at(31, "10:00"), { email: "race-b@example.test" }, { key: "global-cap-race-b" }),
  ]);
  stop();
  expect(statuses(raced)).toEqual([200, 429]);
  const winnerKey = raced[0]?.status === 200 ? "global-cap-race-a" : "global-cap-race-b";
  const winnerDay = winnerKey === "global-cap-race-a" ? 30 : 31;
  const winnerEmail =
    winnerKey === "global-cap-race-a" ? "race-a@example.test" : "race-b@example.test";
  // Replay of the 25th succeeds, while a brand-new caller is throttled even for a taken slot.
  expect(
    (await c.book(c.at(winnerDay, "10:00"), { email: winnerEmail }, { key: winnerKey })).status,
  ).toBe(200);
  expect((await c.book(c.at(3, "10:00"), { email: "late@example.test" })).status).toBe(429);
  expect((await c.book(c.at(35, "10:00"), { email: "late@example.test" })).status).toBe(429);
  expect(await count(c, "lessons")).toBe(25);
  c.f.advance(DAY);
  expect((await c.book(c.at(35, "10:00"), { email: "late@example.test" })).status).toBe(200);
});

test("a visitor moves a booking three times a day, from wherever", async () => {
  const c = await website();
  const { token, id } = await c.booked(c.at(10, "10:00"));
  const other = await c.booked(c.at(11, "10:00"), { email: "bo@example.test" });
  const key = "same-key-1";
  const next = (index: number) => {
    c.f.advance(11 * MINUTE);
    return c.moveIt(token, c.at(12 + index, "10:00"));
  };
  expect(await sorted(2, next)).toEqual([200, 200]);
  // A refused one and a repeated one don't count.
  expect((await c.moveIt(token, c.at(11, "10:00"))).status).toBe(409);
  const third = () => c.moveIt(token, c.at(20, "10:00"), { key });
  expect((await third()).status).toBe(200);
  expect((await third()).status).toBe(200);
  expect((await next(9)).status).toBe(429);
  expect((await third()).status).toBe(200);
  expect(await c.shown(token)).toMatchObject({ startsAt: c.at(20, "10:00") });
  // Another booking has its own, and Ines isn't bound by it.
  expect((await c.moveIt(other.token, c.at(24, "10:00"))).status).toBe(200);
  expect((await c.moveFor(id, c.at(25, "10:00"))).status).toBe(200);
  c.f.advance(DAY);
  expect((await next(14)).status).toBe(200);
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
  expect(await (await uses(c, "Lena@example.test")).json()).toEqual({
    call: FREE,
    trial: FREE,
    matches: [],
  });
  const answer = await setUsed(c, "call", true, "LENA@example.test");
  expect(await answer.json()).toEqual({
    call: { state: "used", lesson: null },
    trial: FREE,
    matches: [],
  });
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
    matches: [],
  });
  const answer = await setUsed(c, "call", false);
  expect(await answer.json()).toEqual({ call: FREE, trial: FREE, matches: [] });
  expect((await setUsed(c, "call", false)).status).toBe(200);
  expect((await c.book(c.at(6, "10:00"))).status).toBe(200);
});

test("while a booking is ahead, another one has to wait for its cancellation", async () => {
  const c = await website();
  const { id, startsAt } = await c.booked(c.at(3, "10:00"));
  const booked = { call: { state: "booked", lesson: { id, startsAt } }, trial: FREE, matches: [] };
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
  expect(await c.used()).toMatchObject([{ kind: "call", lesson_id: anyText() }]);
});

test("Ines sees and decides about a mailbox, however its address is written", async () => {
  const c = await website();
  await setUsed(c, "call", true, "lena+old@example.test");
  expect(await c.used()).toMatchObject([{ email_key: ADDRESS }]);
  expect(await (await uses(c, "Lena+new@example.test")).json()).toMatchObject({
    call: { state: "used" },
  });
  expect((await c.book(c.at(3, "10:00"))).status).toBe(409);
  await setUsed(c, "call", false, ADDRESS);
  const { startsAt, id } = await c.booked(c.at(3, "10:00"), { email: "lena+3@example.test" });
  expect(await (await uses(c, ADDRESS)).json()).toMatchObject({
    call: { state: "booked", lesson: { id, startsAt } },
  });
  expect((await setUsed(c, "call", false, "lena+4@example.test")).status).toBe(409);
});

test("a booking with a student's address stays apart, and Ines sees whose it is", async () => {
  const c = await website();
  const before = await count(c, "students");
  const { id } = await c.booked(c.at(3, "10:00"), { email: "S-Mei@example.test" });
  expect(await c.rows(`SELECT student_id FROM lessons WHERE id='${id}'`)).toEqual([
    { student_id: null },
  ]);
  expect(await count(c, "students")).toBe(before);
  expect(await (await uses(c, "S-Mei@example.test")).json()).toMatchObject({
    call: { state: "booked" },
    matches: [{ id: "s-mei", status: "active" }],
  });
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
