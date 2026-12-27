import { expect, onTestFinished, test, vi } from "vitest";
import { ensureBootstrap } from "../src/acceptance";
import * as calendarWatch from "../src/calendar/watch";
import { runSchedule } from "../src/index";
import {
  deliverDue,
  LEASE_MS,
  mailer,
  SEND_TIMEOUT_MS,
  type MailBinding,
  type SendMail,
} from "../src/mail";
import { academy } from "./academy";
import { PASSWORD, postAuth, signIn } from "./accounts";
import { fixture } from "./fixture";
import { signInWithGoogle } from "./google";
import { begin, mailbox, tokenIn } from "./mailbox";
import { captureLogs } from "./logs";
import { textWith } from "./matchers";

const MINUTE = 60_000;
const FIXED_NOW = Date.UTC(2026, 11, 25, 12, 0, 0);

// Four more attempts and then the end.
const RETRIED = { level: "WARN", operation: "Mail.retry", failure: "TemporaryFailure" };
const FAILED_MAIL = [
  RETRIED,
  RETRIED,
  RETRIED,
  RETRIED,
  { level: "ERROR", operation: "Mail.fail", failure: "TemporaryFailure" },
];

async function empty(nowMs?: number) {
  const f = await fixture(nowMs);
  onTestFinished(f.dispose);
  f.env.STAGE = "production";
  f.env.ADMIN_EMAIL = "Ines@example.test";
  const box = mailbox();
  const outbox = () =>
    f.db.prepare("SELECT state,retries,ciphertext FROM outbox ORDER BY created_at DESC").first();
  return { f, outbox, ...box };
}

test("the first administrator is invited once and then the path closes", async () => {
  const { f, messages, send } = await empty();
  await runSchedule(f.env, send);
  await runSchedule(f.env, send);
  expect(messages).toHaveLength(1);
  expect(messages[0]).toMatchObject({ to: "ines@example.test" });
  expect(messages[0]?.text).toContain(f.env.ORIGINS.admin + "/activate#");
  const trip = await begin(f, "admin", tokenIn(messages[0]));
  const { cookie } = await trip.finish({ id: "ines" });
  const me = await f.request("/api/v1/me", { headers: { cookie } }, "admin");
  expect(await me.json()).toMatchObject({ roles: ["admin"] });
  f.env.ADMIN_EMAIL = "someone@example.test";
  expect(await ensureBootstrap(f.env)).toBe("closed");
  expect((await signInWithGoogle(f, "admin", { id: "ines" })).cookie).not.toBe("");
});

test("bootstrap replaces a changed, expired or undelivered invitation", async () => {
  const { f } = await empty();
  expect(await ensureBootstrap(f.env)).toBe("issued");
  expect(await ensureBootstrap(f.env)).toBe("already-issued");
  f.env.ADMIN_EMAIL = "new@example.test";
  expect(await ensureBootstrap(f.env)).toBe("issued");
  f.advance(7 * 86_400_000);
  expect(await ensureBootstrap(f.env)).toBe("issued");
  await f.db.prepare("UPDATE outbox SET state='failed' WHERE state='queued'").run();
  expect(await ensureBootstrap(f.env)).toBe("issued");
  const open = await f.db
    .prepare("SELECT count(*) AS n FROM invitations WHERE revoked_at IS NULL")
    .first("n");
  expect(open).toBe(1);
  delete f.env.ADMIN_EMAIL;
  expect(await ensureBootstrap(f.env)).toBe("not-configured");
});

test("overlapping runs send each message once and forget its secret", async () => {
  const { f, messages, send, outbox } = await empty();
  await ensureBootstrap(f.env);
  await Promise.all([deliverDue(f.env, send), deliverDue(f.env, send)]);
  expect(messages).toHaveLength(1);
  expect(await outbox()).toEqual({ state: "sent", retries: 0, ciphertext: null });
});

