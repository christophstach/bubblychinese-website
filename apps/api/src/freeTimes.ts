import {
  GAP_MS,
  LESSON_MINUTES,
  STEP_MS,
  type BookingRules,
  type LessonKind,
  type Range,
  type Warning,
} from "@bubblychinese/contracts";
import { and, eq, gt, lt, sql } from "drizzle-orm";
import { openHours, possibleStarts } from "./availability";
import { openCalendar } from "./calendar/connection";
import { eventRange } from "./calendar/events";
import type { Calendar } from "./calendar/google";
import { eventOf } from "./calendar/writes";
import { openDb } from "./db";
import { Failure, Unconfirmed } from "./failure";
import type { ApiEnv } from "./index";
import { readRules } from "./rules";
import { lessons as lessonsTable, slots } from "./schema/lessons";
import { readSettings } from "./settings";
import { isBroken, openZoom } from "./zoom/connection";

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;
export const lengthOf = (kind: LessonKind) => LESSON_MINUTES[kind] * 60_000;

// What a booking depends on.
export interface Academy {
  rules: BookingRules;
  timezone: string;
  calendar: Calendar;
}

// Nobody can book until Ines has set her hours and calendar, and either a shared Zoom link or a
// working Zoom account, whichever she chose.
export async function openAcademy(env: ApiEnv): Promise<Academy> {
  const [rules, { timezone }, calendar, linked] = await Promise.all([
    readRules(env),
    readSettings(env),
    openCalendar(env),
    openZoom(env),
  ]);
  const hasLinks = linked.rooms === "own" ? !isBroken(linked) : rules.zoomUrl !== "";
  const taught = [...rules.weekly, ...rules.exceptions.map(({ hours }) => hours)];
  if (!calendar || !hasLinks || taught.every((hours) => hours.length === 0))
    throw new Failure("TemporaryFailure");
  return { rules, timezone, calendar };
}

export const firstStart = (env: ApiEnv, { noticeHours }: BookingRules): number =>
  env.now() + noticeHours * HOUR_MS;
export const lastStart = (env: ApiEnv, { weeksAhead }: BookingRules): number =>
  env.now() + weeksAhead * 7 * DAY_MS;

// The hours in which a lesson that starts within the range can lie, not too soon and not too far.
export function openFor(env: ApiEnv, academy: Academy, kind: LessonKind, range: Range): Range[] {
  const { rules, timezone } = academy;
  const from = Math.max(range.from, firstStart(env, rules));
  const to = Math.min(range.to, lastStart(env, rules));
  return from > to ? [] : openHours(rules, timezone, { from, to: to + lengthOf(kind) });
}

// Google's busy times can't leave out the lessons that move, so its events are read instead.
async function busyExcept(
  env: ApiEnv,
  calendar: Calendar,
  range: Range,
  moving: readonly string[],
): Promise<Range[]> {
  const results = await openDb(env.DB)
    .select({ eventId: lessonsTable.eventId, occurrenceAt: lessonsTable.occurrenceAt })
    .from(lessonsTable)
    .where(sql`${lessonsTable.id} IN (SELECT value FROM json_each(${JSON.stringify(moving)}))`)
    .all();
  const own = new Set(results.map((place) => eventOf(place)));
  const { events, timezone } = await calendar.events(range);
  return events
    .filter(
      ({ id, status, transparency }) =>
        !own.has(id) && status !== "cancelled" && transparency !== "transparent",
    )
    .map((event) => eventRange(event, timezone));
}

interface Taken {
  lessons: (Range & { studentId: string | null })[];
  busy: Range[];
}
// Lessons are in both places. Together they count once, so the gap does too.
export async function takenNear(
  env: ApiEnv,
  academy: Academy,
  open: Range,
  moving: readonly string[] = [],
): Promise<Taken> {
  const range = { from: open.from - GAP_MS, to: open.to + GAP_MS };
  const [takenSlots, busy] = await Promise.all([
    // No slot is a day long, so the index narrows the search from both sides.
    openDb(env.DB)
      .select({ from: slots.startsAt, to: slots.endsAt, studentId: lessonsTable.studentId })
      .from(slots)
      .innerJoin(lessonsTable, eq(lessonsTable.id, slots.lessonId))
      .where(
        and(
          gt(slots.startsAt, range.from - DAY_MS),
          lt(slots.startsAt, range.to),
          gt(slots.endsAt, range.from),
          sql`${slots.lessonId} NOT IN (SELECT value FROM json_each(${JSON.stringify(moving)}))`,
        ),
      )
      .all(),
    moving.length === 0
      ? academy.calendar.busy(range)
      : busyExcept(env, academy.calendar, range, moving),
  ]);
  return { lessons: takenSlots, busy };
}

