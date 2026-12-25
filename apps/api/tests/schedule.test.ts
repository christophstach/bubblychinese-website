import { expect, onTestFinished, test, vi } from "vitest";
import { ensureBootstrap } from "../src/acceptance";
import * as calendarWatch from "../src/calendar/watch";
import { runSchedule } from "../src/index";
import { deliverDue, LEASE_MS, mailer, SEND_TIMEOUT_MS, type SendMail } from "../src/mail";
import { fixture } from "./fixture";
import { signInWithGoogle } from "./google";
import { begin, mailbox, tokenIn } from "./mailbox";

const MINUTE = 60_000;
const FIXED_NOW = Date.UTC(2026, 11, 25, 12, 0, 0);

function reported() {
  const spy = vi.spyOn(console, "error").mockImplementation(() => {});
  onTestFinished(() => {
    spy.mockRestore();
  });
  return () =>
    spy.mock.calls.flatMap((call) => {
      const entry: unknown = call[0];
      return typeof entry === "object" && entry !== null && "where" in entry
        ? [String(entry.where)]
        : [];
    });
}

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
  const where = reported();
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
    // oxlint-disable-next-line no-await-in-loop
    await deliverDue(f.env, failing);
    expect(ids).toHaveLength(calls);
    f.advance(1);
    // oxlint-disable-next-line no-await-in-loop
    await deliverDue(f.env, failing);
    calls += 1;
    expect(ids).toHaveLength(calls);
  }
  expect(new Set(ids).size).toBe(1);
  expect(await outbox()).toMatchObject({ state: "failed", ciphertext: null });
  const deliveryId = ids[0] ?? "";
  expect(where().filter((label) => label === "mail delivery retry " + deliveryId)).toHaveLength(4);
  expect(where().filter((label) => label === "mail delivery failed " + deliveryId)).toHaveLength(1);
});

test("a hanging provider times out below the lease, retries on schedule, and reports the last failure once", async () => {
  expect(SEND_TIMEOUT_MS).toBeLessThan(LEASE_MS);
  const { f, outbox } = await empty(FIXED_NOW);
  const where = reported();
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
    // oxlint-disable-next-line no-await-in-loop
    expect(await deliverDue(f.env, hanging)).toBe(0);
    expect(ids).toHaveLength(calls);
    f.advance(1);
    calls += 1;
    // oxlint-disable-next-line no-await-in-loop
    await attemptTimedOut(calls);
  }
  expect(new Set(ids).size).toBe(1);
  expect(await outbox()).toMatchObject({ state: "failed", ciphertext: null });
  const deliveryId = ids[0] ?? "";
  expect(where().filter((label) => label === "mail delivery retry " + deliveryId)).toHaveLength(4);
  expect(where().filter((label) => label === "mail delivery failed " + deliveryId)).toHaveLength(1);
  expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toMatch(/ines@|\/activate#/u);
});

test("malformed stored delivery input fails without calling send or leaking secrets", async () => {
  const { f, messages, send, outbox } = await empty(FIXED_NOW);
  const where = reported();
  await ensureBootstrap(f.env);
  await f.db.prepare("UPDATE outbox SET purpose='unexpected:members'").run();
  expect(await deliverDue(f.env, send)).toBe(0);
  expect(messages).toHaveLength(0);
  expect(await outbox()).toMatchObject({ state: "failed", ciphertext: null });
  expect(where()).toHaveLength(1);
  expect(where()[0]).toMatch(/^mail delivery failed /u);
  expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toMatch(
    /ines@|unexpected:members/u,
  );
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
      text: expect.stringContaining("/activate#") as unknown,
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
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    onTestFinished(() => {
      errors.mockRestore();
    });
    await f.db.batch([
      f.db.prepare("PRAGMA defer_foreign_keys=on"),
      f.db.prepare(`ALTER TABLE ${table} RENAME TO gone`),
      f.db.prepare(
        `INSERT INTO calendar_jobs (id,kind,payload,next_attempt,deadline,created_at)
         VALUES ('job','zoom','{"kind":"zoom","eventId":"e"}',0,0,0)`,
      ),
    ]);
    await runSchedule(f.env, () => Promise.resolve());
    expect(errors).toHaveBeenCalled();
    // Without a connection it can only end up unclear, but it had its turn.
    expect(await f.db.prepare("SELECT state FROM calendar_jobs").first("state")).toBe("unclear");
  },
);

test("a failed mail step still lets cleanup, watch and jobs run", async () => {
  const { f } = await empty(FIXED_NOW);
  const where = reported();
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
  expect(where()).toContain("schedule: mail");
  expect(where()).not.toContain("schedule: cleanup");
  expect(where()).not.toContain("schedule: calendar watch");
  expect(where()).not.toContain("schedule: calendar jobs");
  expect(await f.db.prepare("SELECT count(*) AS n FROM rate_limits").first("n")).toBe(0);
  expect(watch).toHaveBeenCalledTimes(1);
  expect(await f.db.prepare("SELECT state FROM calendar_jobs").first("state")).toBe("unclear");
});
