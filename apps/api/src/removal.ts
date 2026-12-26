import type { Me } from "@bubblychinese/contracts";
import { and, eq, exists, gt, inArray, isNull, like, notExists, notInArray, or } from "drizzle-orm";
import { Context, type Effect, Layer } from "effect";
import { commitChange } from "./batch";
import { openCalendar } from "./calendar/connection";
import { JOB_REQUESTS } from "./calendar/jobs";
import { openDb, type Db } from "./db";
import { requireAdmin } from "./directory";
import { Failure } from "./failure";
import type { ApiEnv } from "./index";
import { replaySafe } from "./operations";
import { named } from "./runtime";
import { attempts, invitations, outbox, roles, students } from "./schema/academy";
import { session, user, verification } from "./schema/auth";
import {
  attention,
  calendarJobs,
  introductions,
  lessons,
  settlements,
  slots,
} from "./schema/lessons";
import { creditEntries, orders, packages, payments } from "./schema/orders";

function studentScope(db: Db, id: string, now: number) {
  const studentLessons = db
    .select({ id: lessons.id })
    .from(lessons)
    .where(eq(lessons.studentId, id));
  const studentSeries = db
    .select({ seriesId: lessons.seriesId })
    .from(lessons)
    .where(eq(lessons.studentId, id));
  const studentPackages = db
    .select({ id: packages.id })
    .from(packages)
    .where(eq(packages.studentId, id));
  // Those that brought them lessons, and those they placed themselves.
  const ordersOfStudent = or(eq(orders.studentId, id), eq(orders.orderedBy, id));
  const studentOrders = db.select({ id: orders.id }).from(orders).where(ordersOfStudent);
  const studentInvitations = db
    .select({ id: invitations.id })
    .from(invitations)
    .where(eq(invitations.studentId, id));
  const studentAttempts = db
    .select({ id: attempts.id })
    .from(attempts)
    .where(inArray(attempts.invitationId, studentInvitations));
  // An open job may still write to the calendar.
  const jobsOfStudent = or(
    inArray(calendarJobs.lessonId, studentLessons),
    inArray(calendarJobs.seriesId, studentSeries),
  );
  const noOpenJob = notExists(
    db
      .select({ id: calendarJobs.id })
      .from(calendarJobs)
      .where(and(inArray(calendarJobs.state, ["queued", "unclear"]), jobsOfStudent)),
  );
  // A lesson whose last change failed may still have its event.
  const ahead = and(
    gt(lessons.endsAt, now),
    eq(lessons.studentId, id),
    or(
      inArray(lessons.state, ["holding", "booked"]),
      exists(
        db
          .select({ id: calendarJobs.id })
          .from(calendarJobs)
          .where(and(eq(calendarJobs.lessonId, lessons.id), eq(calendarJobs.state, "failed"))),
      ),
    ),
  );
  return {
    studentLessons,
    studentPackages,
    ordersOfStudent,
    studentOrders,
    studentInvitations,
    studentAttempts,
    jobsOfStudent,
    noOpenJob,
    ahead,
  };
}

