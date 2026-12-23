import type { D1PreparedStatement } from "@cloudflare/workers-types";
import type { Attempt } from "./attempts";
import type { ApiEnv } from "./index";
import { normalizeEmail } from "./db";
import { Failure } from "./failure";
import { commitChange } from "./operations";
import { dropProofs, openInvitation } from "./invitations";

interface Claim {
  studentId: string | null;
  contactIds: string[];
}

function memberWrites(env: ApiEnv, userId: string, studentId: string, contactIds: string[]) {
  return [
    env.DB.prepare(
      `UPDATE students SET user_id=?1,status='active'
       WHERE id=?2 AND status<>'suspended' AND (user_id IS NULL OR user_id=?1)`,
    ).bind(userId, studentId),
    env.DB.prepare(
      `INSERT INTO roles (user_id,role,created_at) VALUES (?,'member',?)
       ON CONFLICT(user_id,role) DO UPDATE SET role=excluded.role`,
    ).bind(userId, env.now()),
    ...contactIds.map((contactId) =>
      env.DB.prepare("UPDATE contacts SET student_id=? WHERE id=? AND student_id IS NULL").bind(
        studentId,
        contactId,
      ),
    ),
  ];
}

const NO_ADMIN = "NOT EXISTS (SELECT 1 FROM roles WHERE role='admin')";

// An existing administrator closes this path.
function adminWrites(env: ApiEnv, userId: string) {
  return [
    env.DB.prepare(
      `INSERT INTO roles (user_id,role,created_at)
       SELECT ?1,'admin',?2 WHERE ${NO_ADMIN}`,
    ).bind(userId, env.now()),
  ];
}

// Grants access and claims every selected record, or changes nothing.
// Writes in account create the user first, in the same batch.
export async function accept(
  env: ApiEnv,
  attempt: Attempt,
  userId: string,
  account: D1PreparedStatement[] = [],
): Promise<void> {
  const now = env.now();
  const [invitation, contacts] = await env.DB.batch<{
    student_id?: string | null;
    contact_id?: string;
  }>([
    env.DB.prepare("SELECT student_id FROM invitations WHERE id=?").bind(attempt.invitationId),
    env.DB.prepare("SELECT contact_id FROM invitation_contacts WHERE invitation_id=?").bind(
      attempt.invitationId,
    ),
  ]);
  const found = invitation?.results[0];
  if (!found) throw new Failure("NotFound");
  const claim: Claim = {
    studentId: found.student_id ?? null,
    contactIds: (contacts?.results ?? []).flatMap((row) => row.contact_id ?? []),
  };
  const consume: D1PreparedStatement = env.DB.prepare(
    `UPDATE invitations SET accepted_at=?1,accepted_by=?2
     WHERE id=?3 AND version=?4 AND email=(SELECT email FROM user WHERE id=?2)
       AND expires_at>?1 AND revoked_at IS NULL AND accepted_at IS NULL`,
  ).bind(now, userId, attempt.invitationId, attempt.version);
  await commitChange(env.DB, {
    actor: { userId },
    action: "invitation.accept",
    target: attempt.invitationId,
    key: attempt.id,
    input: claim,
    reason: account.length > 0 ? "Accepted with a new password" : "Accepted with an account",
    now,
    writes: [
      ...account,
      consume,
      ...(claim.studentId === null
        ? adminWrites(env, userId)
        : memberWrites(env, userId, claim.studentId, claim.contactIds)),
      env.DB.prepare("UPDATE user SET pending_attempt_id=NULL WHERE id=?").bind(userId),
    ],
    cleanup: dropProofs(env, attempt.invitationId),
  });
}

export const awaitsAdmin = async (env: ApiEnv): Promise<boolean> =>
  Boolean(env.ADMIN_EMAIL?.trim()) &&
  (await env.DB.prepare(`SELECT ${NO_ADMIN} AS open`).first("open")) === 1;

// The configured address needs no invitation while nobody administers the academy.
export const isFirstAdmin = async (env: ApiEnv, email: string): Promise<boolean> =>
  normalizeEmail(env.ADMIN_EMAIL ?? "") === normalizeEmail(email) && (await awaitsAdmin(env));

export async function claimFirstAdmin(env: ApiEnv, userId: string): Promise<void> {
  const user = await env.DB.prepare("SELECT email FROM user WHERE id=? AND email_verified=1")
    .bind(userId)
    .first<{ email: string }>();
  if (!user || !(await isFirstAdmin(env, user.email))) return;
  await commitChange(env.DB, {
    actor: { userId },
    action: "admin.first-sign-in",
    target: userId,
    key: crypto.randomUUID(),
    input: null,
    reason: "The configured address signed in first",
    now: env.now(),
    writes: adminWrites(env, userId),
  });
}

// Invites the configured administrator until one exists. Runs only on the schedule.
export async function ensureBootstrap(
  env: ApiEnv,
): Promise<"issued" | "already-issued" | "closed" | "not-configured"> {
  const email = env.ADMIN_EMAIL?.trim().toLowerCase();
  if (!email) return "not-configured";
  const admin = await env.DB.prepare("SELECT 1 AS found FROM roles WHERE role='admin'").first(
    "found",
  );
  if (admin !== null) return "closed";
  const latest = await env.DB.prepare(
    `SELECT i.id,i.version,i.email,i.expires_at,
       (i.revoked_at IS NULL AND i.accepted_at IS NULL) AS open,
       EXISTS (SELECT 1 FROM outbox o WHERE o.invitation_id=i.id AND o.state='failed') AS undelivered
     FROM invitations i WHERE i.student_id IS NULL ORDER BY i.created_at DESC,i.version DESC LIMIT 1`,
  ).first<{
    id: string;
    version: number;
    email: string;
    expires_at: number;
    open: number;
    undelivered: number;
  }>();
  const open = latest?.open === 1 ? latest : null;
  // A failed delivery would otherwise lock everyone out until the link expires.
  if (open?.email === email && open.expires_at > env.now() && open.undelivered === 0)
    return "already-issued";
  const { id, writes } = await openInvitation(env, {
    studentId: null,
    email,
    version: (latest?.version ?? 0) + 1,
    contactIds: [],
    replaces: open?.id ?? null,
  });
  await commitChange(env.DB, {
    actor: { userId: "system" },
    action: "admin.bootstrap",
    target: email,
    key: id,
    input: { email },
    reason: "No administrator exists yet",
    now: env.now(),
    writes,
    cleanup: open ? dropProofs(env, open.id) : [],
  });
  return "issued";
}
