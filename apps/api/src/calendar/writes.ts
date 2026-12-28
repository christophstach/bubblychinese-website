import { and, asc, eq, gt, gte, inArray, notExists, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import { raise } from "../attention";
import type { Write } from "../batch";
import { openDb } from "../db";
import type { ApiEnv } from "../index";
import { releaseLessons } from "../packages";
import { calendarJobs, introductions, lessons, slots } from "../schema/lessons";
import { ZoomError } from "../zoom/client";
import { bookingOf } from "../zoom/rooms";
import { compactTime, eventTimes, instanceId } from "./events";
import { CalendarError, type Calendar } from "./google";
import type { GoogleEvent, Job, PackageMove, Progress } from "./payload";

export type { Progress } from "./payload";
export type Writer = Pick<Calendar, "authorize" | "get" | "create" | "change" | "cancel">;
export interface Work {
  env: ApiEnv;
  jobId: string;
  calendar: Writer;
  // Past the deadline nothing new is started. What was sent before is still settled.
  expired: boolean;
  progress: Progress;
  // The Zoom link for the booking of this job. Creates its room first if it needs one.
  link: (bookingId: string) => Promise<string>;
  // Comes before the first write of a run, so that a run that dies leaves a trace.
  announce: () => Promise<void>;
  // Stores progress at once. Otherwise it is stored when the run ends.
  remember: (change: Partial<Progress>) => Promise<void>;
}
// A write that wasn't answered may still arrive, so it is too early to call it missing.
export class TooSoon extends Error {}
function ensureLanded({ env, progress }: Work): void {
  if (env.now() < progress.landedBy) throw new TooSoon("A write may still arrive");
}

// The changes to commit, or null if Google definitely has nothing of it.
// Anything still open is thrown.
type Outcome = Write[] | null;
type JobOf<Kind extends Job["kind"]> = Extract<Job, { kind: Kind }>;

const isLive = (event: GoogleEvent | null): event is GoogleEvent =>
  event !== null && event.status !== "cancelled";
const startOf = ({ start }: GoogleEvent) => Date.parse(start?.dateTime ?? "");

async function refused(write: Promise<unknown>): Promise<boolean> {
  try {
    await write;
    return false;
  } catch (error) {
    if (error instanceof CalendarError && error.kind === "refused") return true;
    throw error;
  }
}

// Google refuses to delete a date that the rule of its event has lost, for example to UNTIL. Such a
// date is gone, which only reading it can tell.
async function cancelEvent(calendar: Writer, eventId: string): Promise<void> {
  try {
    await calendar.cancel(eventId);
  } catch (error) {
    const isBad = error instanceof CalendarError && error.code === "http_400";
    if (!isBad || isLive(await calendar.get(eventId))) throw error;
  }
}

// False if the event isn't there and nothing more is tried.
async function createOne(
  work: Work,
  bookingId: string,
  event: GoogleEvent,
  sentBefore: boolean,
): Promise<boolean> {
  const { calendar } = work;
  if (sentBefore) {
    const found = await calendar.get(event.id);
    // The ID of a deleted event can't be used again.
    if (found) return isLive(found);
    if (work.expired) return false;
  }
  // Before anything is announced, so that a booking without a link simply ends at its deadline.
  const location = await work.link(bookingId);
  if (location === "") throw new ZoomError("refused", "no_link");
  await work.announce();
  let created = false;
  const write = async () => {
    created = await calendar.create({ ...event, location });
  };
  if (await refused(write())) return false;
  return created || isLive(await calendar.get(event.id));
}

async function removeAll(work: Work, eventIds: readonly string[]): Promise<void> {
  // An event that arrives later would stay behind.
  ensureLanded(work);
  // Stored first: a later run must not take a removed event for a live one.
  if (eventIds.length > 0) await work.remember({ live: [], undo: [...eventIds] });
  await finishRemoving(work);
}

async function finishRemoving({ calendar, progress }: Work): Promise<void> {
  for (const id of progress.undo ?? []) {
    // oxlint-disable-next-line no-await-in-loop -- one at a time, to stay within what Google allows
    await cancelEvent(calendar, id);
    progress.undo = progress.undo?.filter((other) => other !== id) ?? null;
  }
}

// Creates all of them or, once one can't be, leaves none.
async function createAll(
  work: Work,
  bookingId: string,
  events: readonly GoogleEvent[],
): Promise<boolean> {
  const { progress } = work;
  const sentBefore = progress.step !== "new";
  for (const event of events.filter(({ id }) => !progress.live.includes(id))) {
    // Stops at the first problem, so later events are never written in vain.
    // oxlint-disable-next-line no-await-in-loop -- it stops at the first problem
    if (!(await createOne(work, bookingId, event, sentBefore))) {
      const others = events.map(({ id }) => id).filter((id) => id !== event.id);
      // oxlint-disable-next-line no-await-in-loop -- the loop ends here
      await removeAll(work, sentBefore ? others : progress.live);
      return false;
    }
    progress.live.push(event.id);
  }
  return true;
}

async function create(work: Work, job: JobOf<"create">): Promise<Outcome> {
  if (work.progress.undo) {
    await finishRemoving(work);
    return null;
  }
  const { seriesId, lessonIds } = job;
  const bookingId = bookingOf({ id: lessonIds[0] ?? "", seriesId });
  return (await createAll(work, bookingId, job.events)) ? created(work.env, job) : null;
}
const created = (env: ApiEnv, { lessonIds }: JobOf<"create">): Write[] => [
  openDb(env.DB)
    .update(lessons)
    .set({ state: "booked" })
    .where(
      and(
        eq(lessons.state, "holding"),
        sql`${lessons.id} IN (SELECT value FROM json_each(${JSON.stringify(lessonIds)}))`,
      ),
    ),
];

export interface Placed {
  eventId: string;
  occurrenceAt: number | null;
}
export const eventOf = ({ eventId, occurrenceAt }: Placed) =>
  occurrenceAt === null ? eventId : instanceId(eventId, occurrenceAt);

export async function placeOf(
  env: ApiEnv,
  lessonId: string,
): Promise<Placed & { timezone: string }> {
  const lesson = await openDb(env.DB)
    .select({
      eventId: lessons.eventId,
      occurrenceAt: lessons.occurrenceAt,
      timezone: lessons.timezone,
    })
    .from(lessons)
    .where(eq(lessons.id, lessonId))
    .get();
  if (!lesson) throw new Error("The lesson of a calendar job is missing");
  return lesson;
}

async function move(work: Work, job: JobOf<"move">): Promise<Outcome> {
  const { lessonId, to } = job;
  const { env, calendar } = work;
  const lesson = await placeOf(env, lessonId);
  const eventId = eventOf(lesson);
  // Also keeps the guest from hearing about the same move twice.
  const found = await calendar.get(eventId);
  if (!isLive(found)) return null;
  if (startOf(found) !== to.from) {
    const change = async () => {
      await work.announce();
      return refused(calendar.change(eventId, eventTimes(to, lesson.timezone)));
    };
    if (work.expired || (await change())) {
      ensureLanded(work);
      return null;
    }
  }
  return moved(env, job);
}
function moved(env: ApiEnv, { lessonId, from, to, packages }: JobOf<"move">): Write[] {
  const db = openDb(env.DB);
  return [
    db.delete(slots).where(and(eq(slots.lessonId, lessonId), eq(slots.startsAt, from.from))),
    db
      .update(lessons)
      .set({
        startsAt: to.from,
        endsAt: to.to,
        ...(packages ? { packageId: packages.to } : {}),
      })
      .where(eq(lessons.id, lessonId)),
    ...(typeof packages?.from === "string"
      ? [releaseLessons(env, [lessonId], "Moved out of this package", "system", packages.from)]
      : []),
  ];
}

async function cancel({ env, calendar }: Work, job: JobOf<"cancel">): Promise<Outcome> {
  await cancelEvent(calendar, eventOf(await placeOf(env, job.lessonId)));
  return cancelled(env, job);
}
const cancelled = (env: ApiEnv, { lessonId }: JobOf<"cancel">): Write[] => {
  const db = openDb(env.DB);
  return [
    db.update(lessons).set({ state: "cancelled" }).where(eq(lessons.id, lessonId)),
    db.delete(slots).where(eq(slots.lessonId, lessonId)),
  ];
};

interface Change extends Placed {
  id: string;
  // The old time.
  leavesAt: number;
  // The new time. Null if the change left this lesson out.
  startsAt: number | null;
  endsAt: number | null;
}

// The lessons a change to the rest of a series is about, with their old events and new times.
// queueJob chose them. Whatever joins the series later is none of its business.
function changesOf(env: ApiEnv, jobId: string, lessonIds: readonly string[]): Promise<Change[]> {
  return openDb(env.DB)
    .select({
      id: lessons.id,
      leavesAt: lessons.startsAt,
      eventId: lessons.eventId,
      occurrenceAt: lessons.occurrenceAt,
      startsAt: slots.startsAt,
      endsAt: slots.endsAt,
    })
    .from(lessons)
    .leftJoin(slots, and(eq(slots.lessonId, lessons.id), eq(slots.changeId, jobId)))
    .where(sql`${lessons.id} IN (SELECT value FROM json_each(${JSON.stringify(lessonIds)}))`)
    .orderBy(asc(lessons.startsAt))
    .all();
}

// The event a new lesson belongs to: one of its own, or else a date of the repeating one.
export function newPlace(events: readonly GoogleEvent[], startsAt: number): Placed | null {
  const own = events.find((event) => !event.recurrence && startOf(event) === startsAt);
  if (own) return { eventId: own.id, occurrenceAt: null };
  const repeating = events.find(({ recurrence }) => recurrence);
  return repeating ? { eventId: repeating.id, occurrenceAt: startsAt } : null;
}

// Ends a repeating event before this moment. Google then also drops its later dates, even those
// that were moved individually.
async function endBefore(calendar: Writer, eventId: string, from: number): Promise<void> {
  const event = await calendar.get(eventId);
  if (!isLive(event)) return;
  if (startOf(event) >= from) {
    await cancelEvent(calendar, eventId);
    return;
  }
  const until = "UNTIL=" + compactTime(from - 1000);
  const recurrence = (event.recurrence ?? []).map((line) =>
    line.startsWith("RRULE:")
      ? [...line.split(";").filter((part) => !/^(?:COUNT|UNTIL)=/u.test(part)), until].join(";")
      : line,
  );
  if (recurrence.join("\n") !== event.recurrence?.join("\n"))
    await calendar.change(eventId, { recurrence });
}

// Lessons that are over although their date in the rule lies behind the change, because they were
// moved ahead. Returns the last such date for each event that has one.
async function pastDates(
  env: ApiEnv,
  changes: readonly Change[],
  from: number,
): Promise<Map<string, number>> {
  const db = openDb(env.DB);
  const cancelJobs = alias(calendarJobs, "c");
  const changesJson = JSON.stringify(changes);
  // Those that were dropped with the change have a cancellation of their own.
  const results = await db
    .select({
      eventId: lessons.eventId,
      last: sql`max(${lessons.occurrenceAt})`.mapWith(Number),
    })
    .from(lessons)
    .where(
      and(
        eq(lessons.state, "booked"),
        gte(lessons.occurrenceAt, from),
        sql`${lessons.eventId} IN (SELECT value->>'eventId' FROM json_each(${changesJson}))`,
        sql`${lessons.id} NOT IN (SELECT value->>'id' FROM json_each(${changesJson}))`,
        notExists(
          db
            .select({ id: cancelJobs.id })
            .from(cancelJobs)
            .where(
              and(
                eq(cancelJobs.lessonId, lessons.id),
                eq(cancelJobs.kind, "cancel"),
                inArray(cancelJobs.state, ["queued", "unclear"]),
              ),
            ),
        ),
      ),
    )
    .groupBy(lessons.eventId)
    .all();
  return new Map(results.map(({ eventId, last }) => [eventId, last]));
}

async function endOld(work: Work, changes: readonly Change[], from: number): Promise<void> {
  const { env, calendar, progress } = work;
  const past = await pastDates(env, changes, from);
  // An event goes on until the last date that has to stay. The changed ones up to then go singly.
  const endOf = (eventId: string) => {
    const last = past.get(eventId);
    return last === undefined ? from : last + 1000;
  };
  const ending = ({ eventId, occurrenceAt }: Change) =>
    occurrenceAt !== null && occurrenceAt >= endOf(eventId);
  const repeating = changes.filter((change) => ending(change)).map(({ eventId }) => eventId);
  // Also events of their own, and dates from before the change that were moved behind it.
  const single = changes.filter((change) => !ending(change)).map((change) => eventOf(change));
  for (const eventId of new Set([...repeating, ...single])) {
    if (progress.ended.includes(eventId)) continue;
    // oxlint-disable-next-line no-await-in-loop -- one at a time, to stay within what Google allows
    await (repeating.includes(eventId)
      ? endBefore(calendar, eventId, endOf(eventId))
      : cancelEvent(calendar, eventId));
    progress.ended.push(eventId);
  }
}

type Rearranged = Change & Placed;
const rearrange = (changes: readonly Change[], events: readonly GoogleEvent[]): Rearranged[] =>
  changes.flatMap((change) => {
    const place = change.startsAt === null ? null : newPlace(events, change.startsAt);
    return place ? [{ ...change, ...place }] : [];
  });

async function rest(work: Work, job: JobOf<"rest">): Promise<Outcome> {
  const { env, jobId, progress } = work;
  if (progress.undo) {
    await finishRemoving(work);
    return null;
  }
  const changes = await changesOf(env, jobId, job.lessonIds ?? []);
  const placed = rearrange(changes, job.events);
  if (progress.step !== "ending") {
    // Ending the old event would leave a lesson without one, or take it from a lesson that has begun
    // since the change was committed.
    const isPossible = () =>
      placed.length === changes.length && changes.every(({ leavesAt }) => leavesAt > env.now());
    if (isPossible() && !(await createAll(work, job.seriesId, job.events))) return null;
    if (!isPossible()) {
      if (progress.step === "sent")
        await removeAll(
          work,
          job.events.map(({ id }) => id),
        );
      return null;
    }
    // From here on the change can only go forward.
    await work.remember({ step: "ending" });
  }
  await endOld(work, changes, job.from);
  return rearranged(env, jobId, job, placed);
}

// Gives lessons that changed from one package to another back to the one they don't need.
function releaseFrom(
  env: ApiEnv,
  moves: readonly PackageMove[],
  side: "from" | "to",
  reason: string,
): Write[] {
  const byPackage = new Map<string, string[]>();
  for (const { lessonId, [side]: packageId } of moves)
    if (packageId !== null)
      byPackage.set(packageId, [...(byPackage.get(packageId) ?? []), lessonId]);
  return Array.from(byPackage, ([packageId, ids]) =>
    releaseLessons(env, ids, reason, "system", packageId),
  );
}

function rearranged(
  env: ApiEnv,
  jobId: string,
  { events, packages = [] }: JobOf<"rest">,
  placed: readonly Rearranged[],
): Write[] {
  const db = openDb(env.DB);
  const placedJson = JSON.stringify(placed);
  const packagesJson = JSON.stringify(packages);
  // All new events share one timezone.
  const timeZone = events[0]?.start?.timeZone ?? null;
  return [
    db
      .update(lessons)
      .set({
        startsAt:
          sql`(SELECT value->>'startsAt' FROM json_each(${placedJson}) WHERE value->>'id'=${lessons.id})`.mapWith(
            lessons.startsAt,
          ),
        endsAt:
          sql`(SELECT value->>'endsAt' FROM json_each(${placedJson}) WHERE value->>'id'=${lessons.id})`.mapWith(
            lessons.endsAt,
          ),
        eventId:
          sql`(SELECT value->>'eventId' FROM json_each(${placedJson}) WHERE value->>'id'=${lessons.id})`.mapWith(
            lessons.eventId,
          ),
        occurrenceAt:
          sql`(SELECT value->>'occurrenceAt' FROM json_each(${placedJson}) WHERE value->>'id'=${lessons.id})`.mapWith(
            lessons.occurrenceAt,
          ),
        ...(timeZone === null ? {} : { timezone: timeZone }),
      })
      .where(sql`${lessons.id} IN (SELECT value->>'id' FROM json_each(${placedJson}))`),
    ...(packages.length === 0
      ? []
      : [
          db
            .update(lessons)
            .set({
              packageId:
                sql`(SELECT value->>'to' FROM json_each(${packagesJson}) WHERE value->>'lessonId'=${lessons.id})`.mapWith(
                  lessons.packageId,
                ),
            })
            .where(
              sql`${lessons.id} IN (SELECT value->>'lessonId' FROM json_each(${packagesJson}))`,
            ),
          ...releaseFrom(env, packages, "from", "Moved out of this package"),
        ]),
    db
      .delete(slots)
      .where(
        and(
          sql`${slots.changeId} IS NOT ${jobId}`,
          sql`${slots.lessonId} IN (SELECT value->>'id' FROM json_each(${placedJson}))`,
        ),
      ),
  ];
}

async function zoom(work: Work, { eventId }: JobOf<"zoom">): Promise<Outcome> {
  const { env, calendar } = work;
  const results = await openDb(env.DB)
    .select({ id: lessons.id, seriesId: lessons.seriesId, state: lessons.state })
    .from(lessons)
    .where(
      and(
        eq(lessons.eventId, eventId),
        inArray(lessons.state, ["holding", "booked"]),
        gt(lessons.endsAt, env.now()),
      ),
    )
    .all();
  const [first] = results;
  if (!first) return [];
  if (results.some(({ state }) => state === "holding"))
    throw new CalendarError("unclear", "event_not_confirmed");
  const location = await work.link(bookingOf(first));
  // Every change makes Google write to the student, so nothing is sent without need.
  const update = async () => {
    const found = await calendar.get(eventId);
    if (found?.location !== location) await calendar.change(eventId, { location });
  };
  return (await refused(update())) ? null : [];
}

export function perform(work: Work, job: Job): Promise<Outcome> {
  switch (job.kind) {
    case "create":
      return create(work, job);
    case "move":
      return move(work, job);
    case "cancel":
      return cancel(work, job);
    case "rest":
      return rest(work, job);
    case "zoom":
      return zoom(work, job);
  }
}

const NO_LINK_BOOKING = "Zoom didn't give this booking a link. Its time is free again.";

// What to undo once Google definitely has nothing of a job. A cancellation never gets here.
export function failureOf(
  env: ApiEnv,
  jobId: string,
  job: Job,
  lessonId: string | null,
  progress: Progress | undefined,
): Write[] {
  const db = openDb(env.DB);
  const lacksLink = progress?.lacksLink === true;
  switch (job.kind) {
    case "create": {
      const ids = JSON.stringify(job.lessonIds);
      const among = sql`(SELECT value FROM json_each(${ids}))`;
      return [
        db
          .update(lessons)
          .set({ state: "failed" })
          .where(and(eq(lessons.state, "holding"), sql`${lessons.id} IN ${among}`)),
        db.delete(slots).where(sql`${slots.lessonId} IN ${among}`),
        db.delete(introductions).where(sql`${introductions.lessonId} IN ${among}`),
        releaseLessons(
          env,
          job.lessonIds,
          lacksLink
            ? "Zoom had no room for the booking"
            : "Google Calendar didn't take the booking",
          "system",
        ),
        raise(
          env,
          "failed-booking",
          lessonId,
          lacksLink
            ? NO_LINK_BOOKING
            : "Google Calendar didn't take this booking. Its time is free again.",
        ),
      ];
    }
    case "move":
      return [
        db
          .delete(slots)
          .where(and(eq(slots.lessonId, job.lessonId), eq(slots.startsAt, job.to.from))),
        ...(typeof job.packages?.to === "string"
          ? [
              releaseLessons(
                env,
                [job.lessonId],
                "Google Calendar didn't take the new time",
                "system",
                job.packages.to,
              ),
            ]
          : []),
        raise(
          env,
          "failed-move",
          lessonId,
          "Google Calendar didn't take the new time. The lesson stays at its old one.",
        ),
      ];
    case "rest":
      return [
        // A lesson that keeps its time has only this one slot.
        db
          .delete(slots)
          .where(
            and(
              eq(slots.changeId, jobId),
              inArray(
                slots.lessonId,
                db
                  .select({ id: lessons.id })
                  .from(lessons)
                  .where(eq(lessons.seriesId, job.seriesId)),
              ),
              sql`${slots.startsAt} <> (SELECT ${lessons.startsAt} FROM ${lessons} WHERE ${lessons.id} = ${slots.lessonId})`,
            ),
          ),
        ...releaseFrom(
          env,
          job.packages ?? [],
          "to",
          lacksLink
            ? "Zoom had no room for the new times"
            : "Google Calendar didn't take the new times",
        ),
        raise(
          env,
          "failed-move",
          lessonId,
          lacksLink
            ? "Zoom didn't give the new times a link. The remaining lessons stay as they were."
            : "Google Calendar didn't take the new times. The remaining lessons stay as they were.",
        ),
      ];
    case "zoom":
      return [
        raise(
          env,
          "unclear-event",
          lessonId,
          "Google Calendar didn't take the new Zoom link for this event.",
        ),
      ];
    case "cancel":
      throw new Error("A cancellation is never undone");
  }
}

// How Ines can answer when nobody else knows what became of a job. Null means that the answer isn't
// possible: a booking whose events are being removed can't be booked any more, a change whose old
// events may have ended can't go back, and a cancellation always stays one. A change to the rest of
// a series is only done if every lesson has a new time.
export type Answer = "done" | "undone";
export async function answersTo(
  env: ApiEnv,
  jobId: string,
  job: Job & { progress?: Progress },
): Promise<Answer[]> {
  const { progress } = job;
  if (job.kind === "cancel" || progress?.step === "ending") return ["done"];
  if ((progress?.undo ?? null) !== null) return ["undone"];
  if (job.kind !== "rest") return ["done", "undone"];
  const changes = await changesOf(env, jobId, job.lessonIds ?? []);
  return rearrange(changes, job.events).length < changes.length ? ["undone"] : ["done", "undone"];
}

export async function answered(
  env: ApiEnv,
  jobId: string,
  job: Job & { progress?: Progress },
  lessonId: string | null,
  answer: Answer,
): Promise<Write[] | null> {
  if (!(await answersTo(env, jobId, job)).includes(answer)) return null;
  if (answer === "undone") return failureOf(env, jobId, job, lessonId, job.progress);
  switch (job.kind) {
    case "create":
      return created(env, job);
    case "move":
      return moved(env, job);
    case "cancel":
      return cancelled(env, job);
    case "rest": {
      const changes = await changesOf(env, jobId, job.lessonIds ?? []);
      return rearranged(env, jobId, job, rearrange(changes, job.events));
    }
    case "zoom":
      return [];
  }
}
