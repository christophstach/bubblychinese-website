import { BookingRulesSchema, GAP_MS, type Range } from "@bubblychinese/contracts";
import { and, asc, eq, gt, inArray, isNull, sql } from "drizzle-orm";
import { Result, Schema } from "effect";
import { raise, resolve, type AttentionKind } from "../attention";
import type { Write } from "../batch";
import { openDb, type Db } from "../db";
import type { ApiEnv } from "../index";
import { reportNow } from "../report";
import { attention, calendarConnection, calendarJobs, lessons } from "../schema/lessons";
import { settings } from "../schema/orders";
import { openCalendar } from "./connection";
import { eventRange, hasTimes, isValidDay } from "./events";
import { CalendarError, type Calendar } from "./google";
import { decodeJob, decodeWatchPage, type GoogleEvent, type WatchPage } from "./payload";
import { eventOf } from "./writes";

const MINUTE = 60_000;
const DAY_MS = 86_400_000;
const WATCH_INTERVAL_MS = 15 * MINUTE;
const MAX_WATCH_PAGES = 2;
// Reserved from the schedule's 40-request calendar budget: 1 token refresh + up to 2 changedSince
// pages + remaining single-page overlap re-checks.
export const WATCH_REQUEST_BUDGET = 8;
const DEFAULT_WEEKS_AHEAD = 16;
const WATCH_KINDS: readonly AttentionKind[] = [
  "moved-in-google",
  "deleted-in-google",
  "declined",
  "overlap",
  "calendar-unreachable",
];
const LESSON_WATCH_KINDS: readonly AttentionKind[] = [
  "moved-in-google",
  "deleted-in-google",
  "declined",
  "overlap",
];

interface LessonRow {
  id: string;
  startsAt: number;
  endsAt: number;
  eventId: string;
  occurrenceAt: number | null;
  state: "holding" | "booked" | "cancelled" | "failed";
  seriesId: string | null;
}
interface JobRow {
  kind: "create" | "move" | "cancel" | "rest" | "zoom";
  lessonId: string | null;
  seriesId: string | null;
  payload: string | null;
}
interface UnreachableReset {
  clearPage: boolean;
  clearSince: boolean;
}

const decodeRules = Schema.decodeUnknownResult(Schema.fromJsonString(BookingRulesSchema));
const decodeNullableText = Schema.decodeUnknownSync(Schema.NullOr(Schema.String));

function parseWatchPage(raw: string | null): WatchPage | null {
  if (raw === null) return null;
  try {
    return decodeWatchPage(raw);
  } catch {
    reportNow("CalendarWatch.readPage", "Validation");
    return null;
  }
}

function weeksAheadOf(raw: string | null): number {
  if (raw === null) return DEFAULT_WEEKS_AHEAD;
  const decoded = decodeRules(raw);
  if (Result.isFailure(decoded)) return DEFAULT_WEEKS_AHEAD;
  return Math.max(decoded.success.weeksAhead, DEFAULT_WEEKS_AHEAD);
}

function decodeRestEvents(payload: string): readonly GoogleEvent[] | null {
  try {
    const job = decodeJob(payload);
    return job.kind === "rest" ? job.events : null;
  } catch {
    reportNow("CalendarWatch.readRestJob", "Validation");
    return null;
  }
}

// Collects event IDs created by open rest jobs before D1 switches the lessons over, so they never
// trigger a false overlap warning on another lesson while the job is still running.
function addPendingRestEvents(
  jobs: readonly JobRow[],
  lessonEventIds: Set<string>,
  recurringIds: Set<string>,
): void {
  for (const { kind, payload } of jobs) {
    if (kind !== "rest" || payload === null) continue;
    const events = decodeRestEvents(payload);
    if (!events) continue;
    for (const entry of events) {
      if (entry.recurrence && entry.recurrence.length > 0) recurringIds.add(entry.id);
      else lessonEventIds.add(entry.id);
    }
  }
}