// Takes the lessons ahead out of Ines's calendar. Google tells the guests. Returns the events, which
// are gone afterwards. Safe to repeat, because an event that is gone already counts as done.
async function clearCalendar(db: Db, env: ApiEnv, id: string): Promise<string[]> {
  const { noOpenJob, ahead } = studentScope(db, id, env.now());
  const [settled, eventsAhead] = await Promise.all([
    db
      .select({ id: students.id })
      .from(students)
      .where(and(eq(students.id, id), noOpenJob))
      .get(),
    db.selectDistinct({ eventId: lessons.eventId }).from(lessons).where(ahead).all(),
  ]);
  const events = eventsAhead.map(({ eventId }) => eventId);
  if (!settled || events.length > JOB_REQUESTS) throw new Failure("Conflict");
  if (events.length === 0) return events;
  const calendar = await openCalendar(env);
  if (!calendar) throw new Failure("TemporaryFailure");
  await calendar.authorize();
  for (const event of events) {
    // oxlint-disable-next-line no-await-in-loop -- Google slows down whoever sends many at once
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
  await replaySafe(env.DB, request, async () => {
    const db = openDb(env.DB);
    const student = await db
      .select({ userId: students.userId })
      .from(students)
      .where(eq(students.id, id))
      .get();
    if (!student) throw new Failure("NotFound");
    const { userId } = student;
    const cleared = await clearCalendar(db, env, id);
    const now = env.now();
    const scope = studentScope(db, id, now);
    const uncleared = notExists(
      db
        .select({ id: lessons.id })
        .from(lessons)
        .where(
          and(scope.ahead, cleared.length === 0 ? undefined : notInArray(lessons.eventId, cleared)),
        ),
    );
    // Ines may be a student too. Then her sign-in stays.
    const accountCleanup =
      userId === null
        ? []
        : (() => {
            const noRoles = notExists(
              db.select({ role: roles.role }).from(roles).where(eq(roles.userId, userId)),
            );
            return [
              db.delete(roles).where(and(eq(roles.userId, userId), eq(roles.role, "member"))),
              db
                .delete(session)
                .where(and(eq(session.userId, userId), eq(session.audience, "members"))),
              db
                .delete(verification)
                .where(
                  and(
                    eq(verification.value, userId),
                    like(verification.identifier, "reset:members:%"),
                  ),
                ),
              db.delete(outbox).where(and(eq(outbox.userId, userId), noRoles)),
              // Takes the password, the link to Google and the sessions with it.
              db.delete(user).where(and(eq(user.id, userId), noRoles)),
            ];
          })();
    return commitChange(db, {
      ...request,
      reason: "Student deleted by the administrator",
      now,
      // Matches nothing, and so undoes everything, if somebody just activated, or if a lesson was
      // booked or moved since the calendar was cleared. Being suspended lets the entries go.
      writes: [
        db
          .update(students)
          .set({ status: "suspended" })
          .where(
            and(
              eq(students.id, id),
              userId === null ? isNull(students.userId) : eq(students.userId, userId),
              scope.noOpenJob,
              uncleared,
            ),
          ),
      ],
      cleanup: [
        db
          .delete(creditEntries)
          .where(
            or(
              inArray(creditEntries.packageId, scope.studentPackages),
              inArray(creditEntries.lessonId, scope.studentLessons),
            ),
          ),
        db.delete(settlements).where(inArray(settlements.lessonId, scope.studentLessons)),
        db.delete(slots).where(inArray(slots.lessonId, scope.studentLessons)),
        db.delete(calendarJobs).where(scope.jobsOfStudent),
        db.delete(attention).where(inArray(attention.lessonId, scope.studentLessons)),
        // Their address can have a call and a trial again.
        db.delete(introductions).where(inArray(introductions.lessonId, scope.studentLessons)),
        db.delete(lessons).where(eq(lessons.studentId, id)),
        db.delete(packages).where(eq(packages.studentId, id)),
        db.delete(payments).where(inArray(payments.orderId, scope.studentOrders)),
        db.delete(orders).where(scope.ordersOfStudent),
        // Accounts from a trip to Google that never gained access.
        db
          .delete(user)
          .where(
            and(
              inArray(user.pendingAttemptId, scope.studentAttempts),
              notExists(
                db.select({ role: roles.role }).from(roles).where(eq(roles.userId, user.id)),
              ),
              notExists(
                db.select({ id: students.id }).from(students).where(eq(students.userId, user.id)),
              ),
            ),
          ),
        db
          .update(user)
          .set({ pendingAttemptId: null })
          .where(inArray(user.pendingAttemptId, scope.studentAttempts)),
        db.delete(attempts).where(inArray(attempts.invitationId, scope.studentInvitations)),
        db.delete(outbox).where(inArray(outbox.invitationId, scope.studentInvitations)),
        db.delete(invitations).where(eq(invitations.studentId, id)),
        db.delete(students).where(eq(students.id, id)),
        ...accountCleanup,
      ],
    });
  });
}

interface RemovalOperations {
  readonly remove: (actor: Me, id: string, key: string) => Effect.Effect<void, Failure>;
}
export class Removal extends Context.Service<Removal, RemovalOperations>()("academy/Removal") {
  static layer(env: ApiEnv): Layer.Layer<Removal> {
    return Layer.succeed(Removal, {
      remove: (actor, id, key) => named("Removal.remove", () => deleteStudent(env, actor, id, key)),
    });
  }
}
