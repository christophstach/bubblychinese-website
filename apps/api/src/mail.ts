import type { FailureTag } from "@bubblychinese/contracts";
import { and, eq, inArray, lte, notExists } from "drizzle-orm";
import { Result } from "effect";
import { dayAt, startOfNextDay } from "./academyTime";
import { openDb, type Db } from "./db";
import type { ApiEnv } from "./index";
import { fillMailDay, mailUsedUp, takeMail } from "./limits";
import {
  cancelExpiredMail,
  claimDueMail,
  decodeDeliveryInput,
  finishMail,
  readLeasedMail,
  releaseMail,
  retryMail,
  type RecoveryPurpose,
} from "./outbox";
import { tagOf, reportNow } from "./report";
import { attempts, outbox, rateLimits, roles, students } from "./schema/academy";
import { session, user, verification } from "./schema/auth";
import { unseal } from "./secrets";
import { readSettings } from "./settings";

export interface Message {
  to: string;
  subject: string;
  text: string;
}
// The part of Cloudflare's `send_email` binding used here.
export interface MailBinding {
  send(message: {
    from: string | { name: string; email: string };
    to: string;
    subject: string;
    text: string;
  }): Promise<{ messageId: string }>;
}
export type SendMail = (message: Message, deliveryId: string) => Promise<void>;

const MINUTE = 60_000;
export const LEASE_MS = 2 * MINUTE;
// Strictly below LEASE_MS so a hanging provider never outlives its lease.
export const SEND_TIMEOUT_MS = 30_000;
const RETRY_MINUTES = [1, 5, 15, 60];
// Small batches keep a scheduled run within the free plan's CPU limit.
const BATCH = 5;

class MailTimeoutError extends Error {
  readonly code = "E_MAIL_TIMEOUT";
  constructor() {
    super("Mail send timed out");
    this.name = "MailTimeoutError";
  }
}

// Cloudflare refuses with this code once its own quota for the day is reached.
const isDailyQuota = (error: unknown): boolean =>
  error instanceof Error && "code" in error && error.code === "E_DAILY_LIMIT_EXCEEDED";

function sendWithTimeout(send: SendMail, message: Message, deliveryId: string): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new MailTimeoutError());
    }, SEND_TIMEOUT_MS);
    const settle = (callback: () => void) => {
      clearTimeout(timer);
      callback();
    };
    Promise.resolve()
      .then(() => send(message, deliveryId))
      .then(
        () => {
          settle(resolve);
        },
        (error: unknown) => {
          settle(() => {
            reject(error instanceof Error ? error : new Error("Not an error object"));
          });
        },
      );
  });
}

// "Name <address>" or a bare address.
function sender(from: string) {
  const [, name, email] = /^(.+?)\s*<([^<>]+)>$/u.exec(from.trim()) ?? [];
  return name && email ? { name, email } : from;
}

// Without complete settings nothing is sent, and queued mail waits instead of failing.
export function mailer(env: ApiEnv): SendMail | null {
  const { EMAIL, MAIL_FROM } = env;
  if (!EMAIL || !MAIL_FROM || recipient(env, "") === null) return null;
  return async ({ to, subject, text }) => {
    await EMAIL.send({ from: sender(MAIL_FROM), to, subject, text });
  };
}

// Only production writes to real people. Other stages need a test inbox or send nothing.
export function recipient(
  env: Pick<ApiEnv, "STAGE" | "MAIL_REDIRECT">,
  address: string,
): string | null {
  return env.STAGE === "production" ? address : (env.MAIL_REDIRECT ?? null);
}

function invitationMessage(env: ApiEnv, to: string, admin: boolean, token: string): Message {
  const portal = admin ? env.ORIGINS.admin : env.ORIGINS.members;
  return {
    to,
    subject: admin
      ? "Your Bubbly Chinese Academy admin account"
      : "Your invitation to Bubbly Chinese Academy",
    text: [
      admin
        ? "Set up your admin account for Bubbly Chinese Academy:"
        : "Ines has invited you to the Bubbly Chinese Academy student portal:",
      portal + "/activate#" + token,
      "Choose a password, or continue with the Google account that uses this email address. The link works once and expires after seven days.",
      "If you were not expecting this, you can ignore it.",
    ].join("\n\n"),
  };
}

