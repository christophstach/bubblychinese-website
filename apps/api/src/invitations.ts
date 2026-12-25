import {
  InvitationStatusSchema,
  type InvitationStatus,
  type Invite,
  type IssuedInvitation,
  type Me,
} from "@bubblychinese/contracts";
import { and, desc, eq, isNull, ne, sql } from "drizzle-orm";
import { Context, type Effect, Layer, Schema } from "effect";
import { commitChange, type Write } from "./batch";
import { normalizeEmail, openDb, type Db } from "./db";
import { requireAdmin } from "./directory";
import { Failure } from "./failure";
import type { ApiEnv } from "./index";
import { digest } from "./limits";
import { cancelInvitationMail, queueInvitation } from "./outbox";
import { named } from "./runtime";
import { attempts, invitations, operations, outbox, students } from "./schema/academy";
import { randomToken, seal } from "./secrets";

const INVITATION_MS = 7 * 86_400_000;
const decodeDelivery = Schema.decodeUnknownSync(
  Schema.NullOr(InvitationStatusSchema.fields.delivery),
);

function stateOf(
  row: { expiresAt: number; revokedAt: number | null; acceptedAt: number | null },
  now: number,
): InvitationStatus["state"] {
  if (row.acceptedAt !== null) return "accepted";
  if (row.revokedAt !== null) return "revoked";
  return row.expiresAt <= now ? "expired" : "open";
}

export async function invitationHistory(
  env: ApiEnv,
  actor: Me,
  studentId: string,
): Promise<InvitationStatus[]> {
  requireAdmin(actor);
  const now = env.now();
  const rows = await openDb(env.DB)
    .select({
      id: invitations.id,
      version: invitations.version,
      email: invitations.email,
      expiresAt: invitations.expiresAt,
      revokedAt: invitations.revokedAt,
      acceptedAt: invitations.acceptedAt,
      delivery: sql`(
        SELECT ${outbox.state} FROM ${outbox}
        WHERE ${outbox.invitationId}=${invitations.id}
        ORDER BY ${outbox.createdAt} DESC LIMIT 1
      )`.mapWith(decodeDelivery),
    })
    .from(invitations)
    .where(eq(invitations.studentId, studentId))
    .orderBy(desc(invitations.version))
    .all();
  return rows.map((row) => ({
    id: row.id,
    version: row.version,
    email: row.email,
    expiresAt: row.expiresAt,
    state: stateOf(row, now),
    delivery: row.delivery ?? "cancelled",
  }));
}

// Ends an open invitation. Fails the batch if it was accepted or replaced meanwhile.
const revokeOpen = (db: Db, now: number, id: string): Write =>
  db
    .update(invitations)
    .set({ revokedAt: now })
    .where(
      and(eq(invitations.id, id), isNull(invitations.revokedAt), isNull(invitations.acceptedAt)),
    );

export const dropProofs = (db: Db, now: number, id: string): Write[] => [
  db
    .update(attempts)
    .set({ consumedAt: now })
    .where(and(eq(attempts.invitationId, id), isNull(attempts.consumedAt))),
  cancelInvitationMail(db, id),
];

interface NewInvitation {
  studentId: string | null;
  email: string;
  version: number;
  replaces: string | null;
}

// Prepares a new version with its own token and queued email. The administrator has no student.
export async function openInvitation(
  db: Db,
  env: ApiEnv,
  invitation: NewInvitation,
): Promise<{ id: string; token: string; writes: Write[] }> {
  const { studentId, email, version, replaces } = invitation;
  const now = env.now();
  const id = crypto.randomUUID();
  const mailId = crypto.randomUUID();
  const token = randomToken();
  const expiresAt = now + INVITATION_MS;
  const [tokenDigest, ciphertext] = await Promise.all([
    digest(token),
    seal(env.MAIL_SECRET, mailId, token),
  ]);
  const insert: Write =
    studentId === null
      ? db.insert(invitations).values({
          id,
          purpose: "admin",
          email,
          version,
          digest: tokenDigest,
          createdAt: now,
          expiresAt,
        })
      : db.insert(invitations).select((qb) =>
          qb
            .select({
              id: sql`${id}`.mapWith(invitations.id).as("id"),
              studentId: students.id,
              purpose: sql`'member'`.mapWith(invitations.purpose).as("purpose"),
              email: sql`${email}`.mapWith(invitations.email).as("email"),
              version: sql`${version}`.mapWith(invitations.version).as("version"),
              digest: sql`${tokenDigest}`.mapWith(invitations.digest).as("digest"),
              createdAt: sql`${now}`.mapWith(invitations.createdAt).as("created_at"),
              expiresAt: sql`${expiresAt}`.mapWith(invitations.expiresAt).as("expires_at"),
            })
            .from(students)
            .where(and(eq(students.id, studentId), ne(students.status, "suspended"))),
        );
  return {
    id,
    token,
    writes: [
      ...(replaces === null ? [] : [revokeOpen(db, now, replaces)]),
      insert,
      queueInvitation(db, { id: mailId, invitationId: id, version, ciphertext, now, expiresAt }),
    ],
  };
}

