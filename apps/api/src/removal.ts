import type { Me } from "@bubblychinese/contracts";
import { openCalendar } from "./calendar/connection";
import { JOB_REQUESTS } from "./calendar/jobs";
import { requireAdmin } from "./directory";
import { Failure } from "./failure";
import type { ApiEnv } from "./index";
import { commitChange, replaySafe } from "./operations";

// Everything below uses ?1 as the student. Calls and trials belong to a visitor's record that the
// student may have claimed.
const LESSONS = `SELECT id FROM lessons WHERE student_id=?1
  OR contact_id IN (SELECT id FROM contacts WHERE student_id=?1)`;
const PACKAGES = "SELECT id FROM packages WHERE student_id=?1";
const JOBS = `lesson_id IN (${LESSONS})
  OR series_id IN (SELECT series_id FROM lessons WHERE student_id=?1)`;
// An open job may still write to the calendar.
const NO_OPEN_JOB = `NOT EXISTS (SELECT 1 FROM calendar_jobs
  WHERE state IN ('queued','unclear') AND (${JOBS}))`;
// Uses ?2 as now. A lesson whose last change failed may still have its event.
const AHEAD = `ends_at>?2 AND id IN (${LESSONS}) AND (state IN ('holding','booked')
  OR EXISTS (SELECT 1 FROM calendar_jobs j WHERE j.lesson_id=lessons.id AND j.state='failed'))`;

const INVITATIONS = "SELECT id FROM invitations WHERE student_id=?1";
const ATTEMPTS = `SELECT id FROM attempts WHERE invitation_id IN (${INVITATIONS})`;
// Ines may be a student too. Then her sign-in stays.
const NO_ROLES = "NOT EXISTS (SELECT 1 FROM roles WHERE user_id=?1)";

// Takes the lessons ahead out of Ines's calendar. Google tells the guests. Returns the events, which
// are gone afterwards. Safe to repeat, because an event that is gone already counts as done.
async function clearCalendar(env: ApiEnv, id: string): Promise<string[]> {
  const [settled, ahead] = await Promise.all([
    env.DB.prepare(`SELECT ${NO_OPEN_JOB} AS settled`).bind(id).first<number>("settled"),
    env.DB.prepare(`SELECT DISTINCT event_id AS event FROM lessons WHERE ${AHEAD}`)
      .bind(id, env.now())
      .all<{ event: string }>(),
  ]);
  const events = ahead.results.map(({ event }) => event);
  if (settled !== 1 || events.length > JOB_REQUESTS) throw new Failure("Conflict");
  if (events.length === 0) return events;
  const calendar = await openCalendar(env);
  if (!calendar) throw new Failure("TemporaryFailure");
  await calendar.authorize();
  for (const event of events) {
    // Google slows down whoever sends many at once.
    // oxlint-disable-next-line no-await-in-loop
    await calendar.cancel(event);
  }
  return events;
}

// Deletes a student for good, with their sign-in, orders, payments, packages and lessons.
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
    const cleared = await clearCalendar(env, id);
    const ofUser = (sql: string) => env.DB.prepare(sql).bind(userId);
    return commitChange(env.DB, {
      ...request,
      reason: "Student deleted by the administrator",
      now: env.now(),
      // Matches nothing, and so undoes everything, if somebody just activated, or if a lesson was
      // booked or moved since the calendar was cleared. Being suspended lets the entries go.
      writes: [
        env.DB.prepare(
          `UPDATE students SET status='suspended' WHERE id=?1 AND user_id IS ?3 AND ${NO_OPEN_JOB}
             AND NOT EXISTS (SELECT 1 FROM lessons WHERE ${AHEAD}
               AND event_id NOT IN (SELECT value FROM json_each(?4)))`,
        ).bind(id, env.now(), userId, JSON.stringify(cleared)),
      ],
      cleanup: [
        about(
          `DELETE FROM credit_entries WHERE package_id IN (${PACKAGES}) OR lesson_id IN (${LESSONS})`,
        ),
        about(`DELETE FROM settlements WHERE lesson_id IN (${LESSONS})`),
        about(`DELETE FROM slots WHERE lesson_id IN (${LESSONS})`),
        about(`DELETE FROM calendar_jobs WHERE ${JOBS}`),
        about(`DELETE FROM attention WHERE lesson_id IN (${LESSONS})`),
        // Their address can have a call and a trial again.
        about(`DELETE FROM introductions WHERE lesson_id IN (${LESSONS})`),
        about(`DELETE FROM lessons WHERE id IN (${LESSONS})`),
        about("DELETE FROM packages WHERE student_id=?1"),
        about("DELETE FROM payments WHERE order_id IN (SELECT id FROM orders WHERE student_id=?1)"),
        about("DELETE FROM orders WHERE student_id=?1"),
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
