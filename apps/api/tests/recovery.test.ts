import { ResetLinkSchema } from "@bubblychinese/contracts";
import { Schema } from "effect";
import { expect, test } from "vitest";
import { runSchedule } from "../src/index";
import { academy } from "./academy";
import { meStatus, PASSWORD, postAuth, signIn } from "./accounts";
import { finishGoogle, googleUrl, cookiesOf, signInWithGoogle } from "./google";
import { captureLogs } from "./logs";
import { mailbox } from "./mailbox";

const EMAIL = "mei@example.test";
const NEXT = "a completely new password";
const FORM = { website: "", filledMs: 2000 };
// Further apart than the window of ten minutes, so only the limit of a day can refuse.
const APART = 11 * 60_000;
const DAY = 24 * 60 * 60_000;
const FIVE_A_DAY = [204, 204, 204, 204, 204, 429];

async function recovery() {
  const base = await academy();
  const { f } = base;
  f.env.STAGE = "production";
  const { messages, send } = mailbox();
  const google = async () => (await signInWithGoogle(f, "members", { id: "mei" })).cookie;
  const setPassword = async (password: string, cookie: string) =>
    (await postAuth(f, "/methods/password", { password }, { cookie })).status;
  const methods = async (cookie: string): Promise<unknown> =>
    (await f.request("/api/auth/methods", { headers: { cookie } })).json();
  const unlink = async (method: string, cookie: string) =>
    (await postAuth(f, "/methods/unlink", { method }, { cookie })).status;
  const request = async (email: string, form: object = FORM) => {
    const response = await postAuth(f, "/recovery/request", { email, form });
    return [response.status, await response.text()];
  };
  const requestTimes = async (times: number, email: string, form: object = FORM) => {
    const statuses = [];
    for (let attempt = 0; attempt < times; attempt += 1) {
      // oxlint-disable-next-line no-await-in-loop -- in the order in which they are counted
      statuses.push((await request(email, form))[0]);
      f.advance(APART);
    }
    return statuses;
  };
  const run = () => runSchedule(f.env, send);
  // Every attempt to send fails, so the email stays in the queue.
  const runWithoutLuck = async () => {
    captureLogs();
    await runSchedule(f.env, () => Promise.reject(new Error("down")));
  };
  const resetToken = () => /\/reset#(\S+)/u.exec(messages.at(-1)?.text ?? "")?.[1] ?? "";
  const complete = async (token: string, password = NEXT) =>
    (await postAuth(f, "/recovery/complete", { token, password })).status;
  return {
    ...base,
    messages,
    google,
    setPassword,
    methods,
    unlink,
    request,
    requestTimes,
    run,
    runWithoutLuck,
    resetToken,
    complete,
  };
}

test("a Google student adds a password after a recent sign-in", async () => {
  const { f, google, setPassword, methods } = await recovery();
  const cookie = await google();
  expect(await methods(cookie)).toEqual({ google: true, password: false });
  expect(await setPassword("short", cookie)).toBe(400);
  expect(await setPassword(PASSWORD, "")).toBe(401);
  expect(await setPassword(PASSWORD, cookie)).toBe(204);
  expect(await methods(cookie)).toEqual({ google: true, password: true });
  expect((await signIn(f, EMAIL)).status).toBe(204);
  f.advance(6 * 60_000);
  expect(await setPassword(NEXT, cookie)).toBe(403);
  expect(await postAuth(f, "/methods/google", {}, { cookie })).toMatchObject({ status: 403 });
  expect(await postAuth(f, "/methods/unlink", { method: "password" }, { cookie })).toMatchObject({
    status: 403,
  });
  expect(await methods(cookie)).toEqual({ google: true, password: true });
});

test("changing the password ends every other session", async () => {
  const { f, google, setPassword } = await recovery();
  const [current, other] = [await google(), await google()];
  await setPassword(PASSWORD, current);
  expect(await setPassword(NEXT, current)).toBe(204);
  expect(await meStatus(f, current)).toBe(200);
  expect(await meStatus(f, other)).toBe(401);
  expect((await signIn(f, EMAIL)).status).toBe(401);
  expect((await signIn(f, EMAIL, NEXT)).status).toBe(204);
});