export async function issue(
  env: ApiEnv,
  actor: Me,
  studentId: string,
  input: Invite,
  key: string,
): Promise<IssuedInvitation> {
  requireAdmin(actor);
  const db = openDb(env.DB);
  const now = env.now();
  const email = normalizeEmail(input.email);
  const student = await db
    .select({ status: students.status })
    .from(students)
    .where(eq(students.id, studentId))
    .get();
  if (!student) throw new Failure("NotFound");
  if (student.status === "suspended") throw new Failure("Conflict");

  const history = await invitationHistory(env, actor, studentId);
  const previous = history.find((entry) => entry.state === "open" || entry.state === "expired");
  const replayed = await db
    .select({ key: operations.key })
    .from(operations)
    .where(
      and(
        eq(operations.actor, actor.userId),
        eq(operations.action, "invitation.issue"),
        eq(operations.target, studentId),
        eq(operations.key, key),
      ),
    )
    .get();
  // A new address needs an explicit revocation.
  if (!replayed && previous && previous.email !== email) throw new Failure("Conflict");

  const {
    id: newId,
    token,
    writes,
  } = await openInvitation(db, env, {
    studentId,
    email,
    version: (history[0]?.version ?? 0) + 1,
    replaces: previous?.id ?? null,
  });
  const id = await commitChange(db, {
    actor,
    action: "invitation.issue",
    target: studentId,
    key,
    input,
    reason: input.reason,
    now,
    writes,
    cleanup: previous ? dropProofs(db, now, previous.id) : [],
    result: newId,
  });
  const issued = (await invitationHistory(env, actor, studentId)).find((entry) => entry.id === id);
  if (!issued) throw new Failure("NotFound");
  return { ...issued, link: id === newId ? env.ORIGINS.members + "/activate#" + token : null };
}

export async function revoke(
  env: ApiEnv,
  actor: Me,
  id: string,
  reason: string,
  key: string,
): Promise<void> {
  requireAdmin(actor);
  const db = openDb(env.DB);
  const now = env.now();
  const found = await db
    .select({ id: invitations.id })
    .from(invitations)
    .where(eq(invitations.id, id))
    .get();
  if (!found) throw new Failure("NotFound");
  await commitChange(db, {
    actor,
    action: "invitation.revoke",
    target: id,
    key,
    input: { reason },
    reason,
    now,
    writes: [revokeOpen(db, now, id)],
    cleanup: dropProofs(db, now, id),
  });
}

interface InvitationsOperations {
  readonly history: (actor: Me, studentId: string) => Effect.Effect<InvitationStatus[], Failure>;
  readonly issue: (
    actor: Me,
    studentId: string,
    input: Invite,
    key: string,
  ) => Effect.Effect<IssuedInvitation, Failure>;
  readonly revoke: (
    actor: Me,
    id: string,
    reason: string,
    key: string,
  ) => Effect.Effect<void, Failure>;
}
export class Invitations extends Context.Service<Invitations, InvitationsOperations>()(
  "academy/Invitations",
) {
  static layer(env: ApiEnv): Layer.Layer<Invitations> {
    return Layer.succeed(Invitations, {
      history: (actor, studentId) =>
        named("Invitations.history", () => invitationHistory(env, actor, studentId)),
      issue: (actor, studentId, input, key) =>
        named("Invitations.issue", () => issue(env, actor, studentId, input, key)),
      revoke: (actor, id, reason, key) =>
        named("Invitations.revoke", () => revoke(env, actor, id, reason, key)),
    });
  }
}
