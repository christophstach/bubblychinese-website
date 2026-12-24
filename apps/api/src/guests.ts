import {
  LESSON_MINUTES,
  type BookedVisit,
  type GuestBooking,
  type Introduction,
  type IntroductionChange,
  type Introductions,
  type IntroductionUse,
  type Me,
  type Range,
  type Visit,
  type VisitTerms,
} from "@bubblychinese/contracts";
import type { D1PreparedStatement } from "@cloudflare/workers-types";
import { isTimezone } from "./academyTime";
import { lessonEvent, lessonLink, newEventId, readLink } from "./calendar/events";
import { queueJob, runJob } from "./calendar/jobs";
import { mailboxKey, normalizeEmail } from "./db";
import { requireAdmin, studentsUsing } from "./directory";
import { Failure } from "./failure";
import { lastStart, openAcademy, requireFree } from "./freeTimes";
import type { ApiEnv } from "./index";
import { cancelLesson, moveLesson } from "./lessonChanges";
import {
  isOutstanding,
  lessonRow,
  requireOpenLink,
  shown,
  timesFor,
  visitorLesson,
  type LessonRow,
} from "./lessons";
import { dailyLimit, digest, limitSource, sourceOf } from "./limits";
import { commitChange, GUEST, replaySafe } from "./operations";

// Enough for a page that waits for Google, and for looking through every week.
const LOOKS = 100;
const SEARCHES = 60;
// Every booking makes Google write to an address that anyone can type. Cancelling doesn't give
// one of these back.
const DAILY = { address: 2, source: 10, all: 25 };

/* Booking */

// Fails like a booking would, for example while the calendar isn't connected.
export async function visitTerms(request: Request, env: ApiEnv): Promise<VisitTerms> {
  await limitSource(request, env, "guest-terms", SEARCHES);
  const { rules } = await openAcademy(env);
  return { lastStart: lastStart(env, rules), cutoffHours: rules.cutoffHours };
}

export async function visitTimes(
  request: Request,
  env: ApiEnv,
  query: Range & { kind: Introduction },
): Promise<Range[]> {
  await limitSource(request, env, "guest-times", SEARCHES);
  return timesFor(env, query, null);
}

// The contact of the same person, if there is one. Another name with the same address is a new
// one, so nobody can rename someone whose address they know.
const CONTACT = `SELECT id FROM contacts WHERE email_key=?1 AND name=?2 AND student_id IS NULL
  ORDER BY created_at,rowid LIMIT 1`;

interface Hold {
  id: string;
  eventId: string;
  endsAt: number;
  cutoffHours: number;
}
// Fails as a whole if the address or the time is used by then.
const holdVisit = (env: ApiEnv, visit: Visit, hold: Hold): D1PreparedStatement[] => {
  const { id, eventId, endsAt, cutoffHours } = hold;
  const { kind, name, goals, timezone, startsAt } = visit;
  const emailKey = normalizeEmail(visit.email);
  return [
    env.DB.prepare(
      `INSERT INTO contacts (id,name,email,email_key,created_at)
       SELECT coalesce((${CONTACT}),?3),?2,?4,?1,?5 WHERE true
       ON CONFLICT(id) DO UPDATE SET id=id`,
    ).bind(emailKey, name, crypto.randomUUID(), visit.email, env.now()),
    env.DB.prepare(
      `INSERT INTO lessons (id,kind,contact_id,starts_at,ends_at,timezone,cutoff_hours,goals,
         payment_method,event_id,created_at)
       SELECT ?3,?4,(${CONTACT}),?5,?6,?7,?8,?9,?10,?11,?12`,
    ).bind(
      emailKey,
      name,
      id,
      kind,
      startsAt,
      endsAt,
      timezone,
      cutoffHours,
      goals,
      visit.kind === "trial" ? visit.method : null,
      eventId,
      env.now(),
    ),
    // One call and one trial per address.
    env.DB.prepare("INSERT INTO introductions (email_key,kind,lesson_id) VALUES (?,?,?)").bind(
      mailboxKey(visit.email),
      kind,
      id,
    ),
    // A trigger refuses it next to another one.
    env.DB.prepare("INSERT INTO slots (lesson_id,starts_at,ends_at) VALUES (?,?,?)").bind(
      id,
      startsAt,
      endsAt,
    ),
  ];
};