test("a run that dies leaves the message for a later run", async () => {
  const { f, messages, send } = await empty();
  await ensureBootstrap(f.env);
  await f.db
    .prepare("UPDATE outbox SET lease_id='dead',lease_until=?")
    .bind(f.env.now() + 2 * MINUTE)
    .run();
  expect(await deliverDue(f.env, send)).toBe(0);
  f.advance(2 * MINUTE);
  expect(await deliverDue(f.env, send)).toBe(1);
  expect(messages).toHaveLength(1);
});

test("failures retry with growing delays and then stop", async () => {
  const { f, outbox } = await empty(FIXED_NOW);
  const { entries } = captureLogs();
  await ensureBootstrap(f.env);
  const ids: string[] = [];
  const failing: SendMail = (_message, deliveryId) => {
    ids.push(deliveryId);
    return Promise.reject(new Error("down"));
  };
  await deliverDue(f.env, failing);
  let calls = 1;
  for (const minutes of [1, 5, 15, 60]) {
    // The clock moves between runs, so they must stay in order.
    f.advance(minutes * MINUTE - 1);
    // oxlint-disable-next-line no-await-in-loop -- the clock moves between runs
    await deliverDue(f.env, failing);
    expect(ids).toHaveLength(calls);
    f.advance(1);
    // oxlint-disable-next-line no-await-in-loop -- the clock moves between runs
    await deliverDue(f.env, failing);
    calls += 1;
    expect(ids).toHaveLength(calls);
  }
  expect(new Set(ids).size).toBe(1);
  expect(await outbox()).toMatchObject({ state: "failed", ciphertext: null });
  expect(entries()).toMatchObject(FAILED_MAIL);
});

