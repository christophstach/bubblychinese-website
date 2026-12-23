import type { D1PreparedStatement } from "@cloudflare/workers-types";
import { raise } from "../attention";
import type { ApiEnv } from "../index";
import { releaseLessons } from "../packages";
import { readRules } from "../rules";
import { compactTime, eventTimes, instanceId } from "./events";
import { CalendarError, type Calendar, type GoogleEvent } from "./google";
import type { Job } from "./jobs";

// new: nothing was sent to Google yet. sent: something may have been.
// ending: all new events of a changed series exist, and its old ones may be gone already.
export type Step = "new" | "sent" | "ending";
export type Writer = Pick<Calendar, "authorize" | "get" | "create" | "change" | "cancel">;
export interface Work {
  env: ApiEnv;
  jobId: string;
  calendar: Writer;
  // Past the deadline nothing new is started. What was sent before is still settled.
  expired: boolean;
  step: Step;
  // Comes before the write it announces, so that a run that dies leaves a trace.
  mark: (step: Step) => Promise<void>;
}
// The changes to commit, or null if Google definitely has nothing of it.
// Anything still open is thrown.
type Outcome = D1PreparedStatement[] | null;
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

// False if the event isn't there and won't be.
async function createOne(work: Work, event: GoogleEvent, sentBefore: boolean): Promise<boolean> {
  const { calendar } = work;
  if (sentBefore) {
    const found = await calendar.get(event.id);
    // The ID of a deleted event can't be used again.
    if (found) return isLive(found);
    if (work.expired) return false;
  }
  await work.mark("sent");
  let created = false;
  const write = async () => {
    created = await calendar.create(event);
  };
  if (await refused(write())) return false;
  return created || isLive(await calendar.get(event.id));
}

// Creates all of them or, once one can't be, leaves none.
async function createAll(work: Work, events: readonly GoogleEvent[]): Promise<boolean> {
  const sentBefore = work.step !== "new";
  const created: string[] = [];
  for (const event of events) {
    // Stops at the first problem, so later events are never written in vain.
    // oxlint-disable-next-line no-await-in-loop
    if (!(await createOne(work, event, sentBefore))) {
      const leftovers = sentBefore
        ? events.map(({ id }) => id).filter((id) => id !== event.id)
        : created;
      for (const id of leftovers) {
        // One at a time, to stay within what Google allows.
        // oxlint-disable-next-line no-await-in-loop
        await work.calendar.cancel(id);
      }
      return false;
    }
    created.push(event.id);
  }
  return true;
}

async function create(work: Work, job: JobOf<"create">): Promise<Outcome> {
  if (!(await createAll(work, job.events))) return null;
  return [
    work.env.DB.prepare(
      `UPDATE lessons SET state='booked'
       WHERE state='holding' AND id IN (SELECT value FROM json_each(?))`,
    ).bind(JSON.stringify(job.lessonIds)),
  ];
}

interface Placed {
  eventId: string;
  occurrenceAt: number | null;
}
const eventOf = ({ eventId, occurrenceAt }: Placed) =>
  occurrenceAt === null ? eventId : instanceId(eventId, occurrenceAt);

async function placeOf(env: ApiEnv, lessonId: string): Promise<Placed & { timezone: string }> {
  const lesson = await env.DB.prepare(
    "SELECT event_id AS eventId,occurrence_at AS occurrenceAt,timezone FROM lessons WHERE id=?",
  )
    .bind(lessonId)
    .first<Placed & { timezone: string }>();
  if (!lesson) throw new Error("The lesson of a calendar job is missing");
  return lesson;
}

async function move(work: Work, { lessonId, from, to }: JobOf<"move">): Promise<Outcome> {
  const { env, calendar } = work;
  const lesson = await placeOf(env, lessonId);
  const eventId = eventOf(lesson);
  // Also keeps the guest from hearing about the same move twice.
  const found = await calendar.get(eventId);
  if (!isLive(found)) return null;
  if (startOf(found) !== to.from) {
    if (work.expired) return null;
    await work.mark("sent");
    if (await refused(calendar.change(eventId, eventTimes(to, lesson.timezone)))) return null;
  }
  return [
    env.DB.prepare("DELETE FROM slots WHERE lesson_id=? AND starts_at=?").bind(lessonId, from.from),
    env.DB.prepare("UPDATE lessons SET starts_at=?,ends_at=? WHERE id=?").bind(
      to.from,
      to.to,
      lessonId,
    ),
  ];
}

async function cancel(work: Work, { lessonId }: JobOf<"cancel">): Promise<Outcome> {
  const { env, calendar } = work;
  await calendar.cancel(eventOf(await placeOf(env, lessonId)));
  return [
    env.DB.prepare("UPDATE lessons SET state='cancelled' WHERE id=?").bind(lessonId),
    env.DB.prepare("DELETE FROM slots WHERE lesson_id=?").bind(lessonId),
  ];
}

interface Change extends Placed {
  id: string;
  // The new time. Null if the change left this lesson out.
  startsAt: number | null;
  endsAt: number | null;
}

