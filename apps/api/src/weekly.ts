import type { Weekly } from "@bubblychinese/contracts";
import { MAX_SERIES } from "@bubblychinese/contracts/booking";
import { instantsOf, isTimezone } from "./academyTime";
import { Failure } from "./failure";

const DAY_MS = 86_400_000;
// Google's names, Monday first.
const NAMES = ["MO", "TU", "WE", "TH", "FR", "SA", "SU"];

export interface RuleDate {
  day: string;
  // When the clocks show the rule's time. None if they skip it, two if they show it twice.
  instants: number[];
}

// The days and times of a rule belong to the student's timezone, whatever Ines's clock shows.
export function expandWeekly({ weekdays, time, firstDay, end }: Weekly, timezone: string) {
  if (!isTimezone(timezone)) throw new Failure("Validation");
  const last = "lastDay" in end ? end.lastDay : null;
  const count = "count" in end ? end.count : MAX_SERIES;
  const dates: RuleDate[] = [];
  for (let midnight = Date.parse(firstDay + "T00:00:00Z"); ; midnight += DAY_MS) {
    const day = new Date(midnight).toISOString().slice(0, 10);
    if (last === null ? dates.length === count : day > last) break;
    if (!weekdays.includes(new Date(midnight).getUTCDay() || 7)) continue;
    if (dates.length === count) throw new Failure("Validation");
    dates.push({ day, instants: instantsOf(day, time, timezone) });
  }
  if (dates.length === 0) throw new Failure("Validation");
  return dates;
}

// The start that the rule itself gives a day. A day on which the clocks change leaves it open.
export const ruleStart = ({ instants }: RuleDate): number | null =>
  instants.length === 1 ? (instants[0] ?? null) : null;

const compact = (value: string) => value.replaceAll(/[-:]|\.\d+/gu, "");

// The rule for Google with exactly these starts, which it has to contain, in the order of time.
// The last start ends it instead of a count, because nobody says how Google counts a skipped time.
export function recurrenceOf(
  { weekdays, time }: Weekly,
  timezone: string,
  dates: readonly RuleDate[],
  starts: readonly number[],
): string[] {
  const kept = new Set(starts);
  const isKept = (date: RuleDate) => kept.has(ruleStart(date) ?? Number.NaN);
  const [first, last] = [
    dates.findIndex((date) => isKept(date)),
    dates.findLastIndex((date) => isKept(date)),
  ];
  const days = weekdays.toSorted((a, b) => a - b).map((weekday) => NAMES[weekday - 1]);
  const until = compact(new Date(starts.at(-1) ?? 0).toISOString());
  const skipped = dates.slice(first, last).filter((date) => !isKept(date));
  return [
    `RRULE:FREQ=WEEKLY;BYDAY=${days.join(",")};UNTIL=${until}`,
    ...skipped.map(({ day }) => `EXDATE;TZID=${timezone}:${compact(day)}T${compact(time)}00`),
  ];
}
