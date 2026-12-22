import type { ApiEnv } from "./index";
import { unseal } from "./secrets";

export interface Message {
  to: string;
  subject: string;
  text: string;
}
export type SendMail = (message: Message, deliveryId: string) => Promise<void>;

const LEASE_MS = 2 * 60_000;
const RETRY_MINUTES = [1, 5, 15, 60];
// Small batches keep a scheduled run within the free plan's CPU limit.
const BATCH = 5;

function resend(apiKey: string, from: string): SendMail {
  return async (message, deliveryId) => {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        authorization: "Bearer " + apiKey,
        "content-type": "application/json",
        "idempotency-key": deliveryId,
      },
      body: JSON.stringify({
        from,
        to: [message.to],
        subject: message.subject,
        text: message.text,
      }),
    });
    if (!response.ok) throw new Error("Mail provider answered " + response.status);
  };
}

// Without complete settings nothing is sent, and queued mail waits instead of failing.
export function mailer(env: ApiEnv): SendMail | null {
  if (!env.RESEND_API_KEY || !env.MAIL_FROM || recipient(env, "") === null) return null;
  return resend(env.RESEND_API_KEY, env.MAIL_FROM);
}

// Only production writes to real people. Other stages need a test inbox or send nothing.
function recipient(env: ApiEnv, address: string): string | null {
  return env.STAGE === "production" ? address : (env.MAIL_REDIRECT ?? null);
}

function invitationMessage(env: ApiEnv, to: string, staff: boolean, token: string): Message {
  const portal = staff ? env.ORIGINS.admin : env.ORIGINS.members;
  return {
    to,
    subject: staff
      ? "Your Bubbly Chinese Academy staff account"
      : "Your invitation to Bubbly Chinese Academy",
    text: [
      staff
        ? "Set up your staff account for Bubbly Chinese Academy:"
        : "Ines has invited you to the Bubbly Chinese Academy student portal:",
      portal + "/activate#" + token,
      "Continue with the Google account that uses this email address. The link works once and expires after seven days.",
      "If you were not expecting this, you can ignore it.",
    ].join("\n\n"),
  };
}

interface DueRow {
  id: string;
  ciphertext: string;
  retries: number;
  email: string;
  staff: number;
  usable: number;
}

async function deliver(env: ApiEnv, send: SendMail, row: DueRow, lease: string): Promise<boolean> {
  const finish = (state: "sent" | "failed" | "cancelled") =>
    env.DB.prepare(
      "UPDATE outbox SET state=?,ciphertext=NULL,lease_id=NULL,lease_until=NULL WHERE id=? AND lease_id=?",
    )
      .bind(state, row.id, lease)
      .run();
  if (row.usable !== 1) {
    await finish("cancelled");
    return false;
  }
  const to = recipient(env, row.email);
  try {
    if (to === null) throw new Error("No test inbox configured");
    const token = await unseal(env.MAIL_SECRET, row.id, row.ciphertext);
    await send(invitationMessage(env, to, row.staff === 1, token), row.id);
  } catch {
    const minutes = RETRY_MINUTES[row.retries];
    if (minutes === undefined) await finish("failed");
    else
      await env.DB.prepare(
        "UPDATE outbox SET retries=retries+1,next_attempt=?,lease_id=NULL,lease_until=NULL WHERE id=? AND lease_id=?",
      )
        .bind(env.now() + minutes * 60_000, row.id, lease)
        .run();
    return false;
  }
  await finish("sent");
  return true;
}

export async function deliverDue(env: ApiEnv, send: SendMail): Promise<number> {
  const now = env.now();
  const lease = crypto.randomUUID();
  await env.DB.prepare(
    `UPDATE outbox SET lease_id=?1,lease_until=?2 WHERE id IN (
       SELECT id FROM outbox WHERE state='queued' AND ciphertext IS NOT NULL AND next_attempt<=?3
         AND (lease_until IS NULL OR lease_until<=?3) ORDER BY next_attempt LIMIT ?4)`,
  )
    .bind(lease, now + LEASE_MS, now, BATCH)
    .run();
  const { results } = await env.DB.prepare(
    `SELECT o.id,o.ciphertext,o.retries,i.email,i.student_id IS NULL AS staff,
       (i.revoked_at IS NULL AND i.accepted_at IS NULL AND i.expires_at>?2) AS usable
     FROM outbox o JOIN invitations i ON i.id=o.invitation_id AND i.version=o.version
     WHERE o.lease_id=?1`,
  )
    .bind(lease, now)
    .all<DueRow>();
  const sent = await Promise.all(results.map((row) => deliver(env, send, row, lease)));
  return sent.filter(Boolean).length;
}

// Removes expired working data. Nobody can use any of it any more.
export async function cleanUp(env: ApiEnv): Promise<void> {
  const now = env.now();
  await env.DB.batch([
    env.DB.prepare("DELETE FROM rate_limits WHERE expires_at<=?").bind(now),
    env.DB.prepare("DELETE FROM session WHERE expires_at<=?").bind(now),
    env.DB.prepare("DELETE FROM verification WHERE expires_at<=?").bind(now),
    env.DB.prepare(
      `DELETE FROM user WHERE pending_attempt_id IN (SELECT id FROM attempts WHERE expires_at<=?)
         AND NOT EXISTS (SELECT 1 FROM roles r WHERE r.user_id=user.id)
         AND NOT EXISTS (SELECT 1 FROM students s WHERE s.user_id=user.id)`,
    ).bind(now),
  ]);
}