const dayBefore = (day: string): string =>
  new Date(Date.parse(day + "T00:00:00Z") - DAY_MS).toISOString().slice(0, 10);

function describeEvent(event: GoogleEvent, timezone: string): string | null {
  try {
    const { start, end } = event;
    if (start?.date !== undefined && end?.date !== undefined) {
      if (!isValidDay(start.date) || !isValidDay(end.date)) return null;
      const lastDay = dayBefore(end.date);
      return lastDay <= start.date
        ? "all day on " + start.date
        : "all day from " + start.date + " to " + lastDay;
    }
    const span = eventRange(event, timezone);
    return new Date(span.from).toISOString() + "–" + new Date(span.to).toISOString();
  } catch {
    return null;
  }
}

function safeEventRange(event: GoogleEvent, timezone: string): Range | null {
  try {
    return eventRange(event, timezone);
  } catch (error) {
    if (error instanceof CalendarError && error.code === "bad_event_time") {
      reportNow("CalendarWatch.readEventTime", "Validation");
      return null;
    }
    throw error;
  }
}

const movedDetails = (event: GoogleEvent, timezone: string): string => {
  const when = describeEvent(event, timezone);
  return when === null
    ? "Google Calendar shows a different time for this lesson."
    : "Google Calendar shows " + when + " instead of the booked time.";
};

const overlapDetails = (event: GoogleEvent, timezone: string): string => {
  const when = describeEvent(event, timezone);
  return when === null
    ? "Another event overlaps or comes within 15 minutes of this lesson."
    : "Another event overlaps or comes within 15 minutes of this lesson (" + when + ").";
};

const guestDeclined = (event: GoogleEvent, ownerAccount: string): boolean => {
  const owner = ownerAccount.toLowerCase();
  return (event.attendees ?? []).some(
    ({ email, responseStatus }) => email.toLowerCase() !== owner && responseStatus === "declined",
  );
};

const overlaps = (span: Range, lesson: LessonRow): boolean =>
  span.to > span.from && span.to > lesson.startsAt - GAP_MS && span.from < lesson.endsAt + GAP_MS;

const isBusyPersonal = (event: GoogleEvent, isLessonEvent: (event: GoogleEvent) => boolean) =>
  !isLessonEvent(event) && event.status !== "cancelled" && event.transparency !== "transparent";

const KEEP_WATCH_STATE: UnreachableReset = { clearPage: false, clearSince: false };

function markUnreachable(
  env: ApiEnv,
  calendarId: string,
  reset: UnreachableReset = KEEP_WATCH_STATE,
): Promise<unknown> {
  const db = openDb(env.DB);
  return db.batch([
    raise(env, "calendar-unreachable", null, "Google Calendar could not be reached."),
    db
      .update(calendarConnection)
      .set({
        checkedAt: env.now(),
        ...(reset.clearPage ? { watchPage: null } : {}),
        ...(reset.clearSince ? { watchSince: null } : {}),
      })
      .where(and(eq(calendarConnection.id, 1), eq(calendarConnection.calendarId, calendarId))),
  ]);
}

function rotateOverlap(db: Db, now: number, lessonId: string): Write {
  return db
    .update(attention)
    .set({
      seenAt:
        sql`max(${now}, coalesce((SELECT max(${attention.seenAt}) FROM ${attention} WHERE ${attention.kind}='overlap' AND ${attention.resolvedAt} IS NULL), 0) + 1)`.mapWith(
          attention.seenAt,
        ),
    })
    .where(
      and(
        eq(attention.kind, "overlap"),
        eq(attention.lessonId, lessonId),
        isNull(attention.resolvedAt),
      ),
    );
}