// Every refusal is the same Conflict, so it doesn't show whether an address has booked before.
export async function bookVisit(
  request: Request,
  env: ApiEnv,
  visit: Visit,
  key: string,
): Promise<BookedVisit> {
  const { kind, name, email, goals, timezone, startsAt } = visit;
  if (!isTimezone(timezone)) throw new Failure("Validation");
  const operation = { actor: GUEST, action: "guest.book", target: "lessons", key, input: visit };
  // The operation keeps only the ID. The link is written again for every answer.
  const booked = await replaySafe(env.DB, operation, async () => {
    await limitSource(request, env, "guest-book");
    const byAll = await dailyLimit(env, "guest-book:all", "all", DAILY.all);
    const bySource = await dailyLimit(env, "guest-book:source", sourceOf(request), DAILY.source);
    // Without a word of its own, because it would tell that the address has booked.
    const byAddress = await dailyLimit(env, "guest-book:target", mailboxKey(email), DAILY.address);
    const [id, eventId, jobId] = [crypto.randomUUID(), newEventId(), crypto.randomUUID()];
    const result = await byAll.guard(() =>
      bySource.guard(async () => {
        const academy = await openAcademy(env);
        try {
          await requireFree(env, academy, kind, startsAt);
        } catch (error) {
          throw error instanceof Failure && error.tag === "Validation"
            ? new Failure("Conflict")
            : error;
        }
        const { zoomUrl, cutoffHours } = academy.rules;
        const endsAt = startsAt + LESSON_MINUTES[kind] * 60_000;
        const lesson = { id, kind, name, email, goals, startsAt, endsAt, timezone, visitor: true };
        const event = await lessonEvent(env, eventId, lesson, zoomUrl);
        return commitChange(env.DB, {
          ...operation,
          reason: "Booked on the website",
          now: env.now(),
          writes: [
            byAll.write,
            bySource.write,
            byAddress.write,
            ...holdVisit(env, visit, { id, eventId, endsAt, cutoffHours }),
            queueJob(env, jobId, {
              kind: "create",
              seriesId: null,
              lessonIds: [id],
              events: [event],
            }),
          ],
          result: id,
        });
      }),
    );
    await runJob(env, jobId);
    return result;
  });
  const { state, ...lesson } = await lessonRow(env, booked);
  return { link: await lessonLink(env, booked, true), startsAt: lesson.startsAt, state };
}

/* The private link */

// Without a valid code, nothing is read.
async function lessonOf(env: ApiEnv, token: string): Promise<string> {
  const id = await readLink(env, token);
  if (id === null) throw new Failure("NotFound");
  return id;
}

function guestBooking(env: ApiEnv, row: LessonRow): GuestBooking {
  if (row.kind === "lesson") throw new Failure("NotFound");
  const { startsAt, endsAt, timezone, state, changing, freeUntil, covered } = shown(env, row, "");
  const payment = isOutstanding(row) ? "open" : covered === "payment" ? "paid" : null;
  const usedUp = row.outcome === "late";
  return {
    kind: row.kind,
    startsAt,
    endsAt,
    timezone,
    state,
    changing,
    freeUntil,
    payment,
    usedUp,
  };
}

export async function readVisit(
  request: Request,
  env: ApiEnv,
  token: string,
): Promise<GuestBooking> {
  const id = await lessonOf(env, token);
  await limitSource(request, env, "guest-booking", LOOKS);
  const lesson = await visitorLesson(env, id);
  requireOpenLink(env, lesson);
  return guestBooking(env, lesson);
}