test("Google is linked only to the matching address and one method always stays", async () => {
  const { f, google, setPassword, methods, unlink } = await recovery();
  const first = await google();
  expect(await unlink("google", first)).toBe(409);
  await setPassword(PASSWORD, first);
  expect(await unlink("google", first)).toBe(204);
  expect(await methods(first)).toEqual({ google: false, password: true });
  expect(await unlink("password", first)).toBe(409);
  expect(await methods(first)).toEqual({ google: false, password: true });
  expect(
    await f.db.prepare("SELECT count(*) AS n FROM audit WHERE action='account.unlink'").first("n"),
  ).toBe(1);
  const link = async (person: { id: string; email?: string }) => {
    const start = await postAuth(f, "/methods/google", {}, { cookie: first });
    expect(start.status).toBe(200);
    const trip = { url: await googleUrl(start), cookies: [first, ...cookiesOf(start)] };
    return (await finishGoogle(f, "members", person, trip)).location;
  };
  expect(await link({ id: "eve" })).toContain("/settings?error=");
  expect(await link({ id: "ines", email: EMAIL })).toContain("/settings?error=");
  expect(await methods(first)).toEqual({ google: false, password: true });
  expect(await link({ id: "mei-new", email: EMAIL })).toBe(f.env.ORIGINS.members + "/settings");
  expect(await methods(first)).toEqual({ google: true, password: true });
  const removals = await Promise.all([unlink("google", first), unlink("password", first)]);
  expect(removals.toSorted((a, b) => a - b)).toEqual([204, 409]);
});

test("a reset link works once, only in time, and ends all sessions", async () => {
  const { f, google, setPassword, request, run, resetToken, complete, messages } = await recovery();
  const session = await google();
  await setPassword(PASSWORD, session);
  await request(EMAIL);
  await run();
  expect(messages.at(-1)?.to).toBe(EMAIL);
  expect(messages.at(-1)?.text).toContain(f.env.ORIGINS.members + "/reset#");
  const token = resetToken();
  expect(await complete(token, "short")).toBe(400);
  expect(await complete(token)).toBe(204);
  expect(await complete(token)).toBe(404);
  expect(await meStatus(f, session)).toBe(401);
  expect((await signIn(f, EMAIL)).status).toBe(401);
  expect((await signIn(f, EMAIL, NEXT)).status).toBe(204);
  await request(EMAIL);
  await run();
  const late = resetToken();
  f.advance(31 * 60_000);
  expect(await complete(late)).toBe(404);
});

test("a newer reset link replaces the older one", async () => {
  const { google, setPassword, request, run, resetToken, complete } = await recovery();
  await setPassword(PASSWORD, await google());
  await request(EMAIL);
  await run();
  const older = resetToken();
  await request(EMAIL);
  await run();
  expect(await complete(older)).toBe(404);
  expect(await complete(resetToken())).toBe(204);
});

test("a request replaces only emailed links, not the one from Ines", async () => {
  const { ines, google, setPassword, request, run, resetToken, complete } = await recovery();
  await setPassword(PASSWORD, await google());
  const handed = await readLink(await ines("/admin/students/s-mei/reset-link", "POST"));
  await request(EMAIL);
  await run();
  const older = resetToken();
  await request(EMAIL);
  await run();
  const newer = resetToken();
  expect(await complete(older)).toBe(404);
  expect(await complete(handed.token)).toBe(204);
  // A new password ends every link.
  expect(await complete(newer)).toBe(404);
});

test("a new link from Ines replaces every earlier one", async () => {
  const { ines, google, setPassword, request, run, resetToken, complete } = await recovery();
  await setPassword(PASSWORD, await google());
  const make = async () => readLink(await ines("/admin/students/s-mei/reset-link", "POST"));
  const older = await make();
  await request(EMAIL);
  await run();
  const newer = await make();
  expect(await complete(older.token)).toBe(404);
  expect(await complete(resetToken())).toBe(404);
  expect(await complete(newer.token)).toBe(204);
});

test("an email that still waits is cancelled once its link is replaced", async () => {
  const s = await recovery();
  const { f, ines, google, setPassword, request, run, runWithoutLuck, messages } = s;
  await setPassword(PASSWORD, await google());
  await request(EMAIL);
  await runWithoutLuck();
  await request(EMAIL);
  await runWithoutLuck();
  const states = async () =>
    (await f.db.prepare("SELECT state,ciphertext IS NULL AS forgotten FROM outbox").all()).results;
  expect(await states()).toEqual(
    expect.arrayContaining([
      { state: "cancelled", forgotten: 1 },
      { state: "queued", forgotten: 0 },
    ]),
  );
  f.advance(60_000);
  await run();
  expect(messages).toHaveLength(1);
  // The same when Ines hands out a link instead.
  await request(EMAIL);
  await runWithoutLuck();
  const handed = await readLink(await ines("/admin/students/s-mei/reset-link", "POST"));
  f.advance(60_000);
  await run();
  expect(messages).toHaveLength(1);
  expect(await s.complete(handed.token)).toBe(204);
});