test("a hanging provider times out below the lease, retries on schedule, and reports the last failure once", async () => {
  expect(SEND_TIMEOUT_MS).toBeLessThan(LEASE_MS);
  const { f, outbox } = await empty(FIXED_NOW);
  const { entries, written } = captureLogs();
  await ensureBootstrap(f.env);
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  onTestFinished(() => {
    vi.useRealTimers();
  });
  const ids: string[] = [];
  const lateRejects: ((error: Error) => void)[] = [];
  let notifyStarted: (() => void) | undefined;
  const hanging: SendMail = (_message, deliveryId) => {
    ids.push(deliveryId);
    notifyStarted?.();
    return new Promise<void>((_resolve, reject) => {
      lateRejects.push(reject);
    });
  };
  const attemptTimedOut = async (expectedCalls: number) => {
    const started = new Promise<void>((resolve) => {
      notifyStarted = resolve;
    });
    const pending = deliverDue(f.env, hanging);
    await started;
    expect(ids).toHaveLength(expectedCalls);
    let settled = false;
    void pending.then(() => {
      settled = true;
    });
    await vi.advanceTimersByTimeAsync(SEND_TIMEOUT_MS - 1);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(await pending).toBe(0);
    // Rejecting after the timeout must not become an unhandled rejection.
    lateRejects.at(-1)?.(new Error("late failure"));
  };
  await attemptTimedOut(1);
  expect(await outbox()).toMatchObject({ state: "queued", retries: 1 });
  let calls = 1;
  for (const minutes of [1, 5, 15, 60]) {
    f.advance(minutes * MINUTE - 1);
    // oxlint-disable-next-line no-await-in-loop -- the clock moves between runs
    expect(await deliverDue(f.env, hanging)).toBe(0);
    expect(ids).toHaveLength(calls);
    f.advance(1);
    calls += 1;
    // oxlint-disable-next-line no-await-in-loop -- the clock moves between runs
    await attemptTimedOut(calls);
  }
  expect(new Set(ids).size).toBe(1);
  expect(await outbox()).toMatchObject({ state: "failed", ciphertext: null });
  expect(entries()).toMatchObject(FAILED_MAIL);
  expect(written()).not.toMatch(/ines@|\/activate#/u);
});

test("malformed stored delivery input fails without calling send or leaking secrets", async () => {
  const { f, messages, send, outbox } = await empty(FIXED_NOW);
  const { entries, written } = captureLogs();
  await ensureBootstrap(f.env);
  await f.db.prepare("UPDATE outbox SET purpose='unexpected:members'").run();
  expect(await deliverDue(f.env, send)).toBe(0);
  expect(messages).toHaveLength(0);
  expect(await outbox()).toMatchObject({ state: "failed", ciphertext: null });
  expect(entries()).toMatchObject([
    { level: "ERROR", operation: "Mail.fail", failure: "Validation" },
  ]);
  expect(written()).not.toMatch(/ines@|unexpected:members/u);
});

test("stages other than production write only to the test inbox", async () => {
  const { f, messages, send, outbox } = await empty();
  f.env.STAGE = "staging";
  f.env.EMAIL = { send: () => Promise.reject(new Error("not used")) };
  f.env.MAIL_FROM = "academy@example.test";
  expect(mailer(f.env)).toBeNull();
  await runSchedule(f.env, mailer(f.env));
  expect(await outbox()).toMatchObject({ state: "queued", retries: 0 });
  f.env.MAIL_REDIRECT = "inbox@example.test";
  expect(mailer(f.env)).not.toBeNull();
  await deliverDue(f.env, send);
  expect(messages.map((message) => message.to)).toEqual(["inbox@example.test"]);
});

// Nothing between the queue and Cloudflare's binding is replaced here.
test("on staging, an invitation, a password link and Google help reach only the test inbox", async () => {
  const { f, ines } = await academy();
  f.env.STAGE = "staging";
  f.env.MAIL_FROM = "academy@example.test";
  f.env.MAIL_REDIRECT = "inbox@example.test";
  const messages: Parameters<MailBinding["send"]>[0][] = [];
  f.env.EMAIL = {
    send: (message) => {
      messages.push(message);
      return Promise.resolve({ messageId: "message-" + messages.length });
    },
  };
  const run = () => runSchedule(f.env, mailer(f.env));
  const about = (subject: string) => messages.find((message) => message.subject === subject);
  const askForPassword = async () => {
    const form = { website: "", filledMs: 2000 };
    const response = await postAuth(f, "/recovery/request", { email: "mei@example.test", form });
    expect(response.ok).toBe(true);
  };

  const invited = await ines("/admin/students/s-tom/invitations", "POST", {
    email: "tom@example.test",
    reason: "New student",
  });
  expect(invited.status).toBe(200);
  await askForPassword();
  await run();
  const { cookie } = await signInWithGoogle(f, "members", { id: "mei" });
  const added = await postAuth(f, "/methods/password", { password: PASSWORD }, { cookie });
  expect(added.status).toBe(204);
  await askForPassword();
  await run();

  expect(messages.map((message) => message.to)).toEqual([
    "inbox@example.test",
    "inbox@example.test",
    "inbox@example.test",
  ]);
  const history = await ines("/admin/students/s-tom/invitations");
  expect(await history.json()).toMatchObject([{ email: "tom@example.test", delivery: "sent" }]);

  const invitation = about("Your invitation to Bubbly Chinese Academy");
  const trip = await begin(f, "members", tokenIn(invitation));
  const activated = await trip.finish({ id: "tom" });
  const me = await f.request("/api/v1/me", { headers: { cookie: activated.cookie } });
  expect(await me.json()).toMatchObject({ roles: ["member"], studentId: "s-tom" });

  expect(about("Signing in with Google")?.text).toContain(f.env.ORIGINS.members + "/login");
  const reset = about("Reset your Bubbly Chinese Academy password")?.text ?? "";
  const token = /\/reset#(\S+)/u.exec(reset)?.[1] ?? "";
  const next = "a completely new password";
  const completed = await postAuth(f, "/recovery/complete", { token, password: next });
  expect(completed.status).toBe(204);
  expect((await signIn(f, "mei@example.test", next)).status).toBe(204);
});

test.each([
  ["Bubbly Chinese <hello@example.test>", { name: "Bubbly Chinese", email: "hello@example.test" }],
  ["hello@example.test", "hello@example.test"],
])("Cloudflare sends the invitation from %s", async (from, sender) => {
  const { f, outbox } = await empty();
  const sent: unknown[] = [];
  f.env.MAIL_FROM = from;
  f.env.EMAIL = {
    send: (message) => {
      sent.push(message);
      return Promise.resolve({ messageId: "one" });
    },
  };
  await runSchedule(f.env, mailer(f.env));
  expect(sent).toEqual([
    {
      from: sender,
      to: "ines@example.test",
      subject: "Your Bubbly Chinese Academy admin account",
      text: textWith("/activate#"),
    },
  ]);
  expect(await outbox()).toMatchObject({ state: "sent" });
});

test("the configured address becomes administrator with its first Google sign-in", async () => {
  const { f } = await empty();
  const status = async (cookie: string) =>
    (await f.request("/api/v1/me", { headers: { cookie } }, "admin")).status;
  const refused = [
    await signInWithGoogle(f, "admin", { id: "eve" }),
    await signInWithGoogle(f, "admin", { id: "ines", verified: false }),
    await signInWithGoogle(f, "members", { id: "ines" }),
  ];
  expect(refused.map((trip) => trip.cookie)).toEqual(["", "", ""]);
  expect(await f.db.prepare("SELECT count(*) AS n FROM user").first("n")).toBe(0);
  const first = await signInWithGoogle(f, "admin", { id: "ines" });
  expect(await status(first.cookie)).toBe(200);
  expect(await status((await signInWithGoogle(f, "admin", { id: "ines" })).cookie)).toBe(200);
  // Another configured address gets nothing while an administrator exists.
  f.env.ADMIN_EMAIL = "eve@example.test";
  expect((await signInWithGoogle(f, "admin", { id: "eve" })).cookie).toBe("");
  expect(await f.db.prepare("SELECT count(*) AS n FROM user").first("n")).toBe(1);
  const audit = await f.db.prepare("SELECT action FROM audit").all();
  expect(audit.results).toEqual([{ action: "admin.first-sign-in" }]);
});

test.each(["roles", "invitations", "outbox", "rate_limits"])(
  "without the table %s the other steps of the schedule still run",
  async (table) => {
    const { f } = await empty();
    const { entries } = captureLogs();
    await f.db.batch([
      f.db.prepare("PRAGMA defer_foreign_keys=on"),
      f.db.prepare(`ALTER TABLE ${table} RENAME TO gone`),
      f.db.prepare(
        `INSERT INTO calendar_jobs (id,kind,payload,next_attempt,deadline,created_at)
         VALUES ('job','zoom','{"kind":"zoom","eventId":"e"}',0,0,0)`,
      ),
    ]);
    await runSchedule(f.env, () => Promise.resolve());
    expect(entries().length).toBeGreaterThan(0);
    // Without a connection it can only end up unclear, but it had its turn.
    expect(await f.db.prepare("SELECT state FROM calendar_jobs").first("state")).toBe("unclear");
  },
);

test("a failed mail step still lets cleanup, watch and jobs run", async () => {
  const { f } = await empty(FIXED_NOW);
  const { operations } = captureLogs();
  const watch = vi.spyOn(calendarWatch, "watchCalendarIfDue").mockResolvedValue(0);
  onTestFinished(() => {
    watch.mockRestore();
  });
  await f.db.batch([
    f.db.prepare("PRAGMA defer_foreign_keys=on"),
    f.db
      .prepare("INSERT INTO rate_limits (key,count,expires_at) VALUES ('expired',1,?)")
      .bind(FIXED_NOW),
    f.db.prepare(
      `INSERT INTO calendar_jobs (id,kind,payload,next_attempt,deadline,created_at)
       VALUES ('job','zoom','{"kind":"zoom","eventId":"e"}',0,0,0)`,
    ),
    f.db.prepare("ALTER TABLE invitations RENAME TO gone"),
  ]);
  await runSchedule(f.env, () => Promise.resolve());
  expect(operations()).toEqual(["Schedule.bootstrap", "Schedule.mail", "CalendarJobs.attempt"]);
  expect(await f.db.prepare("SELECT count(*) AS n FROM rate_limits").first("n")).toBe(0);
  expect(watch).toHaveBeenCalledTimes(1);
  expect(await f.db.prepare("SELECT state FROM calendar_jobs").first("state")).toBe("unclear");
});
