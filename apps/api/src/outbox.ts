import type { Portal } from "@bubblychinese/contracts";
import { and, asc, eq, inArray, isNotNull, isNull, lte, or, sql } from "drizzle-orm";
import { Schema } from "effect";
import type { Write } from "./batch";
import type { Db } from "./db";
import { invitations, outbox } from "./schema/academy";
import { user } from "./schema/auth";

export type RecoveryPurpose = `${"reset" | "google-help"}:${Portal}`;

const PurposeSchema = Schema.Literals([
  "invitation",
  "reset:members",
  "reset:admin",
  "google-help:members",
  "google-help:admin",
]);
const FlagSchema = Schema.Literals([0, 1]);
const decodeNullableText = Schema.decodeUnknownSync(Schema.NullOr(Schema.String));
const DeliveryInputSchema = Schema.Struct({
  id: Schema.NonEmptyString,
  purpose: PurposeSchema,
  ciphertext: Schema.NonEmptyString,
  retries: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
  email: Schema.NonEmptyString,
  admin: FlagSchema,
});
export const decodeDeliveryInput = Schema.decodeUnknownResult(DeliveryInputSchema);

interface InvitationMail {
  id: string;
  invitationId: string;
  version: number;
  ciphertext: string;
  now: number;
  expiresAt: number;
}

interface RecoveryMail {
  id: string;
  requestId: string;
  userId: string;
  purpose: RecoveryPurpose;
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

export const queueRecovery = (db: Db, mail: RecoveryMail): Write =>
  db.insert(outbox).values({
    id: mail.id,
    deliveryKey: "recovery:" + mail.requestId,
    userId: mail.userId,
    purpose: mail.purpose,
    version: 1,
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
      state:
        sql`CASE ${outbox.state} WHEN 'queued' THEN 'cancelled' ELSE ${outbox.state} END`.mapWith(
          outbox.state,
        ),
    })
    .where(eq(outbox.invitationId, invitationId));

export const cancelRecoveryMail = (db: Db, userId: string): Write =>
  db
    .update(outbox)
    .set({ state: "cancelled", ciphertext: null, leaseId: null, leaseUntil: null })
    .where(and(eq(outbox.state, "queued"), eq(outbox.userId, userId)));

export const cancelExpiredMail = (db: Db, now: number): Write =>
  db
    .update(outbox)
    .set({ state: "cancelled", ciphertext: null, leaseId: null, leaseUntil: null })
    .where(and(eq(outbox.state, "queued"), lte(outbox.expiresAt, now)));

export function claimDueMail(
  db: Db,
  lease: string,
  now: number,
  leaseUntil: number,
  batch: number,
) {
  const due = db
    .select({ id: outbox.id })
    .from(outbox)
    .where(
      and(
        eq(outbox.state, "queued"),
        isNotNull(outbox.ciphertext),
        lte(outbox.nextAttempt, now),
        or(isNull(outbox.leaseUntil), lte(outbox.leaseUntil, now)),
      ),
    )
    .orderBy(asc(outbox.nextAttempt))
    .limit(batch);
  return db.update(outbox).set({ leaseId: lease, leaseUntil }).where(inArray(outbox.id, due));
}

export function readLeasedMail(db: Db, lease: string, now: number) {
  return db
    .select({
      id: outbox.id,
      purpose: outbox.purpose,
      ciphertext: outbox.ciphertext,
      retries: outbox.retries,
      email: sql`coalesce(${invitations.email}, ${user.email})`.mapWith(decodeNullableText),
      admin: sql`${invitations.studentId} IS NULL`.mapWith(Number),
      usable:
        sql`${outbox.expiresAt} > ${now} AND ${invitations.revokedAt} IS NULL AND ${invitations.acceptedAt} IS NULL`.mapWith(
          Number,
        ),
    })
    .from(outbox)
    .leftJoin(
      invitations,
      and(eq(invitations.id, outbox.invitationId), eq(invitations.version, outbox.version)),
    )
    .leftJoin(user, eq(user.id, outbox.userId))
    .where(eq(outbox.leaseId, lease))
    .all();
}

export const finishMail = (
  db: Db,
  id: string,
  lease: string,
  state: "sent" | "failed" | "cancelled",
) =>
  db
    .update(outbox)
    .set({ state, ciphertext: null, leaseId: null, leaseUntil: null })
    .where(and(eq(outbox.id, id), eq(outbox.leaseId, lease)));

// Lets an email wait without counting a retry, so it keeps its place in the queue.
export const releaseMail = (db: Db, id: string, lease: string) =>
  db
    .update(outbox)
    .set({ leaseId: null, leaseUntil: null })
    .where(and(eq(outbox.id, id), eq(outbox.leaseId, lease)));

export const retryMail = (db: Db, id: string, lease: string, nextAttempt: number) =>
  db
    .update(outbox)
    .set({
      retries: sql`${outbox.retries} + 1`,
      nextAttempt,
      leaseId: null,
      leaseUntil: null,
    })
    .where(and(eq(outbox.id, id), eq(outbox.leaseId, lease)));