test("requests for unknown addresses don't hold up the others", async () => {
  const { f, request, run, messages } = await recovery();
  for (let index = 0; index < 8; index += 1)
    // oxlint-disable-next-line no-await-in-loop -- all of them stand before Mei in the queue
    expect(await request("nobody-" + index + "@example.test")).toEqual([204, ""]);
  expect(await request(EMAIL)).toEqual([204, ""]);
  await run();
  expect(messages.map((message) => message.to)).toEqual([EMAIL]);
  expect(await f.db.prepare("SELECT count(*) AS n FROM verification").first("n")).toBe(0);
});

test("changing or removing the password invalidates pending reset links", async () => {
  const { google, setPassword, unlink, request, run, resetToken, complete } = await recovery();
  const cookie = await google();
  await setPassword(PASSWORD, cookie);
  await request(EMAIL);
  await run();
  const first = resetToken();
  await setPassword(NEXT, cookie);
  expect(await complete(first)).toBe(404);
  await request(EMAIL);
  await run();
  const second = resetToken();
  expect(await unlink("password", cookie)).toBe(204);
  expect(await complete(second)).toBe(404);
});

test("answers never reveal accounts, and Google students get guidance", async () => {
  const { f, request, run, messages } = await recovery();
  const answers = await Promise.all([
    request("nobody@example.test"),
    request(EMAIL),
    request("ines@example.test"),
  ]);
  expect(new Set(answers.map((answer) => JSON.stringify(answer))).size).toBe(1);
  await run();
  // The administrator has no access here, so only the student hears back.
  expect(messages.map((message) => message.to)).toEqual([EMAIL]);
  expect(messages[0]?.text).toContain("Google");
  expect(messages[0]?.text).not.toContain("/reset#");
  const links = await f.db
    .prepare("SELECT count(*) AS n FROM verification WHERE identifier LIKE 'recover%'")
    .first("n");
  expect(links).toBe(0);
});

test("bot-like recovery requests are refused identically without creating mail or records", async () => {
  const { f, request, run, messages } = await recovery();
  const honeypot = { website: "https://spam.example", filledMs: FORM.filledMs + 1000 };
  const tooFast = { website: "", filledMs: FORM.filledMs - 1 };
  const answers = await Promise.all([
    request("nobody@example.test", honeypot),
    request(EMAIL, honeypot),
    request("ines@example.test", tooFast),
    request("nobody@example.test", tooFast),
  ]);
  expect(answers).toEqual([
    [400, ""],
    [400, ""],
    [400, ""],
    [400, ""],
  ]);
  await run();
  expect(messages).toEqual([]);
  expect(await f.db.prepare("SELECT count(*) AS n FROM verification").first("n")).toBe(0);
  expect(await f.db.prepare("SELECT count(*) AS n FROM outbox").first("n")).toBe(0);
  expect(await f.db.prepare("SELECT count(*) AS n FROM orders").first("n")).toBe(0);
  expect(await f.db.prepare("SELECT count(*) AS n FROM lessons").first("n")).toBe(0);
  expect(await f.db.prepare("SELECT count(*) AS n FROM calendar_jobs").first("n")).toBe(0);
  expect(
    await f.db.prepare("SELECT count(*) AS n FROM rate_limits WHERE key LIKE '%:day:%'").first("n"),
  ).toBe(0);
});