// The lessons a change to the rest of a series is about, with their old events and new times.
async function changesOf(work: Work, { seriesId, from }: JobOf<"rest">): Promise<Change[]> {
  const { results } = await work.env.DB.prepare(
    `SELECT l.id,l.event_id AS eventId,l.occurrence_at AS occurrenceAt,
       s.starts_at AS startsAt,s.ends_at AS endsAt
     FROM lessons l LEFT JOIN slots s ON s.lesson_id=l.id AND s.change_id=?1
     WHERE l.series_id=?2 AND l.state='booked' AND (l.starts_at>=?3 OR s.lesson_id IS NOT NULL)
     ORDER BY l.starts_at`,
  )
    .bind(work.jobId, seriesId, from)
    .all<Change>();
  return results;
}

// The new event a lesson belongs to: one of its own, or else a date of the repeating one.
function newPlace(events: readonly GoogleEvent[], startsAt: number | null): Placed | null {
  if (startsAt === null) return null;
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
    await calendar.cancel(eventId);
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

async function endOld(calendar: Writer, changes: readonly Change[], from: number): Promise<void> {
  const ending = (change: Change) => change.occurrenceAt !== null && change.occurrenceAt >= from;
  for (const eventId of new Set(
    changes.filter((change) => ending(change)).map((change) => change.eventId),
  )) {
    // oxlint-disable-next-line no-await-in-loop -- one at a time, to stay within Google's limits
    await endBefore(calendar, eventId, from);
  }
  // Events of their own, and dates from before the change that were moved behind it.
  for (const change of changes.filter((entry) => !ending(entry))) {
    // oxlint-disable-next-line no-await-in-loop -- one at a time, to stay within Google's limits
    await calendar.cancel(eventOf(change));
  }
}

async function rest(work: Work, job: JobOf<"rest">): Promise<Outcome> {
  const { env, jobId } = work;
  const changes = await changesOf(work, job);
  const placed = changes.flatMap((change) => {
    const place = newPlace(job.events, change.startsAt);
    return place ? [{ ...change, ...place }] : [];
  });
  if (work.step !== "ending") {
    // Ending the old event would leave a lesson without one.
    if (placed.length < changes.length) return null;
    if (!(await createAll(work, job.events))) return null;
    // From here on the change can only go forward.
    await work.mark("ending");
  }
  await endOld(work.calendar, changes, job.from);
  const lessons = JSON.stringify(placed);
  return [
    env.DB.prepare(
      `UPDATE lessons SET (starts_at,ends_at,event_id,occurrence_at)=(
         SELECT value->>'startsAt',value->>'endsAt',value->>'eventId',value->>'occurrenceAt'
         FROM json_each(?1) WHERE value->>'id'=lessons.id)
       WHERE id IN (SELECT value->>'id' FROM json_each(?1))`,
    ).bind(lessons),
    env.DB.prepare(
      `DELETE FROM slots WHERE change_id IS NOT ?1
         AND lesson_id IN (SELECT value->>'id' FROM json_each(?2))`,
    ).bind(jobId, lessons),
  ];
}

async function zoom(work: Work, { eventId }: JobOf<"zoom">): Promise<Outcome> {
  const { env, calendar } = work;
  const { results } = await env.DB.prepare(
    `SELECT DISTINCT state FROM lessons
     WHERE event_id=? AND state IN ('holding','booked') AND ends_at>?`,
  )
    .bind(eventId, env.now())
    .all<{ state: string }>();
  if (results.length === 0) return [];
  if (results.some(({ state }) => state === "holding"))
    throw new CalendarError("unclear", "event_not_confirmed");
  const { zoomUrl } = await readRules(env);
  return (await refused(calendar.change(eventId, { location: zoomUrl }))) ? null : [];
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

// What to undo once Google definitely has nothing of a job. A cancellation never gets here.
export function failureOf(
  env: ApiEnv,
  jobId: string,
  job: Job,
  lessonId: string | null,
): D1PreparedStatement[] {
  switch (job.kind) {
    case "create": {
      const ids = JSON.stringify(job.lessonIds);
      const among = "(SELECT value FROM json_each(?))";
      return [
        env.DB.prepare(
          `UPDATE lessons SET state='failed' WHERE state='holding' AND id IN ${among}`,
        ).bind(ids),
        env.DB.prepare(`DELETE FROM slots WHERE lesson_id IN ${among}`).bind(ids),
        env.DB.prepare(`DELETE FROM introductions WHERE lesson_id IN ${among}`).bind(ids),
        releaseLessons(env, job.lessonIds, "Google Calendar didn't take the booking", "system"),
        raise(
          env,
          "failed-booking",
          lessonId,
          "Google Calendar didn't take this booking. Its time is free again.",
        ),
      ];
    }
    case "move":
      return [
        env.DB.prepare("DELETE FROM slots WHERE lesson_id=? AND starts_at=?").bind(
          job.lessonId,
          job.to.from,
        ),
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
        env.DB.prepare(
          `DELETE FROM slots WHERE change_id=?1
             AND lesson_id IN (SELECT id FROM lessons WHERE series_id=?2)
             AND starts_at<>(SELECT l.starts_at FROM lessons l WHERE l.id=slots.lesson_id)`,
        ).bind(jobId, job.seriesId),
        raise(
          env,
          "failed-move",
          lessonId,
          "Google Calendar didn't take the new times. The remaining lessons stay as they were.",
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