// Nobody can start a lesson then, whatever Ines confirms.
export const isImpossible = (env: ApiEnv, startsAt: number): boolean =>
  startsAt <= env.now() || startsAt % STEP_MS !== 0;

// Which of Ines's rules a start breaks. Students can't, she can.
export function rulesAgainst(
  env: ApiEnv,
  { rules, timezone }: Academy,
  kind: LessonKind,
  startsAt: number,
): Warning[] {
  const lesson = { from: startsAt, to: startsAt + lengthOf(kind) };
  const open = openHours(rules, timezone, lesson);
  const checks: [Warning, boolean][] = [
    ["outside-hours", open[0]?.from !== lesson.from || open[0].to !== lesson.to],
    ["notice", startsAt < firstStart(env, rules)],
    ["horizon", startsAt > lastStart(env, rules)],
  ];
  return checks.filter(([, applies]) => applies).map(([warning]) => warning);
}

// Whether a lesson would overlap one of these or lie less than 15 minutes away.
export function isTooClose(kind: LessonKind, startsAt: number, others: readonly Range[]): boolean {
  const [from, to] = [startsAt - GAP_MS, startsAt + lengthOf(kind) + GAP_MS];
  return others.some((other) => other.to > from && other.from < to);
}

// Ranges of possible starts within a range. The time of a lesson that moves doesn't count as taken.
export async function freeTimes(
  env: ApiEnv,
  kind: LessonKind,
  range: Range,
  moving?: string,
): Promise<Range[]> {
  const academy = await openAcademy(env);
  const open = openFor(env, academy, kind, range);
  const [first, last] = [open[0], open.at(-1)];
  if (!first || !last) return [];
  const { lessons, busy } = await takenNear(
    env,
    academy,
    { from: first.from, to: last.to },
    moving === undefined ? [] : [moving],
  );
  return possibleStarts(open, [...lessons, ...busy], LESSON_MINUTES[kind]);
}

// Validation: this start is never offered. Conflict: something else is there by now.
export async function requireFree(
  env: ApiEnv,
  academy: Academy,
  kind: LessonKind,
  startsAt: number,
  moving?: string,
): Promise<void> {
  if (isImpossible(env, startsAt) || rulesAgainst(env, academy, kind, startsAt).length > 0)
    throw new Failure("Validation");
  const lesson = { from: startsAt, to: startsAt + lengthOf(kind) };
  const { lessons, busy } = await takenNear(env, academy, lesson, moving ? [moving] : []);
  if (isTooClose(kind, startsAt, [...lessons, ...busy])) throw new Failure("Conflict");
}

// Like requireFree, but for Ines. What she may overrule is returned instead of refused. She can't
// overrule another lesson, and nothing starts in the past or off the five-minute steps.
export async function warningsAt(
  env: ApiEnv,
  academy: Academy,
  kind: LessonKind,
  startsAt: number,
  moving?: string,
): Promise<Warning[]> {
  if (isImpossible(env, startsAt)) throw new Failure("Validation");
  const lesson = { from: startsAt, to: startsAt + lengthOf(kind) };
  const { lessons, busy } = await takenNear(env, academy, lesson, moving ? [moving] : []);
  if (isTooClose(kind, startsAt, lessons)) throw new Failure("Conflict");
  const against = rulesAgainst(env, academy, kind, startsAt);
  return isTooClose(kind, startsAt, busy) ? [...against, "appointment"] : against;
}

// All warnings or none, so that Ines confirms once and never something she hasn't seen.
export function requireAccepted(warnings: Warning[], accepted: readonly Warning[]): void {
  if (warnings.some((warning) => !accepted.includes(warning))) throw new Unconfirmed(warnings);
}
export const despite = (warnings: readonly Warning[]): string => "despite: " + warnings.join(", ");
