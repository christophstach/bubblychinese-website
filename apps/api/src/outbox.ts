import { eq, sql } from "drizzle-orm";
import type { Write } from "./batch";
import type { Db } from "./db";
import { outbox } from "./schema/academy";

interface InvitationMail {
  id: string;
  invitationId: string;
  version: number;
  ciphertext: string;
  now: number;
  expiresAt: number;
}

// Synchronous so the builder joins a batch instead of executing on await.
export const queueInvitation = (db: Db, mail: InvitationMail): Write =>
  db.insert(outbox).values({
    id: mail.id,
    deliveryKey: "invitation:" + mail.invitationId,
    invitationId: mail.invitationId,
    purpose: "invitation",
    version: mail.version,
    ciphertext: mail.ciphertext,
    nextAttempt: mail.now,
    createdAt: mail.now,
    expiresAt: mail.expiresAt,
  });

// Stops unsent mail and forgets its secret.
export const cancelInvitationMail = (db: Db, invitationId: string): Write =>
  db
    .update(outbox)
    .set({
      ciphertext: null,
      leaseId: null,
      leaseUntil: null,
      state: sql<
        "queued" | "sent" | "failed" | "cancelled"
      >`CASE ${outbox.state} WHEN 'queued' THEN 'cancelled' ELSE ${outbox.state} END`,
    })
    .where(eq(outbox.invitationId, invitationId));
