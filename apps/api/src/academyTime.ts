import type { Range } from "@bubblychinese/contracts";

const DAY_MS = 86_400_000;
const MINUTE_MS = 60_000;
const utc = (day: string) => Date.parse(day + "T00:00:00Z");
const toDay = (time: number) => new Date(time).toISOString().slice(0, 10);

export function isTimezone(name: string): boolean {
  if (name === "") return false;
  try {
    return new Intl.DateTimeFormat("en", { timeZone: name }).resolvedOptions().timeZone !== "";
  } catch {
    return false;
  }
}

// Creating a formatter costs most of the CPU time a request has, so each timezone keeps one.
const formatters = new Map<string, Intl.DateTimeFormat>();
function formatterFor(timezone: string): Intl.DateTimeFormat {
  let formatter = formatters.get(timezone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-US", {
      timeZone: timezone,
      hourCycle: "h23",
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
      second: "numeric",
    });
    formatters.set(timezone, formatter);
  }
  return formatter;
}

// How far the timezone's clocks are ahead of UTC at one moment.
function offsetAt(time: number, timezone: string): number {
  const parts = formatterFor(timezone).formatToParts(time);
  const part = (type: string) => Number(parts.find((entry) => entry.type === type)?.value);
  const local = Date.UTC(
    part("year"),
    part("month") - 1,
    part("day"),
    part("hour"),
    part("minute"),
    part("second"),
  );
  return local - time;
}

// Asking for an offset is slow too, so one answer a week covers the days in between.
const PROBE_MS = 7 * DAY_MS;
const probed = new Map<string, number>();
function probe(time: number, timezone: string): number {
  const key = timezone + " " + time;
  const offset = probed.get(key) ?? offsetAt(time, timezone);
  probed.set(key, offset);
  return offset;
}

// The offsets before and after whatever clock change may be near a day. No timezone changes
// its clocks twice within the two weeks this can span.
const offsetsAround = (day: string, timezone: string): [number, number] => [
  probe(Math.floor((utc(day) - DAY_MS) / PROBE_MS) * PROBE_MS, timezone),
  probe(Math.ceil((utc(day) + 2 * DAY_MS) / PROBE_MS) * PROBE_MS, timezone),
];

// A time on a clock, written as if the clock showed UTC.
const onClock = (day: string, time: string) =>
  utc(day) + (Number(time.slice(0, 2)) * 60 + Number(time.slice(3))) * MINUTE_MS;

function matching(local: number, [before, after]: [number, number], timezone: string): number[] {
  if (before === after) return [local - before];
  const candidates = [local - before, local - after].filter(
    (time) => offsetAt(time, timezone) === local - time,
  );
  return candidates.toSorted((a, b) => a - b);
}

// The moments at which the timezone's clocks show a time: none, one or two.
export const instantsOf = (day: string, time: string, timezone: string): number[] =>
  matching(onClock(day, time), offsetsAround(day, timezone), timezone);

// The first minute with the new offset, between two moments with different offsets.
function changeBetween(low: number, high: number, timezone: string): number {
  const before = offsetAt(low, timezone);
  let [start, end] = [low, high];
  while (end - start > MINUTE_MS) {
    const middle = start + Math.floor((end - start) / (2 * MINUTE_MS)) * MINUTE_MS;
    if (offsetAt(middle, timezone) === before) start = middle;
    else end = middle;
  }
  return end;
}

// When hours on one day begin and end. A skipped time counts as the moment the clocks jump,
// and a repeated one as widely as possible, so the end is never before the start.
export function spanOf(day: string, from: string, to: string, timezone: string): Range {
  const offsets = offsetsAround(day, timezone);
  const moment = (time: string, which: 0 | -1) => {
    const local = onClock(day, time);
    return (
      matching(local, offsets, timezone).at(which) ??
      changeBetween(local - offsets[1], local - offsets[0], timezone)
    );
  };
  return { from: moment(from, 0), to: moment(to, -1) };
}

// The day a timezone's calendars show at one moment.
export const dayAt = (time: number, timezone: string): string =>
  toDay(time + offsetAt(time, timezone));

// The first moment after a day is over. The second look corrects for a clock change nearby.
export function startOfNextDay(day: string, timezone: string): number {
  const midnight = utc(day) + DAY_MS;
  const near = midnight - offsetAt(midnight, timezone);
  return midnight - offsetAt(near, timezone);
}

export const lastDayOf = (startsOn: string, weeks: number): string =>
  toDay(utc(startsOn) + (weeks * 7 - 1) * DAY_MS);