function recoveryMessage(
  env: ApiEnv,
  to: string,
  purpose: RecoveryPurpose,
  token: string,
): Message {
  const portal = purpose.endsWith(":admin") ? env.ORIGINS.admin : env.ORIGINS.members;
  const reset = purpose.startsWith("reset:");
  return {
    to,
    subject: reset ? "Reset your Bubbly Chinese Academy password" : "Signing in with Google",
    text: [
      ...(reset
        ? [
            "Choose a new password for Bubbly Chinese Academy:",
            portal + "/reset#" + token,
            "The link works once and expires within 30 minutes. Using it signs you out everywhere.",
          ]
        : [
            "Your Bubbly Chinese Academy account has no password. Sign in with Google instead:",
            portal + "/login",
            "After signing in, you can add a password in your settings. If you cannot get into your Google account, use Google's account recovery.",
          ]),
      "If you did not ask for this, you can ignore it.",
    ].join("\n\n"),
  };
}

type DueRow = Awaited<ReturnType<typeof readLeasedMail>>[number];

async function failDelivery(db: Db, id: string, lease: string, failure: FailureTag): Promise<void> {
  const updated = await finishMail(db, id, lease, "failed").returning({ id: outbox.id }).get();
  if (updated) reportNow("Mail.fail", failure);
}

// What the emails of one run share.
interface Run {
  lease: string;
  now: number;
  // When the day of the run is over.
  dayEnds: number;
}

async function deliver(
  db: Db,
  env: ApiEnv,
  send: SendMail,
  row: DueRow,
  { lease, now, dayEnds }: Run,
): Promise<boolean> {
  if (row.usable !== 1) {
    await finishMail(db, row.id, lease, "cancelled").run();
    return false;
  }
  const decoded = decodeDeliveryInput(row);
  if (Result.isFailure(decoded)) {
    await failDelivery(db, row.id, lease, "Validation");
    return false;
  }
  const delivery = decoded.success;
  try {
    const to = recipient(env, delivery.email);
    if (to === null) throw new Error("No test inbox configured");
    const token = await unseal(env.MAIL_SECRET, delivery.id, delivery.ciphertext);
    const message =
      delivery.purpose === "invitation"
        ? invitationMessage(env, to, delivery.admin === 1, token)
        : recoveryMessage(env, to, delivery.purpose, token);
    // Right before sending, so only a message that is ready takes a place.
    if (!(await takeMail(db, now, dayEnds))) {
      await releaseMail(db, delivery.id, lease).run();
      return false;
    }
    await sendWithTimeout(send, message, delivery.id);
  } catch (error) {
    if (isDailyQuota(error)) {
      await db.batch([fillMailDay(db, dayEnds), releaseMail(db, delivery.id, lease)]);
      reportNow("Mail.retry", tagOf(error));
      return false;
    }
    const minutes = RETRY_MINUTES[delivery.retries];
    if (minutes === undefined) {
      await failDelivery(db, delivery.id, lease, tagOf(error));
    } else {
      const updated = await retryMail(db, delivery.id, lease, env.now() + minutes * MINUTE)
        .returning({ id: outbox.id })
        .get();
      if (updated) reportNow("Mail.retry", tagOf(error));
    }
    return false;
  }
  await finishMail(db, delivery.id, lease, "sent").run();
  return true;
}

export async function deliverDue(env: ApiEnv, send: SendMail): Promise<number> {
  const db = openDb(env.DB);
  const now = env.now();
  if (await mailUsedUp(db, now)) return 0;
  const lease = crypto.randomUUID();
  await claimDueMail(db, lease, now, now + LEASE_MS, BATCH).run();
  const rows = await readLeasedMail(db, lease, now);
  if (rows.length === 0) return 0;
  // The day ends at midnight where Ines teaches.
  const { timezone } = await readSettings(env);
  const dayEnds = startOfNextDay(dayAt(now, timezone), timezone);
  const run = { lease, now, dayEnds };
  const sent = await Promise.all(rows.map((row) => deliver(db, env, send, row, run)));
  return sent.filter(Boolean).length;
}

// Removes expired working data. Nobody can use any of it any more.
export async function cleanUp(env: ApiEnv): Promise<void> {
  const db = openDb(env.DB);
  const now = env.now();
  const expiredAt = new Date(now);
  const expiredAttempts = db
    .select({ id: attempts.id })
    .from(attempts)
    .where(lte(attempts.expiresAt, now));
  await db.batch([
    cancelExpiredMail(db, now),
    db.delete(rateLimits).where(lte(rateLimits.expiresAt, now)),
    db.delete(session).where(lte(session.expiresAt, expiredAt)),
    db.delete(verification).where(lte(verification.expiresAt, expiredAt)),
    db
      .delete(user)
      .where(
        and(
          inArray(user.pendingAttemptId, expiredAttempts),
          notExists(db.select({ role: roles.role }).from(roles).where(eq(roles.userId, user.id))),
          notExists(
            db.select({ id: students.id }).from(students).where(eq(students.userId, user.id)),
          ),
        ),
      ),
  ]);
}
