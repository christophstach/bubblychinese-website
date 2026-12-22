import type { D1PreparedStatement } from "@cloudflare/workers-types";
import type { ApiEnv } from "./index";
import { seal } from "./secrets";

interface InvitationMail {
  invitationId: string;
  version: number;
  token: string;
  expiresAt: number;
}

export async function queueInvitation(
  env: ApiEnv,
  mail: InvitationMail,
): Promise<D1PreparedStatement> {
  const id = crypto.randomUUID();
  return env.DB.prepare(
    `INSERT INTO outbox (id,delivery_key,invitation_id,purpose,version,ciphertext,next_attempt,created_at,expires_at)
     VALUES (?1,?2,?3,'invitation',?4,?5,?6,?6,?7)`,
  ).bind(
    id,
    "invitation:" + mail.invitationId,
    mail.invitationId,
    mail.version,
    await seal(env.MAIL_SECRET, id, mail.token),
    env.now(),
    mail.expiresAt,
  );
}

// Stops unsent mail and forgets its secret.
export const cancelInvitationMail = (env: ApiEnv, invitationId: string): D1PreparedStatement =>
  env.DB.prepare(
    `UPDATE outbox SET ciphertext=NULL,lease_id=NULL,lease_until=NULL,
       state=CASE state WHEN 'queued' THEN 'cancelled' ELSE state END
     WHERE invitation_id=?`,
  ).bind(invitationId);