test("one address can ask five times a day, whether or not it has an account", async () => {
  const { f, request, run, messages } = await recovery();
  const known = [];
  const unknown = [];
  const waiting = [];
  const spellings = [
    ["mei@example.test", "nobody@example.test"],
    ["MEI@example.test", "NOBODY@example.test"],
  ];
  for (const [mei = "", nobody = ""] of [...spellings, ...spellings, ...spellings]) {
    // oxlint-disable-next-line no-await-in-loop -- in the order in which they are counted
    known.push(await request(mei));
    // oxlint-disable-next-line no-await-in-loop -- in the order in which they are counted
    unknown.push(await request(nobody));
    waiting.push(
      // oxlint-disable-next-line no-await-in-loop -- before the schedule takes them
      await f.db
        .prepare("SELECT count(*) AS n FROM verification WHERE identifier LIKE 'recover:%'")
        .first("n"),
    );
    // oxlint-disable-next-line no-await-in-loop -- the schedule runs between two requests
    await run();
    f.advance(APART);
  }
  expect(known.map(([status]) => status)).toEqual(FIVE_A_DAY);
  expect(unknown).toEqual(known);
  // The refused request leaves nothing behind for the schedule.
  expect(waiting).toEqual([2, 2, 2, 2, 2, 0]);
  expect(messages.map((message) => message.to)).toEqual(Array.from({ length: 5 }, () => EMAIL));
  const keys = (where: string) =>
    f.db.prepare("SELECT count(*) AS n FROM rate_limits WHERE " + where).first("n");
  expect(await keys("key LIKE 'recovery:day:%'")).toBe(2);
  expect(await keys("key LIKE '%@%' OR key LIKE '%example%'")).toBe(0);
});

test("an address can ask again 24 hours after its first request", async () => {
  const { f, request, requestTimes } = await recovery();
  const first = f.env.now();
  expect(await requestTimes(6, EMAIL)).toEqual(FIVE_A_DAY);
  f.advance(first + DAY - 1 - f.env.now());
  expect((await request(EMAIL))[0]).toBe(429);
  f.advance(1);
  expect((await request(EMAIL))[0]).toBe(204);
});

test("requests that the form check refuses use up none of the five", async () => {
  const { requestTimes } = await recovery();
  const refused = [
    ...(await requestTimes(3, EMAIL, { website: "https://spam.example", filledMs: 3000 })),
    ...(await requestTimes(3, EMAIL, { website: "", filledMs: FORM.filledMs - 1 })),
  ];
  expect(refused).toEqual([400, 400, 400, 400, 400, 400]);
  expect(await requestTimes(6, EMAIL)).toEqual(FIVE_A_DAY);
});

test("an admin reset link does not work on the student portal", async () => {
  const { f, run, resetToken, complete } = await recovery();
  const { cookie } = await signInWithGoogle(f, "admin", { id: "ines" });
  await postAuth(f, "/methods/password", { password: PASSWORD }, { portal: "admin", cookie });
  await postAuth(
    f,
    "/recovery/request",
    { email: "ines@example.test", form: FORM },
    { portal: "admin" },
  );
  await run();
  const token = resetToken();
  expect(await complete(token)).toBe(404);
  const admin = await postAuth(
    f,
    "/recovery/complete",
    { token, password: NEXT },
    { portal: "admin" },
  );
  expect(admin.status).toBe(204);
});

test("Ines makes a reset link that she can send herself", async () => {
  const { f, ines, mei, google, setPassword, complete, messages } = await recovery();
  const make = (id = "s-mei", by = ines) => by("/admin/students/" + id + "/reset-link", "POST");
  // Mei uses Google only, and Tom has no account yet.
  expect([(await make()).status, (await make("s-tom")).status]).toEqual([409, 409]);
  expect((await make("missing")).status).toBe(404);
  const session = await google();
  await setPassword(PASSWORD, session);
  expect((await make("s-mei", mei)).status).toBe(403);
  const older = await readLink(await make());
  const { url, token, expiresAt } = await readLink(await make());
  expect(url).toBe(f.env.ORIGINS.members + "/reset");
  expect(expiresAt - f.env.now()).toBe(24 * 60 * 60_000);
  expect(messages).toEqual([]);
  f.advance(23 * 60 * 60_000);
  expect(await complete(older.token)).toBe(404);
  expect(await complete(token)).toBe(204);
  expect(await complete(token)).toBe(404);
  expect((await signIn(f, EMAIL, NEXT)).status).toBe(204);
  const audit = await f.db
    .prepare("SELECT count(*) AS n FROM audit WHERE actor='ines' AND action='account.reset-link'")
    .first("n");
  expect(audit).toBe(2);
});

test("a suspended student gets no reset link", async () => {
  const { ines, google, setPassword } = await recovery();
  await setPassword(PASSWORD, await google());
  await ines("/admin/students/s-mei", "PATCH", { suspended: true, reason: "Paused" });
  expect((await ines("/admin/students/s-mei/reset-link", "POST")).status).toBe(409);
});

async function readLink(response: { json: () => Promise<unknown> }) {
  const body = Schema.decodeUnknownSync(ResetLinkSchema)(await response.json());
  const [url, token = ""] = body.link.split("#");
  return { url, token, expiresAt: body.expiresAt };
}
