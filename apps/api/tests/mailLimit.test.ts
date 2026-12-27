import { Schema } from "effect";
import { expect, onTestFinished, test, vi } from "vitest";
import { openDb } from "../src/db";
import { runSchedule } from "../src/index";
import { fillMailDay, mailUsedUp } from "../src/limits";
import { cleanUp, deliverDue, mailer, SEND_TIMEOUT_MS, type SendMail } from "../src/mail";
import { academy } from "./academy";
import { PASSWORD, postAuth } from "./accounts";
import { office } from "./classroom";
import { signInWithGoogle } from "./google";
import { captureLogs } from "./logs";
import { mailbox } from "./mailbox";

const MINUTE = 60_000;
const NOW = Date.UTC(2026, 11, 25, 12);
// The next day begins at 16:00 UTC in Taipei, the academy's timezone unless Ines changes it.
const MIDNIGHT = Date.UTC(2026, 11, 25, 16);

const readRows = Schema.decodeUnknownSync(
  Schema.Array(
    Schema.Struct({
      id: Schema.String,
      state: Schema.String,
      retries: Schema.Finite,
      ciphertext: Schema.NullOr(Schema.String),
      next_attempt: Schema.Finite,
      lease_id: Schema.NullOr(Schema.String),
    }),
  ),
);

async function school() {
  const base = await academy(NOW);
  const { f, ines } = base;
  f.env.STAGE = "production";
  const box = mailbox();
  const invite = async (student: string) => {
    const answer = await ines("/admin/students/" + student + "/invitations", "POST", {
      email: student + "@example.test",
      reason: "New student",
    });
    expect(answer.status).toBe(200);
  };
  return {
    ...base,
    ...box,
    invite,
    // Queues invitations for this many further students.
    invitations: async (count: number) => {
      const students = Array.from({ length: count }, (_, index) => "s-" + index);
      for (const student of students) {
        // oxlint-disable-next-line no-await-in-loop -- one after another is fine for a test database
        await f.seedStudent(student);
        // oxlint-disable-next-line no-await-in-loop -- one after another is fine for a test database
        await invite(student);
      }
    },
    // As if this many attempts had been made already today.
    count: (attempts: number) =>
      f.db
        .prepare("INSERT INTO rate_limits (key,count,expires_at) VALUES ('mail:day',?,?)")
        .bind(attempts, MIDNIGHT)
        .run(),
    counted: () =>
      f.db.prepare("SELECT count FROM rate_limits WHERE key='mail:day'").first("count"),
    queue: async () =>
      readRows(
        (
          await f.db
            .prepare(
              "SELECT id,state,retries,ciphertext,next_attempt,lease_id FROM outbox ORDER BY id",
            )
            .all()
        ).results,
      ),
  };
}

const failing: SendMail = () => Promise.reject(new Error("down"));
const states = (rows: ReturnType<typeof readRows>) => rows.map(({ state }) => state).toSorted();

test("the 50th email of a day goes out and the 51st waits with its link", async () => {
  const s = await school();
  const { entries } = captureLogs();
  await s.invitations(2);
  await s.count(49);
  const before = await s.queue();
  expect(await deliverDue(s.f.env, s.send)).toBe(1);
  expect(s.messages).toHaveLength(1);
  expect(await s.counted()).toBe(50);
  const after = await s.queue();
  expect(states(after)).toEqual(["queued", "sent"]);
  const waiting = after.find(({ state }) => state === "queued");
  // Nothing about it changed: no retry, the same link and the same place in the queue.
  expect(waiting).toEqual(before.find(({ id }) => id === waiting?.id));
  expect(waiting).toMatchObject({ retries: 0, lease_id: null });
  expect(waiting?.ciphertext).not.toBeNull();
  // Waiting is nothing to report.
  expect(entries()).toEqual([]);
});

test.each([
  ["Asia/Taipei", MIDNIGHT],
  ["UTC", Date.UTC(2026, 11, 26)],
])("a waiting invitation goes out at midnight in %s", async (timezone, midnight) => {
  const s = await school();
  if (timezone !== "Asia/Taipei")
    await s.f.db
      .prepare("INSERT INTO settings (key,value) VALUES ('timezone',?)")
      .bind(timezone)
      .run();
  // The day's first email says when the day ends.
  await s.invitations(1);
  expect(await deliverDue(s.f.env, s.send)).toBe(1);
  await s.f.db.prepare("UPDATE rate_limits SET count=49 WHERE key='mail:day'").run();
  await s.invite("s-tom");
  await s.f.seedStudent("s-late");
  await s.invite("s-late");
  expect(await deliverDue(s.f.env, s.send)).toBe(1);
  s.f.advance(midnight - NOW - 1);
  expect(await deliverDue(s.f.env, s.send)).toBe(0);
  expect(s.messages).toHaveLength(2);
  s.f.advance(1);
  expect(await deliverDue(s.f.env, s.send)).toBe(1);
  expect(s.messages).toHaveLength(3);
  expect(await s.counted()).toBe(1);
  expect(states(await s.queue())).toEqual(["sent", "sent", "sent"]);
});