async function stillOverlaps(
  calendar: Calendar,
  lesson: LessonRow,
  isLessonEvent: (event: GoogleEvent) => boolean,
): Promise<boolean> {
  try {
    // One page of 250 events covers any normal 80-minute lesson window; if more exist, keep the
    // overlap open rather than spending extra requests.
    const list = await calendar.events(
      { from: lesson.startsAt - GAP_MS, to: lesson.endsAt + GAP_MS },
      1,
    );
    return list.events.some((event) => {
      if (!isBusyPersonal(event, isLessonEvent)) return false;
      const span = safeEventRange(event, list.timezone);
      return span !== null && overlaps(span, lesson);
    });
  } catch (error) {
    if (error instanceof CalendarError && error.code === "too_many_events") return true;
    throw error;
  }
}

async function runWatch(env: ApiEnv): Promise<number> {
  const now = env.now();
  const db = openDb(env.DB);
  const [connections, activeLessons, openJobs, openAttention, rulesRows] = await db.batch([
    db
      .select({
        account: calendarConnection.googleAccount,
        calendarId: calendarConnection.calendarId,
        state: calendarConnection.state,
        checkedAt: calendarConnection.checkedAt,
        watchSince: calendarConnection.watchSince,
        watchPage: calendarConnection.watchPage,
      })
      .from(calendarConnection)
      .where(eq(calendarConnection.id, 1)),
    db
      .select({
        id: lessons.id,
        startsAt: lessons.startsAt,
        endsAt: lessons.endsAt,
        eventId: lessons.eventId,
        occurrenceAt: lessons.occurrenceAt,
        state: lessons.state,
        seriesId: lessons.seriesId,
      })
      .from(lessons)
      .where(and(inArray(lessons.state, ["holding", "booked"]), gt(lessons.endsAt, now))),
    db
      .select({
        kind: calendarJobs.kind,
        lessonId: calendarJobs.lessonId,
        seriesId: calendarJobs.seriesId,
        payload: sql`iif(${calendarJobs.kind}='rest', ${calendarJobs.payload}, NULL)`.mapWith(
          decodeNullableText,
        ),
      })
      .from(calendarJobs)
      .where(
        and(
          inArray(calendarJobs.state, ["queued", "unclear"]),
          inArray(calendarJobs.kind, ["move", "cancel", "rest"]),
        ),
      ),
    db
      .select({ kind: attention.kind, lessonId: attention.lessonId })
      .from(attention)
      .where(and(isNull(attention.resolvedAt), inArray(attention.kind, WATCH_KINDS)))
      .orderBy(asc(attention.seenAt), sql`"attention"."rowid"`),
    db.select({ value: settings.value }).from(settings).where(eq(settings.key, "booking")),
  ]);

  const connection = connections[0];
  if (!connection || connection.calendarId === null) return 0;
  const { calendarId } = connection;
  if (connection.state !== "connected") {
    await markUnreachable(env, calendarId);
    return 0;
  }

  const calendar = await openCalendar(env);
  if (!calendar) {
    await markUnreachable(env, calendarId);
    return 0;
  }

  let spent = 0;
  const spend = () => {
    spent += 1;
  };

  const weeksAhead = weeksAheadOf(rulesRows[0]?.value ?? null);

  const busyLessonIds = new Set<string>();
  const busySeriesIds = new Set<string>();
  for (const job of openJobs) {
    if (job.kind === "rest" && job.seriesId !== null) busySeriesIds.add(job.seriesId);
    else if (job.lessonId !== null) busyLessonIds.add(job.lessonId);
  }

  const lessonEventIds = new Set<string>();
  const recurringIds = new Set<string>();
  for (const lesson of activeLessons) {
    lessonEventIds.add(eventOf(lesson));
    if (lesson.occurrenceAt !== null) recurringIds.add(lesson.eventId);
  }
  addPendingRestEvents(openJobs, lessonEventIds, recurringIds);
  const isLessonEvent = (event: GoogleEvent) =>
    lessonEventIds.has(event.id) ||
    (event.recurringEventId !== undefined && recurringIds.has(event.recurringEventId));

  const watchedLessons = activeLessons.filter(
    (lesson) =>
      lesson.state === "booked" &&
      !busyLessonIds.has(lesson.id) &&
      (lesson.seriesId === null || !busySeriesIds.has(lesson.seriesId)),
  );
  const lessonByEventId = new Map(watchedLessons.map((lesson) => [eventOf(lesson), lesson]));
  const watchedIds = new Set(watchedLessons.map(({ id }) => id));
  const bookedIds = new Set(
    activeLessons.filter(({ state }) => state === "booked").map(({ id }) => id),
  );

  const openByKind = new Map<AttentionKind, Set<string | null>>(
    WATCH_KINDS.map((kind) => [kind, new Set()]),
  );
  for (const entry of openAttention) openByKind.get(entry.kind)?.add(entry.lessonId);

  const pageState = parseWatchPage(connection.watchPage);
  const latestEnd = activeLessons.reduce((max, { endsAt }) => Math.max(max, endsAt), now);
  const range: Range =
    pageState === null
      ? {
          from: now - GAP_MS,
          to: Math.max(now + weeksAhead * 7 * DAY_MS + DAY_MS, latestEnd + GAP_MS),
        }
      : { from: pageState.from, to: pageState.to };

  const startedAt = pageState?.startedAt ?? now;
  let nextToken = pageState?.token ?? null;
  let currentToken: string | null = nextToken;
  const collected: { event: GoogleEvent; timezone: string }[] = [];

  try {
    spend();
    await calendar.authorize();
    for (let page = 0; page < MAX_WATCH_PAGES; page += 1) {
      currentToken = nextToken;
      spend();
      // oxlint-disable-next-line no-await-in-loop -- each page depends on the previous page's nextPageToken
      const result = await calendar.changedSince(connection.watchSince, range, currentToken);
      for (const event of result.events) collected.push({ event, timezone: result.timezone });
      nextToken = result.nextPageToken;
      if (nextToken === null) break;
    }
  } catch (error) {
    if (error instanceof CalendarError) {
      const clearPage =
        currentToken !== null && (error.kind === "refused" || error.code === "http_410");
      const clearSince = error.code === "http_410" && connection.watchSince !== null;
      await markUnreachable(env, calendarId, {
        clearPage: clearPage || clearSince,
        clearSince,
      });
      return spent;
    }
    throw error;
  }

  const writes: Write[] = [];
  const ensureRaised = (kind: AttentionKind, lessonId: string | null, details: string) => {
    const open = openByKind.get(kind);
    if (!open || open.has(lessonId)) return;
    open.add(lessonId);
    writes.push(raise(env, kind, lessonId, details));
  };
  const ensureResolved = (kind: AttentionKind, lessonId: string | null) => {
    const open = openByKind.get(kind);
    if (!open?.has(lessonId)) return;
    open.delete(lessonId);
    writes.push(resolve(env, kind, lessonId));
  };

  ensureResolved("calendar-unreachable", null);

  // Close stale entries once a lesson is cancelled or over.
  for (const kind of LESSON_WATCH_KINDS) {
    for (const lessonId of openByKind.get(kind) ?? [])
      if (lessonId !== null && !bookedIds.has(lessonId)) ensureResolved(kind, lessonId);
  }

  const seenOverlap = new Set<string>();
  const checkLesson = (lesson: LessonRow, event: GoogleEvent, timezone: string) => {
    if (event.status === "cancelled") {
      ensureRaised("deleted-in-google", lesson.id, "This lesson was deleted in Google Calendar.");
      ensureResolved("moved-in-google", lesson.id);
      ensureResolved("declined", lesson.id);
      return;
    }
    ensureResolved("deleted-in-google", lesson.id);
    if (hasTimes(event, { from: lesson.startsAt, to: lesson.endsAt }))
      ensureResolved("moved-in-google", lesson.id);
    else ensureRaised("moved-in-google", lesson.id, movedDetails(event, timezone));
    if (guestDeclined(event, connection.account))
      ensureRaised("declined", lesson.id, "The guest declined this invitation in Google Calendar.");
    else ensureResolved("declined", lesson.id);
  };
  const checkPersonal = (event: GoogleEvent, timezone: string) => {
    const span = safeEventRange(event, timezone);
    if (span === null) return;
    for (const candidate of watchedLessons) {
      if (!overlaps(span, candidate)) continue;
      seenOverlap.add(candidate.id);
      ensureRaised("overlap", candidate.id, overlapDetails(event, timezone));
    }
  };

  try {
    for (const { event, timezone } of collected) {
      const lesson = lessonByEventId.get(event.id);
      if (lesson) checkLesson(lesson, event, timezone);
      else if (isBusyPersonal(event, isLessonEvent)) checkPersonal(event, timezone);
    }

    const completeFullScan =
      pageState === null && connection.watchSince === null && nextToken === null;
    const openOverlaps = [...(openByKind.get("overlap") ?? [])].filter(
      (lessonId): lessonId is string =>
        lessonId !== null && watchedIds.has(lessonId) && !seenOverlap.has(lessonId),
    );
    if (completeFullScan) {
      for (const lessonId of openOverlaps) ensureResolved("overlap", lessonId);
    } else {
      const byLessonId = new Map(watchedLessons.map((lesson) => [lesson.id, lesson]));
      for (const lessonId of openOverlaps) {
        if (spent >= WATCH_REQUEST_BUDGET) break;
        const lesson = byLessonId.get(lessonId);
        if (!lesson) continue;
        spend();
        // Re-checks each open overlap against Google so deleting one of two conflicting events
        // never clears the warning while the other remains. Still-open rows rotate to the back.
        // oxlint-disable-next-line no-await-in-loop -- one check after another
        if (await stillOverlaps(calendar, lesson, isLessonEvent))
          writes.push(rotateOverlap(db, env.now(), lessonId));
        else ensureResolved("overlap", lessonId);
      }
    }
  } catch (error) {
    if (error instanceof CalendarError) {
      await markUnreachable(env, calendarId);
      return spent;
    }
    throw error;
  }

  // Leave checked_at and watch_since untouched while more pages remain so the next schedule tick
  // continues immediately with the same updatedMin and original query window.
  const updateConnection =
    nextToken === null
      ? db
          .update(calendarConnection)
          .set({ checkedAt: env.now(), watchSince: startedAt, watchPage: null })
          .where(and(eq(calendarConnection.id, 1), eq(calendarConnection.calendarId, calendarId)))
      : db
          .update(calendarConnection)
          .set({
            watchPage: JSON.stringify({
              token: nextToken,
              startedAt,
              from: range.from,
              to: range.to,
            }),
          })
          .where(and(eq(calendarConnection.id, 1), eq(calendarConnection.calendarId, calendarId)));

  const first = writes[0];
  await db.batch(first ? [first, ...writes.slice(1), updateConnection] : [updateConnection]);
  return spent;
}

// Reconciles Ines's Google Calendar against upcoming booked lessons without changing lessons or
// balances. Reads at most two pages of 100 events per run and continues on the next.
export async function watchCalendar(env: ApiEnv): Promise<void> {
  await runWatch(env);
}

// Called by the one-minute schedule: starts a fresh scan every 15 minutes, backs off 15 minutes
// after errors, and continues incomplete multi-page scans on the next minute. Returns how many
// outgoing requests were spent.
export async function watchCalendarIfDue(env: ApiEnv): Promise<number> {
  const connection = await openDb(env.DB)
    .select({
      calendarId: calendarConnection.calendarId,
      checkedAt: calendarConnection.checkedAt,
    })
    .from(calendarConnection)
    .where(eq(calendarConnection.id, 1))
    .get();
  if (!connection || connection.calendarId === null) return 0;
  if (connection.checkedAt !== null && env.now() - connection.checkedAt < WATCH_INTERVAL_MS)
    return 0;
  return runWatch(env);
}
