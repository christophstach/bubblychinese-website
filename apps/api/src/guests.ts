import {
  LESSON_MINUTES,
  type BookedVisit,
  type FormCheck,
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
import { and, asc, eq, gt, inArray, isNull, notExists, sql } from "drizzle-orm";
import { Context, type Effect, Layer } from "effect";
import { isTimezone } from "./academyTime";
import { commitChange, type Write } from "./batch";
import { lessonEvent, lessonLink, newEventId, readLink } from "./calendar/events";
import { queueJob, runJob } from "./calendar/jobs";
import { mailboxKey, normalizeEmail, openDb, type Db } from "./db";
import { requireAdmin, studentsUsing } from "./directory";
import { Failure } from "./failure";
import { checkForm } from "./formCheck";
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
import { GUEST, replaySafe } from "./operations";
import { named } from "./runtime";
import { contacts } from "./schema/academy";
import { introductions, lessons, slots } from "./schema/lessons";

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
const findContact = (db: Db, emailKey: string, name: string) =>
  db
    .select({ id: contacts.id })
    .from(contacts)
    .where(and(eq(contacts.emailKey, emailKey), eq(contacts.name, name)))
    .orderBy(asc(contacts.createdAt), sql`"contacts"."rowid"`)
    .limit(1);

interface Hold {
  id: string;
  eventId: string;
  endsAt: number;
  cutoffHours: number;
}
// Fails as a whole if the address or the time is used by then.
// Synchronous so the builders join a batch instead of executing on await.
const holdVisit = (env: ApiEnv, db: Db, visit: Visit, hold: Hold): Write[] => {
  const { id, eventId, endsAt, cutoffHours } = hold;
  const { kind, name, goals, timezone, startsAt } = visit;
  const emailKey = normalizeEmail(visit.email);
  const now = env.now();
  const newContactId = crypto.randomUUID();
  return [
    db
      .insert(contacts)
      .values({
        id: sql`coalesce((${findContact(db, emailKey, name)}), ${newContactId})`.mapWith(
          contacts.id,
        ),
        name,
        email: visit.email,
        emailKey,
        createdAt: now,
      })
      .onConflictDoUpdate({ target: contacts.id, set: { id: contacts.id } }),
    db.insert(lessons).values({
      id,
      kind,
      contactId: sql`(${findContact(db, emailKey, name)})`.mapWith(contacts.id),
      startsAt,
      endsAt,
      timezone,
      cutoffHours,
      goals,
      paymentMethod: visit.kind === "trial" ? visit.method : null,
      eventId,
      createdAt: now,
    }),
    // One call and one trial per address.
    db.insert(introductions).values({
      emailKey: mailboxKey(visit.email),
      kind,
      lessonId: id,
    }),
    // A trigger refuses it next to another one.
    db.insert(slots).values({
      lessonId: id,
      startsAt,
      endsAt,
    }),
  ];
};

// Every refusal is the same Conflict, so it doesn't show whether an address has booked before.
export async function bookVisit(
  request: Request,
  env: ApiEnv,
  visit: Visit,
  form: FormCheck,
  key: string,
): Promise<BookedVisit> {
  const { kind, name, email, goals, timezone, startsAt } = visit;
  if (!isTimezone(timezone)) throw new Failure("Validation");
  const operation = { actor: GUEST, action: "guest.book", target: "lessons", key, input: visit };
  // The operation keeps only the ID. The link is written again for every answer.
  const booked = await replaySafe(env.DB, operation, async () => {
    await limitSource(request, env, "guest-book");
    checkForm(form);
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
        const db = openDb(env.DB);
        return commitChange(db, {
          ...operation,
          reason: "Booked on the website",
          now: env.now(),
          writes: [
            byAll.write,
            bySource.write,
            byAddress.write,
            ...holdVisit(env, db, visit, { id, eventId, endsAt, cutoffHours }),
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

const ahead = (now: number) =>
  and(
    inArray(lessons.state, ["holding", "booked"]),
    isNull(lessons.outcome),
    gt(lessons.endsAt, now),
  );

export async function readIntroductions(
  env: ApiEnv,
  actor: Me,
  email: string,
): Promise<Introductions> {
  requireAdmin(actor);
  const [results, matches] = await Promise.all([
    openDb(env.DB)
      .select({
        kind: introductions.kind,
        id: lessons.id,
        startsAt: lessons.startsAt,
        ahead: sql`coalesce(${ahead(env.now())}, 0)`.mapWith(Number),
      })
      .from(introductions)
      .leftJoin(lessons, eq(lessons.id, introductions.lessonId))
      .where(eq(introductions.emailKey, mailboxKey(email)))
      .all(),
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
  const db = openDb(env.DB);
  const now = env.now();
  const write = used
    ? db
        .insert(introductions)
        .values({ emailKey, kind })
        .onConflictDoUpdate({
          target: [introductions.emailKey, introductions.kind],
          set: { kind: introductions.kind },
        })
    : db
        .delete(introductions)
        // A booking that is ahead has to be cancelled first.
        .where(
          and(
            eq(introductions.emailKey, emailKey),
            eq(introductions.kind, kind),
            notExists(
              db
                .select({ id: lessons.id })
                .from(lessons)
                .where(and(eq(lessons.id, introductions.lessonId), ahead(now))),
            ),
          ),
        );
  if (used !== (state !== "free"))
    await commitChange(db, {
      actor,
      action: "introduction.change",
      // The history stays for good, so it doesn't name the address.
      target: await digest(emailKey),
      key,
      input,
      reason: used ? `Marked the ${NAMES[kind]} as used` : `Allowed another ${NAMES[kind]}`,
      now,
      writes: [write],
    });
  return readIntroductions(env, actor, email);
}

interface GuestLessonsOperations {
  readonly terms: (request: Request) => Effect.Effect<VisitTerms, Failure>;
  readonly times: (
    request: Request,
    query: Range & { kind: Introduction },
  ) => Effect.Effect<Range[], Failure>;
  readonly book: (
    request: Request,
    visit: Visit,
    form: FormCheck,
    key: string,
  ) => Effect.Effect<BookedVisit, Failure>;
  readonly read: (request: Request, token: string) => Effect.Effect<GuestBooking, Failure>;
  readonly moveTimes: (
    request: Request,
    token: string,
    range: Range,
  ) => Effect.Effect<Range[], Failure>;
  readonly move: (
    request: Request,
    input: { token: string; startsAt: number },
    key: string,
  ) => Effect.Effect<GuestBooking, Failure>;
  readonly cancel: (
    request: Request,
    input: { token: string; acceptLate: boolean },
    key: string,
  ) => Effect.Effect<GuestBooking, Failure>;
}
export class GuestLessons extends Context.Service<GuestLessons, GuestLessonsOperations>()(
  "academy/GuestLessons",
) {
  static layer(env: ApiEnv): Layer.Layer<GuestLessons> {
    return Layer.succeed(GuestLessons, {
      terms: (request) => named("GuestLessons.terms", () => visitTerms(request, env)),
      times: (request, query) => named("GuestLessons.times", () => visitTimes(request, env, query)),
      book: (request, visit, form, key) =>
        named("GuestLessons.book", () => bookVisit(request, env, visit, form, key)),
      read: (request, token) => named("GuestLessons.read", () => readVisit(request, env, token)),
      moveTimes: (request, token, range) =>
        named("GuestLessons.moveTimes", () => visitMoveTimes(request, env, token, range)),
      move: (request, input, key) =>
        named("GuestLessons.move", () => moveVisit(request, env, input, key)),
      cancel: (request, input, key) =>
        named("GuestLessons.cancel", () => cancelVisit(request, env, input, key)),
    });
  }
}

interface IntroductionsOperations {
  readonly read: (actor: Me, email: string) => Effect.Effect<Introductions, Failure>;
  readonly set: (
    actor: Me,
    input: IntroductionChange,
    key: string,
  ) => Effect.Effect<Introductions, Failure>;
}
export class IntroductionsService extends Context.Service<
  IntroductionsService,
  IntroductionsOperations
>()("academy/Introductions") {
  static layer(env: ApiEnv): Layer.Layer<IntroductionsService> {
    return Layer.succeed(IntroductionsService, {
      read: (actor, email) =>
        named("Introductions.read", () => readIntroductions(env, actor, email)),
      set: (actor, input, key) =>
        named("Introductions.set", () => setIntroduction(env, actor, input, key)),
    });
  }
}
