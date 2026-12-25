import type { InvitationStatus, Invite, IssuedInvitation, Me } from "@bubblychinese/contracts";
import type { D1PreparedStatement } from "@cloudflare/workers-types";
import { normalizeEmail } from "./db";
import { requireAdmin } from "./directory";
import { Failure } from "./failure";
import type { ApiEnv } from "./index";
import { digest } from "./limits";
import { commitChange } from "./operations";
import { cancelInvitationMail, queueInvitation } from "./outbox";
import { randomToken } from "./secrets";

const INVITATION_MS = 7 * 86_400_000;

interface InvitationRow {
  id: string;
  version: number;
  email: string;
  expires_at: number;
  revoked_at: number | null;
  accepted_at: number | null;
  delivery: InvitationStatus["delivery"] | null;
}

function stateOf(row: InvitationRow, now: number): InvitationStatus["state"] {
  if (row.accepted_at !== null) return "accepted";
  if (row.revoked_at !== null) return "revoked";
  return row.expires_at <= now ? "expired" : "open";
}

export async function invitationHistory(
  env: ApiEnv,
  actor: Me,
  studentId: string,
): Promise<InvitationStatus[]> {
  requireAdmin(actor);
  const { results } = await env.DB.prepare(
    `SELECT i.id,i.version,i.email,i.expires_at,i.revoked_at,i.accepted_at,
       (SELECT o.state FROM outbox o WHERE o.invitation_id=i.id ORDER BY o.created_at DESC LIMIT 1) AS delivery
     FROM invitations i WHERE i.student_id=? ORDER BY i.version DESC`,
  )
    .bind(studentId)
    .all<InvitationRow>();
  return results.map((row) => ({
    id: row.id,
    version: row.version,
    email: row.email,
    expiresAt: row.expires_at,
    state: stateOf(row, env.now()),
    delivery: row.delivery ?? "cancelled",
  }));
}

// Ends an open invitation. Fails the batch if it was accepted or replaced meanwhile.
const revokeOpen = (env: ApiEnv, id: string): D1PreparedStatement =>
  env.DB.prepare(
    "UPDATE invitations SET revoked_at=? WHERE id=? AND revoked_at IS NULL AND accepted_at IS NULL",
  ).bind(env.now(), id);
export const dropProofs = (env: ApiEnv, id: string): D1PreparedStatement[] => [
  env.DB.prepare(
    "UPDATE attempts SET consumed_at=? WHERE invitation_id=? AND consumed_at IS NULL",
  ).bind(env.now(), id),
  cancelInvitationMail(env, id),
];

interface NewInvitation {
  studentId: string | null;
  email: string;
  version: number;
  replaces: string | null;
}

// Prepares a new version with its own token and queued email. The administrator has no student.
export async function openInvitation(
  env: ApiEnv,
  invitation: NewInvitation,
): Promise<{ id: string; token: string; writes: D1PreparedStatement[] }> {
  const { studentId, email, version, replaces } = invitation;
  const now = env.now();
  const id = crypto.randomUUID();
  const token = randomToken();
  const expiresAt = now + INVITATION_MS;
  const values = [id, email, version, await digest(token), now, expiresAt];
  const insert =
    studentId === null
      ? env.DB.prepare(
          `INSERT INTO invitations (id,purpose,email,version,digest,created_at,expires_at)
           VALUES (?1,'admin',?2,?3,?4,?5,?6)`,
        ).bind(...values)
      : env.DB.prepare(
          `INSERT INTO invitations (id,student_id,purpose,email,version,digest,created_at,expires_at)
           SELECT ?1,id,'member',?2,?3,?4,?5,?6 FROM students WHERE id=?7 AND status<>'suspended'`,
        ).bind(...values, studentId);
  return {
    id,
    token,
    writes: [
      ...(replaces === null ? [] : [revokeOpen(env, replaces)]),
      insert,
      await queueInvitation(env, { invitationId: id, version, token, expiresAt }),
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
  const now = env.now();
  const email = normalizeEmail(input.email);
  const status = await env.DB.prepare("SELECT status FROM students WHERE id=?")
    .bind(studentId)
    .first<string>("status");
  if (status === null) throw new Failure("NotFound");
  if (status === "suspended") throw new Failure("Conflict");

  const history = await invitationHistory(env, actor, studentId);
  const previous = history.find((entry) => entry.state === "open" || entry.state === "expired");
  const replayed = await env.DB.prepare(
    "SELECT 1 AS found FROM operations WHERE actor=? AND action='invitation.issue' AND target=? AND key=?",
  )
    .bind(actor.userId, studentId, key)
    .first("found");
  // A new address needs an explicit revocation.
  if (replayed === null && previous && previous.email !== email) throw new Failure("Conflict");

  const {
    id: newId,
    token,
    writes,
  } = await openInvitation(env, {
    studentId,
    email,
    version: (history[0]?.version ?? 0) + 1,
    replaces: previous?.id ?? null,
  });
  const id = await commitChange(env.DB, {
    actor,
    action: "invitation.issue",
    target: studentId,
    key,
    input,
    reason: input.reason,
    now,
    writes,
    cleanup: previous ? dropProofs(env, previous.id) : [],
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
  const found = await env.DB.prepare("SELECT 1 AS found FROM invitations WHERE id=?")
    .bind(id)
    .first("found");
  if (found === null) throw new Failure("NotFound");
  await commitChange(env.DB, {
    actor,
    action: "invitation.revoke",
    target: id,
    key,
    input: { reason },
    reason,
    now: env.now(),
    writes: [revokeOpen(env, id)],
    cleanup: dropProofs(env, id),
  });
}
