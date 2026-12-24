import type { Me } from "@bubblychinese/contracts";
import { requireAdmin } from "./directory";
import { Failure } from "./failure";
import type { ApiEnv } from "./index";
import { commitChange, replaySafe } from "./operations";

// What Ines needs for her records. A student with any of it can only be suspended.
const NO_HISTORY = `NOT EXISTS (SELECT 1 FROM orders WHERE student_id=?1)
  AND NOT EXISTS (SELECT 1 FROM packages WHERE student_id=?1)
  AND NOT EXISTS (SELECT 1 FROM lessons WHERE student_id=?1
    OR contact_id IN (SELECT id FROM contacts WHERE student_id=?1))`;

const INVITATIONS = "SELECT id FROM invitations WHERE student_id=?1";
const ATTEMPTS = `SELECT id FROM attempts WHERE invitation_id IN (${INVITATIONS})`;
// Ines may be a student too. Then her sign-in stays.
const NO_ROLES = "NOT EXISTS (SELECT 1 FROM roles WHERE user_id=?1)";

// Deletes a student without history for good, together with their sign-in.
export async function deleteStudent(
  env: ApiEnv,
  actor: Me,
  id: string,
  key: string,
): Promise<void> {
  requireAdmin(actor);
  const request = { actor, action: "student.delete", target: id, key, input: null };
  const about = (sql: string) => env.DB.prepare(sql).bind(id);
  await replaySafe(env.DB, request, async () => {
    const student = await env.DB.prepare("SELECT user_id FROM students WHERE id=?")
      .bind(id)
      .first<{ user_id: string | null }>();
    if (!student) throw new Failure("NotFound");
    const { user_id: userId } = student;
    const ofUser = (sql: string) => env.DB.prepare(sql).bind(userId);
    return commitChange(env.DB, {
      ...request,
      reason: "Student deleted by the administrator",
      now: env.now(),
      // Matches nothing, and so undoes everything, if there is history or somebody just activated.
      writes: [
        env.DB.prepare(
          `UPDATE students SET status='suspended' WHERE id=?1 AND user_id IS ?2 AND ${NO_HISTORY}`,
        ).bind(id, userId),
      ],
      cleanup: [
        // Accounts from a trip to Google that never gained access.
        about(
          `DELETE FROM user WHERE pending_attempt_id IN (${ATTEMPTS})
             AND NOT EXISTS (SELECT 1 FROM roles r WHERE r.user_id=user.id)
             AND NOT EXISTS (SELECT 1 FROM students s WHERE s.user_id=user.id)`,
        ),
        about(`UPDATE user SET pending_attempt_id=NULL WHERE pending_attempt_id IN (${ATTEMPTS})`),
        about(`DELETE FROM attempts WHERE invitation_id IN (${INVITATIONS})`),
        about(`DELETE FROM outbox WHERE invitation_id IN (${INVITATIONS})`),
        about(
          `DELETE FROM invitation_contacts WHERE invitation_id IN (${INVITATIONS})
             OR contact_id IN (SELECT id FROM contacts WHERE student_id=?1)`,
        ),
        about("DELETE FROM invitations WHERE student_id=?1"),
        about("DELETE FROM contacts WHERE student_id=?1"),
        about("DELETE FROM students WHERE id=?1"),
        ...(userId === null
          ? []
          : [
              ofUser("DELETE FROM roles WHERE user_id=?1 AND role='member'"),
              ofUser("DELETE FROM session WHERE user_id=?1 AND audience='members'"),
              ofUser(
                "DELETE FROM verification WHERE value=?1 AND identifier LIKE 'reset:members:%'",
              ),
              ofUser(`DELETE FROM outbox WHERE user_id=?1 AND ${NO_ROLES}`),
              // Takes the password, the link to Google and the sessions with it.
              ofUser(`DELETE FROM user WHERE id=?1 AND ${NO_ROLES}`),
            ]),
      ],
    });
  });
}
