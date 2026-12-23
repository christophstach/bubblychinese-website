import {
  GAP_MS,
  LESSON_MINUTES,
  STEP_MS,
  type BookingRules,
  type LessonKind,
  type Range,
  type Warning,
} from "@bubblychinese/contracts";
import { spanOf } from "./academyTime";
import { openHours, possibleStarts } from "./availability";
import { openCalendar } from "./calendar/connection";
import { CalendarError, type Calendar, type GoogleEvent } from "./calendar/google";
import { eventOf, placeOf } from "./calendar/writes";
import { Failure, Unconfirmed } from "./failure";
import type { ApiEnv } from "./index";
import { readRules } from "./rules";
import { readSettings } from "./settings";

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;
const lengthOf = (kind: LessonKind) => LESSON_MINUTES[kind] * 60_000;

// What a booking depends on.
export interface Academy {
  rules: BookingRules;
  timezone: string;
  calendar: Calendar;
}

// Nobody can book until Ines has set her hours, Zoom link and calendar.
export async function openAcademy(env: ApiEnv): Promise<Academy> {
  const [rules, { timezone }, calendar] = await Promise.all([
    readRules(env),
    readSettings(env),
    openCalendar(env),
  ]);
  const taught = [...rules.weekly, ...rules.exceptions.map(({ hours }) => hours)];
  if (!calendar || rules.zoomUrl === "" || taught.every((hours) => hours.length === 0))
    throw new Failure("TemporaryFailure");
  return { rules, timezone, calendar };
}

export const lastStart = (env: ApiEnv, { weeksAhead }: BookingRules): number =>
  env.now() + weeksAhead * 7 * DAY_MS;

// The hours in which a lesson that starts within the range can lie, not too soon and not too far.
function openFor(env: ApiEnv, academy: Academy, kind: LessonKind, range: Range): Range[] {
  const { rules, timezone } = academy;
  const from = Math.max(range.from, env.now() + rules.noticeHours * HOUR_MS);
  const to = Math.min(range.to, lastStart(env, rules));
  return from > to ? [] : openHours(rules, timezone, { from, to: to + lengthOf(kind) });
}

function timeOf({ start, end }: GoogleEvent, timezone: string): Range {
  const moment = (times: GoogleEvent["start"]) => {
    const { date, dateTime = "" } = times ?? {};
    // A whole day begins at midnight.
    const time =
      date === undefined ? Date.parse(dateTime) : spanOf(date, "00:00", "24:00", timezone).from;
    // An event that can't be read must not look like free time.
    if (Number.isNaN(time)) throw new CalendarError("unclear", "bad_event_time");
    return time;
  };
  return { from: moment(start), to: moment(end) };
}

// Google's busy times can't leave out the lesson that moves, so its events are read instead.
async function busyExcept(
  env: ApiEnv,
  calendar: Calendar,
  range: Range,
  moving: string,
): Promise<Range[]> {
  const own = eventOf(await placeOf(env, moving));
  const { events, timezone } = await calendar.events(range);
  return events
    .filter(
      ({ id, status, transparency }) =>
        id !== own && status !== "cancelled" && transparency !== "transparent",
    )
    .map((event) => timeOf(event, timezone));
}

// Lessons are in both places. Together they count once, so the gap does too.
async function takenNear(
  env: ApiEnv,
  academy: Academy,
  open: Range,
  moving?: string,
): Promise<{ lessons: Range[]; busy: Range[] }> {
  const range = { from: open.from - GAP_MS, to: open.to + GAP_MS };
  const [slots, busy] = await Promise.all([
    // No slot is a day long, so the index narrows the search from both sides.
    env.DB.prepare(
      `SELECT starts_at AS "from",ends_at AS "to" FROM slots
       WHERE starts_at>?1-?4 AND starts_at<?2 AND ends_at>?1 AND lesson_id IS NOT ?3`,
    )
      .bind(range.from, range.to, moving ?? null, DAY_MS)
      .all<Range>(),
    moving === undefined
      ? academy.calendar.busy(range)
      : busyExcept(env, academy.calendar, range, moving),
  ]);
  return { lessons: slots.results, busy };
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
    moving,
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
  const start = { from: startsAt, to: startsAt };
  const open = openFor(env, academy, kind, start);
  if (possibleStarts(open, [], LESSON_MINUTES[kind]).length === 0) throw new Failure("Validation");
  const lesson = { from: startsAt, to: startsAt + lengthOf(kind) };
  const { lessons, busy } = await takenNear(env, academy, lesson, moving);
  if (possibleStarts(open, [...lessons, ...busy], LESSON_MINUTES[kind]).length === 0)
    throw new Failure("Conflict");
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
  if (startsAt <= env.now() || startsAt % STEP_MS !== 0) throw new Failure("Validation");
  const { rules, timezone } = academy;
  const lesson = { from: startsAt, to: startsAt + lengthOf(kind) };
  const fits = (open: readonly Range[], taken: readonly Range[]) =>
    possibleStarts(open, taken, LESSON_MINUTES[kind]).length > 0;
  const { lessons, busy } = await takenNear(env, academy, lesson, moving);
  if (!fits([lesson], lessons)) throw new Failure("Conflict");
  const checks: [Warning, boolean][] = [
    ["outside-hours", !fits(openHours(rules, timezone, lesson), [])],
    ["notice", startsAt < env.now() + rules.noticeHours * HOUR_MS],
    ["horizon", startsAt > lastStart(env, rules)],
    ["appointment", !fits([lesson], busy)],
  ];
  return checks.filter(([, applies]) => applies).map(([warning]) => warning);
}

// All warnings or none, so that Ines confirms once and never something she hasn't seen.
export function requireAccepted(warnings: Warning[], accepted: readonly Warning[]): void {
  if (warnings.some((warning) => !accepted.includes(warning))) throw new Unconfirmed(warnings);
}
export const despite = (warnings: readonly Warning[]): string => "despite: " + warnings.join(", ");