test("two runs at once never pass 50 together", async () => {
  const s = await school();
  // One run takes five, so both runs have work.
  await s.invitations(8);
  await s.count(48);
  const sent = await Promise.all([deliverDue(s.f.env, s.send), deliverDue(s.f.env, s.send)]);
  expect(sent[0] + sent[1]).toBe(2);
  expect(s.messages).toHaveLength(2);
  expect(await s.counted()).toBe(50);
  const waiting = (await s.queue()).filter(({ state }) => state === "queued");
  expect(waiting).toHaveLength(6);
  for (const row of waiting) expect(row).toMatchObject({ retries: 0, lease_id: null });
});

test("a failed attempt counts, and so does its repetition", async () => {
  const s = await school();
  captureLogs();
  await s.invite("s-tom");
  await deliverDue(s.f.env, failing);
  expect(await s.counted()).toBe(1);
  s.f.advance(MINUTE);
  await deliverDue(s.f.env, failing);
  expect(await s.counted()).toBe(2);
});

test("an attempt that timed out counts, because the email may have arrived", async () => {
  const s = await school();
  captureLogs();
  await s.invite("s-tom");
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  onTestFinished(() => {
    vi.useRealTimers();
  });
  let notifyStarted: (() => void) | undefined;
  const hanging: SendMail = () => {
    notifyStarted?.();
    return new Promise<void>(() => {});
  };
  const attempt = async () => {
    const started = new Promise<void>((resolve) => {
      notifyStarted = resolve;
    });
    const pending = deliverDue(s.f.env, hanging);
    await started;
    await vi.advanceTimersByTimeAsync(SEND_TIMEOUT_MS);
    expect(await pending).toBe(0);
  };
  await attempt();
  expect(await s.counted()).toBe(1);
  s.f.advance(MINUTE);
  await attempt();
  expect(await s.counted()).toBe(2);
});

test("a message that can't be built takes no place", async () => {
  const s = await school();
  captureLogs();
  await s.invite("s-tom");
  await s.count(49);
  await s.f.db.prepare("UPDATE outbox SET ciphertext='unreadable'").run();
  expect(await deliverDue(s.f.env, s.send)).toBe(0);
  expect(await s.counted()).toBe(49);
});

test("neither the cleanup nor deleting the student lowers the day's count", async () => {
  const s = await school();
  await s.invite("s-tom");
  await s.count(49);
  expect(await deliverDue(s.f.env, s.send)).toBe(1);
  await cleanUp(s.f.env);
  expect(await s.counted()).toBe(50);
  expect((await s.ines("/admin/students/s-tom/delete", "POST")).status).toBe(204);
  expect(await s.queue()).toEqual([]);
  expect(await s.counted()).toBe(50);
});

// Mei asks for a password link after the day's emails are used up.
async function askedTooLate(now = NOW) {
  const s = await school();
  const { cookie } = await signInWithGoogle(s.f, "members", { id: "mei" });
  const added = await postAuth(s.f, "/methods/password", { password: PASSWORD }, { cookie });
  expect(added.status).toBe(204);
  await s.count(50);
  s.f.advance(now - NOW);
  const form = { website: "", filledMs: 2000 };
  const asked = await postAuth(s.f, "/recovery/request", { email: "mei@example.test", form });
  expect(asked.ok).toBe(true);
  return { ...s, run: () => runSchedule(s.f.env, s.send) };
}

test("a password email that waited until midnight promises no more time than is left", async () => {
  const s = await askedTooLate(MIDNIGHT - 28 * MINUTE);
  await s.run();
  expect(s.messages).toEqual([]);
  s.f.advance(28 * MINUTE);
  await s.run();
  expect(s.messages).toHaveLength(1);
  expect(s.messages[0]?.text).toContain("The link works once and expires within 30 minutes.");
});