export async function visitMoveTimes(
  request: Request,
  env: ApiEnv,
  token: string,
  range: Range,
): Promise<Range[]> {
  const id = await lessonOf(env, token);
  await limitSource(request, env, "guest-times", SEARCHES);
  const lesson = await visitorLesson(env, id);
  requireOpenLink(env, lesson);
  return timesFor(env, { ...range, kind: lesson.kind }, lesson);
}

export async function moveVisit(
  request: Request,
  env: ApiEnv,
  { token, startsAt }: { token: string; startsAt: number },
  key: string,
): Promise<GuestBooking> {
  const id = await lessonOf(env, token);
  await moveLesson(env, { kind: "visitor", source: sourceOf(request) }, id, startsAt, key);
  return guestBooking(env, await visitorLesson(env, id));
}

export async function cancelVisit(
  request: Request,
  env: ApiEnv,
  { token, acceptLate }: { token: string; acceptLate: boolean },
  key: string,
): Promise<GuestBooking> {
  const id = await lessonOf(env, token);
  const by = { kind: "visitor", source: sourceOf(request), acceptLate } as const;
  await cancelLesson(env, by, id, key);
  return guestBooking(env, await visitorLesson(env, id));
}

/* Ines decides who gets another one */

// Takes the lesson as l and the time as ?1.
const AHEAD = "l.state IN ('holding','booked') AND l.outcome IS NULL AND l.ends_at>?1";

export async function readIntroductions(
  env: ApiEnv,
  actor: Me,
  email: string,
): Promise<Introductions> {
  requireAdmin(actor);
  const [{ results }, matches] = await Promise.all([
    env.DB.prepare(
      `SELECT i.kind,l.id,l.starts_at AS startsAt,coalesce(${AHEAD},0) AS ahead
     FROM introductions i LEFT JOIN lessons l ON l.id=i.lesson_id WHERE i.email_key=?2`,
    )
      .bind(env.now(), mailboxKey(email))
      .all<{ kind: Introduction; id: string | null; startsAt: number | null; ahead: number }>(),
    studentsUsing(env.DB, email),
  ]);
  const use = (kind: Introduction): IntroductionUse => {
    const row = results.find((found) => found.kind === kind);
    if (!row) return { state: "free", lesson: null };
    const { id, startsAt } = row;
    return {
      state: row.ahead === 1 ? "booked" : "used",
      lesson: id === null || startsAt === null ? null : { id, startsAt },
    };
  };
  return { call: use("call"), trial: use("trial"), matches };
}

const NAMES: Record<Introduction, string> = { call: "free call", trial: "trial lesson" };

// Works for any address, so Ines can enter people who came before the platform.
export async function setIntroduction(
  env: ApiEnv,
  actor: Me,
  input: IntroductionChange,
  key: string,
): Promise<Introductions> {
  const { email, kind, used } = input;
  const { state } = (await readIntroductions(env, actor, email))[kind];
  const emailKey = mailboxKey(email);
  const write = used
    ? env.DB.prepare(
        `INSERT INTO introductions (email_key,kind) VALUES (?,?)
         ON CONFLICT DO UPDATE SET kind=kind`,
      ).bind(emailKey, kind)
    : env.DB.prepare(
        // A booking that is ahead has to be cancelled first.
        `DELETE FROM introductions WHERE email_key=?2 AND kind=?3 AND NOT EXISTS
           (SELECT 1 FROM lessons l WHERE l.id=introductions.lesson_id AND ${AHEAD})`,
      ).bind(env.now(), emailKey, kind);
  if (used !== (state !== "free"))
    await commitChange(env.DB, {
      actor,
      action: "introduction.change",
      // The history stays for good, so it doesn't name the address.
      target: await digest(emailKey),
      key,
      input,
      reason: used ? `Marked the ${NAMES[kind]} as used` : `Allowed another ${NAMES[kind]}`,
      now: env.now(),
      writes: [write],
    });
  return readIntroductions(env, actor, email);
}
