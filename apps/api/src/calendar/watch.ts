import { GAP_MS, type Range } from "@bubblychinese/contracts";
import type { D1PreparedStatement, D1Result } from "@cloudflare/workers-types";
import { raise, resolve, type AttentionKind } from "../attention";
import type { ApiEnv } from "../index";
import { report } from "../report";
import { openCalendar } from "./connection";
import { eventRange, hasTimes } from "./events";
import { CalendarError, type Calendar, type GoogleEvent } from "./google";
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

interface ConnectionRow {
  account: string;
  calendarId: string | null;
  state: "connected" | "disconnected";
  checkedAt: number | null;
  watchSince: number | null;
  watchPage: string | null;
}
interface LessonRow {
  id: string;
  startsAt: number;
  endsAt: number;
  eventId: string;
  occurrenceAt: number | null;
  state: "holding" | "booked";
  seriesId: string | null;
}
interface JobRow {
  kind: "move" | "cancel" | "rest";
  lessonId: string | null;
  seriesId: string | null;
  payload: string | null;
}
interface OpenAttentionRow {
  kind: AttentionKind;
  lessonId: string | null;
}
interface WatchPage {
  token: string;
  startedAt: number;
  from: number;
  to: number;
}
interface UnreachableReset {
  clearPage: boolean;
  clearSince: boolean;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const rowsOf = <Row>(result: D1Result | undefined): Row[] =>
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  (result?.results ?? []) as Row[];

function parseJson(raw: string | null): unknown {
  if (raw === null) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function parseWatchPage(raw: string | null): WatchPage | null {
  const parsed = parseJson(raw);
  if (
    !isRecord(parsed) ||
    typeof parsed.token !== "string" ||
    typeof parsed.startedAt !== "number" ||
    typeof parsed.from !== "number" ||
    typeof parsed.to !== "number" ||
    !Number.isFinite(parsed.startedAt) ||
    !Number.isFinite(parsed.from) ||
    !Number.isFinite(parsed.to) ||
    parsed.to <= parsed.from
  )
    return null;
  return { token: parsed.token, startedAt: parsed.startedAt, from: parsed.from, to: parsed.to };
}

function weeksAheadOf(raw: string | null): number {
  const parsed = parseJson(raw);
  if (!isRecord(parsed) || typeof parsed.weeksAhead !== "number") return DEFAULT_WEEKS_AHEAD;
  return Math.max(parsed.weeksAhead, DEFAULT_WEEKS_AHEAD);
}

// Collects event IDs created by open rest jobs before D1 switches the lessons over, so they never
// trigger a false overlap warning on another lesson while the job is still running.
function addPendingRestEvents(
  jobs: readonly JobRow[],
  lessonEventIds: Set<string>,
  recurringIds: Set<string>,
): void {
  for (const { kind, payload } of jobs) {
    if (kind !== "rest") continue;
    const parsed = parseJson(payload);
    if (!isRecord(parsed) || !Array.isArray(parsed.events)) continue;
    for (const entry of parsed.events) {
      if (!isRecord(entry) || typeof entry.id !== "string") continue;
      if (Array.isArray(entry.recurrence) && entry.recurrence.length > 0)
        recurringIds.add(entry.id);
      else lessonEventIds.add(entry.id);
    }
  }
}

function isValidDay(day: string): boolean {
  if (!/^\d{4}-\d\d-\d\d$/u.test(day)) return false;
  const parsed = Date.parse(day + "T00:00:00Z");
  return !Number.isNaN(parsed) && new Date(parsed).toISOString().slice(0, 10) === day;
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
      report("calendar watch event time", error);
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
  return env.DB.batch([
    raise(env, "calendar-unreachable", null, "Google Calendar could not be reached."),
    env.DB.prepare(
      `UPDATE calendar_connection SET checked_at=?1,
         watch_page=iif(?3,NULL,watch_page),
         watch_since=iif(?4,NULL,watch_since)
       WHERE id=1 AND calendar_id=?2`,
    ).bind(env.now(), calendarId, reset.clearPage ? 1 : 0, reset.clearSince ? 1 : 0),
  ]);
}

function rotateOverlap(env: ApiEnv, lessonId: string): D1PreparedStatement {
  return env.DB.prepare(
    `UPDATE attention
     SET seen_at=max(?1,coalesce((SELECT max(seen_at) FROM attention WHERE kind='overlap' AND resolved_at IS NULL),0)+1)
     WHERE kind='overlap' AND lesson_id=?2 AND resolved_at IS NULL`,
  ).bind(env.now(), lessonId);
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
  const [connResult, lessonsResult, jobsResult, attentionResult, rulesResult] = await env.DB.batch([
    env.DB.prepare(
      `SELECT google_account AS account,calendar_id AS calendarId,state,
         checked_at AS checkedAt,watch_since AS watchSince,watch_page AS watchPage
       FROM calendar_connection WHERE id=1`,
    ),
    env.DB.prepare(
      `SELECT id,starts_at AS startsAt,ends_at AS endsAt,event_id AS eventId,
         occurrence_at AS occurrenceAt,state,series_id AS seriesId
       FROM lessons WHERE state IN ('holding','booked') AND ends_at>?1`,
    ).bind(now),
    env.DB.prepare(
      `SELECT kind,lesson_id AS lessonId,series_id AS seriesId,
         iif(kind='rest',payload,NULL) AS payload
       FROM calendar_jobs WHERE state IN ('queued','unclear') AND kind IN ('move','cancel','rest')`,
    ),
    env.DB.prepare(
      `SELECT kind,lesson_id AS lessonId FROM attention
       WHERE resolved_at IS NULL
         AND kind IN ('moved-in-google','deleted-in-google','declined','overlap','calendar-unreachable')
       ORDER BY seen_at,rowid`,
    ),
    env.DB.prepare("SELECT value FROM settings WHERE key='booking'"),
  ]);

  const connection = rowsOf<ConnectionRow>(connResult)[0];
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

  const activeLessons = rowsOf<LessonRow>(lessonsResult);
  const openJobs = rowsOf<JobRow>(jobsResult);
  const weeksAhead = weeksAheadOf(rowsOf<{ value: string }>(rulesResult)[0]?.value ?? null);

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
  for (const entry of rowsOf<OpenAttentionRow>(attentionResult))
    openByKind.get(entry.kind)?.add(entry.lessonId);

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
      // Each page depends on the previous page's nextPageToken.
      // oxlint-disable-next-line no-await-in-loop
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

  const writes: D1PreparedStatement[] = [];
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
        // oxlint-disable-next-line no-await-in-loop
        if (await stillOverlaps(calendar, lesson, isLessonEvent))
          writes.push(rotateOverlap(env, lessonId));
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
      ? env.DB.prepare(
          `UPDATE calendar_connection SET checked_at=?1,watch_since=?2,watch_page=NULL
           WHERE id=1 AND calendar_id=?3`,
        ).bind(env.now(), startedAt, calendarId)
      : env.DB.prepare(
          `UPDATE calendar_connection SET watch_page=?1 WHERE id=1 AND calendar_id=?2`,
        ).bind(
          JSON.stringify({ token: nextToken, startedAt, from: range.from, to: range.to }),
          calendarId,
        );

  await env.DB.batch([...writes, updateConnection]);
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
  const connection = await env.DB.prepare(
    "SELECT calendar_id AS calendarId,checked_at AS checkedAt FROM calendar_connection WHERE id=1",
  ).first<{ calendarId: string | null; checkedAt: number | null }>();
  if (!connection || connection.calendarId === null) return 0;
  if (connection.checkedAt !== null && env.now() - connection.checkedAt < WATCH_INTERVAL_MS)
    return 0;
  return runWatch(env);
}