test("a password link that runs out while it waits is never sent", async () => {
  const s = await askedTooLate();
  const { run } = s;
  await run();
  expect(states(await s.queue())).toEqual(["queued"]);
  s.f.advance(31 * MINUTE);
  await run();
  expect(await s.queue()).toMatchObject([{ state: "cancelled", ciphertext: null }]);
  s.f.advance(MIDNIGHT - s.f.env.now());
  await run();
  expect(s.messages).toEqual([]);
});

// Through the real mailer, with a binding that answers like Cloudflare's.
async function refusing(code: string) {
  const s = await school();
  const calls: string[] = [];
  let refused = true;
  s.f.env.MAIL_FROM = "academy@example.test";
  s.f.env.EMAIL = {
    send: (message) => {
      calls.push(message.to);
      if (refused) return Promise.reject(Object.assign(new Error("Cloudflare's words"), { code }));
      return Promise.resolve({ messageId: "message-" + calls.length });
    },
  };
  return {
    ...s,
    calls,
    accept: () => {
      refused = false;
    },
    run: () => runSchedule(s.f.env, mailer(s.f.env)),
  };
}

test("at Cloudflare's own daily quota the platform waits until the next day", async () => {
  const s = await refusing("E_DAILY_LIMIT_EXCEEDED");
  const { entries, written } = captureLogs();
  await s.invite("s-tom");
  await s.run();
  expect(s.calls).toHaveLength(1);
  expect(await s.queue()).toMatchObject([{ state: "queued", retries: 0, lease_id: null }]);
  expect(await s.counted()).toBe(50);
  s.accept();
  for (const later of [MINUTE, 5 * MINUTE, 60 * MINUTE]) {
    s.f.advance(later);
    // oxlint-disable-next-line no-await-in-loop -- the clock moves between runs
    await s.run();
  }
  s.f.advance(MIDNIGHT - s.f.env.now() - 1);
  await s.run();
  expect(s.calls).toHaveLength(1);
  s.f.advance(1);
  await s.run();
  expect(s.calls).toEqual(["s-tom@example.test", "s-tom@example.test"]);
  expect(await s.queue()).toMatchObject([{ state: "sent", retries: 0 }]);
  expect(entries()).toMatchObject([
    { level: "WARN", operation: "Mail.retry", failure: "TemporaryFailure" },
  ]);
  expect(written()).not.toMatch(/s-tom|@|activate#|Cloudflare|E_DAILY/u);
});

test("a late answer about yesterday's quota leaves the new day as it is", async () => {
  const s = await school();
  await s.count(5);
  const db = openDb(s.f.env.DB);
  await fillMailDay(db, MIDNIGHT - 1);
  expect(await s.counted()).toBe(5);
  expect(await mailUsedUp(db, NOW)).toBe(false);
  await fillMailDay(db, MIDNIGHT);
  expect(await mailUsedUp(db, MIDNIGHT - 1)).toBe(true);
});

test("another error of Cloudflare is repeated as before", async () => {
  const s = await refusing("E_RATE_LIMIT_EXCEEDED");
  const { entries, written } = captureLogs();
  await s.invite("s-tom");
  await s.run();
  expect(await s.queue()).toMatchObject([{ state: "queued", retries: 1 }]);
  expect(await s.counted()).toBe(1);
  s.accept();
  s.f.advance(MINUTE);
  await s.run();
  expect(await s.queue()).toMatchObject([{ state: "sent" }]);
  expect(entries()).toMatchObject([
    { level: "WARN", operation: "Mail.retry", failure: "TemporaryFailure" },
  ]);
  expect(written()).not.toMatch(/s-tom|@|activate#|Cloudflare|E_RATE/u);
});

test("Today says that no more emails go out, until the next day begins", async () => {
  const c = await office(NOW);
  const { send } = mailbox();
  c.f.env.STAGE = "production";
  await c.run("UPDATE settings SET value='Asia/Taipei' WHERE key='timezone'");
  const invited = await c.ines("/admin/students/s-tom/invitations", "POST", {
    email: "s-tom@example.test",
    reason: "New student",
  });
  expect(invited.status).toBe(200);
  await deliverDue(c.f.env, send);
  const count = (attempts: number) =>
    c.run("UPDATE rate_limits SET count=? WHERE key='mail:day'", attempts);
  const usedUp = async () => (await c.today()).emailsUsedUp;
  await count(49);
  expect(await usedUp()).toBe(false);
  await count(50);
  expect(await usedUp()).toBe(true);
  await c.until(MIDNIGHT - 1);
  expect(await usedUp()).toBe(true);
  await c.until(MIDNIGHT);
  expect(await usedUp()).toBe(false);
});
