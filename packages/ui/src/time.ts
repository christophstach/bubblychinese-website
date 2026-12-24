import { MAX_TIMES_MS, STEP_MS, type Range } from "@bubblychinese/contracts/booking";

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

// Days are written as 2027-01-12 and months as 2027-01. Moments are UTC milliseconds.
const utc = (day: string) => Date.parse(day + "T00:00:00Z");
const isoOf = (time: number) => new Date(time).toISOString();
const two = (value: number) => String(value).padStart(2, "0");

// Creating a formatter is slow, so each timezone keeps one.
const formatters = new Map<string, Intl.DateTimeFormat>();
function formatterFor(timezone: string): Intl.DateTimeFormat {
  const known = formatters.get(timezone);
  if (known) return known;
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    hourCycle: "h23",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
  });
  formatters.set(timezone, formatter);
  return formatter;
}

// How far the timezone's clocks are ahead of UTC at one moment.
function readOffset(time: number, timezone: string): number {
  const parts = formatterFor(timezone).formatToParts(time);
  const part = (type: string) => Number(parts.find((entry) => entry.type === type)?.value);
  const local = Date.UTC(
    part("year"),
    part("month") - 1,
    part("day"),
    part("hour"),
    part("minute"),
  );
  return local - time;
}

// Clocks change on quarter hours, so one answer covers the moments up to the next.
const QUARTER_MS = 15 * MINUTE_MS;
const offsets = new Map<string, number>();
function offsetAt(time: number, timezone: string): number {
  const quarter = Math.floor(time / QUARTER_MS);
  const key = quarter + " " + timezone;
  const offset = offsets.get(key) ?? readOffset(quarter * QUARTER_MS, timezone);
  offsets.set(key, offset);
  return offset;
}

// What the timezone's clocks show, written as if they showed UTC.
const shownAt = (time: number, timezone: string) => isoOf(time + offsetAt(time, timezone));

// The day a timezone's calendars show at one moment.
export const dayAt = (time: number, timezone: string): string =>
  shownAt(time, timezone).slice(0, 10);

export const monthOf = (day: string): string => day.slice(0, 7);

export function addMonths(month: string, count: number): string {
  const [year = 0, number = 0] = month.split("-").map(Number);
  return monthOf(isoOf(Date.UTC(year, number - 1 + count)));
}

export function daysOf(month: string): string[] {
  const [first, next] = [utc(month + "-01"), utc(addMonths(month, 1) + "-01")];
  return Array.from({ length: (next - first) / DAY_MS }, (_, day) =>
    isoOf(first + day * DAY_MS).slice(0, 10),
  );
}

// The first possible start on a day, even if the clocks skip its midnight.
function startOfDay(day: string, timezone: string): number {
  let [before, after] = [utc(day) - DAY_MS, utc(day) + DAY_MS];
  while (after - before > STEP_MS) {
    const middle = before + Math.floor((after - before) / (2 * STEP_MS)) * STEP_MS;
    if (dayAt(middle, timezone) < day) before = middle;
    else after = middle;
  }
  return after;
}

// The first and the last possible start in a month.
export const monthRange = (month: string, timezone: string): Range => ({
  from: startOfDay(month + "-01", timezone),
  to: startOfDay(addMonths(month, 1) + "-01", timezone) - STEP_MS,
});

// The moments at which a timezone's clocks show a time such as 10:05 on a day: one, or none or two
// if they are changed then.
export function momentsAt(day: string, clock: string, timezone: string): number[] {
  // Browsers read a date from almost anything, even from empty fields.
  const written = day + "T" + clock;
  const shown = Date.parse(written + ":00Z");
  if (Number.isNaN(shown) || isoOf(shown).slice(0, 16) !== written) return [];
  const near = [shown - DAY_MS, shown + DAY_MS].map((time) => shown - offsetAt(time, timezone));
  return [...new Set(near)]
    .filter((time) => time + offsetAt(time, timezone) === shown)
    .toSorted((a, b) => a - b);
}

// One request may cover 31 days, and a month in which the clocks go back is an hour longer.
export function requestsFor({ from, to }: Range): Range[] {
  if (to - from <= MAX_TIMES_MS) return [{ from, to }];
  const end = from + MAX_TIMES_MS;
  return [{ from, to: end }, ...requestsFor({ from: end + STEP_MS, to })];
}

// The API sends ranges of possible starts. Both ends of each are one.
export const startsIn = (ranges: readonly Range[]): number[] =>
  ranges.flatMap(({ from, to }) =>
    Array.from(
      { length: Math.floor((to - from) / STEP_MS) + 1 },
      (_, step) => from + step * STEP_MS,
    ),
  );

// Whether the clocks show the same time twice, because they were turned back in between.
function isRepeated(time: number, timezone: string): boolean {
  const offset = offsetAt(time, timezone);
  return [time - 3 * HOUR_MS, time + 3 * HOUR_MS].some((near) => {
    const other = offsetAt(near, timezone);
    return other !== offset && offsetAt(time + offset - other, timezone) === other;
  });
}

function offsetText(time: number, timezone: string): string {
  const minutes = offsetAt(time, timezone) / MINUTE_MS;
  const [hours, rest] = [Math.floor(Math.abs(minutes) / 60), Math.abs(minutes) % 60];
  return "GMT" + (minutes < 0 ? "-" : "+") + hours + (rest === 0 ? "" : ":" + two(rest));
}

export interface Hour {
  // "10", or "02 (GMT+2)" for an hour that the clocks show twice.
  label: string;
  starts: number[];
}
// The starts on one day of the timezone's calendar, by the hour its clocks show.
export function hoursOn(day: string, starts: readonly number[], timezone: string): Hour[] {
  const hours = new Map<string, number[]>();
  for (const start of starts) {
    const shown = shownAt(start, timezone);
    if (shown.slice(0, 10) === day) {
      const key = shown.slice(11, 13) + " " + offsetAt(start, timezone);
      const own = hours.get(key);
      if (own) own.push(start);
      else hours.set(key, [start]);
    }
  }
  return Array.from(hours, ([key, own]) => {
    const [hour = ""] = key.split(" ");
    const twice = own.find((start) => isRepeated(start, timezone));
    return {
      label: twice === undefined ? hour : hour + " (" + offsetText(twice, timezone) + ")",
      starts: own,
    };
  });
}

export const clockAt = (time: number, timezone: string): string =>
  shownAt(time, timezone).slice(11, 16) +
  (isRepeated(time, timezone) ? " (" + offsetText(time, timezone) + ")" : "");

const dayFormat = new Intl.DateTimeFormat("en-GB", {
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});
// Some browsers put a comma after the weekday.
export const dayText = (day: string): string => dayFormat.format(utc(day)).replace(",", "");

const monthFormat = new Intl.DateTimeFormat("en-GB", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});
export const monthText = (month: string): string => monthFormat.format(utc(month + "-01"));

// Tuesday 12 January 2027, 10:00–10:50. Say beside it which timezone that is.
export const whenText = (startsAt: number, endsAt: number, timezone: string): string =>
  momentText(startsAt, timezone) + "–" + clockAt(endsAt, timezone);

// Tuesday 12 January 2027, 10:00
export const momentText = (time: number, timezone: string): string =>
  dayText(dayAt(time, timezone)) + ", " + clockAt(time, timezone);

// The timezone of this device. Lessons need a named one, and a few devices know only an offset.
export function detectTimezone(): string {
  const { timeZone } = new Intl.DateTimeFormat().resolvedOptions();
  return /^[A-Za-z][\w+/-]+$/u.test(timeZone) ? timeZone : "UTC";
}

// Europe/Berlin is Berlin.
export const placeOf = (timezone: string): string =>
  timezone.slice(timezone.lastIndexOf("/") + 1).replaceAll("_", " ");

export const timezoneText = (timezone: string): string =>
  timezone.includes("/") ? placeOf(timezone) + " time" : timezone;

function knownTimezones(): string[] {
  try {
    return Intl.supportedValuesOf("timeZone");
  } catch {
    // Older browsers have no list.
    return [];
  }
}

export interface Region {
  region: string;
  zones: { id: string; name: string }[];
}
const OTHER = "Other";
// Every timezone the browser knows by region, and in any case the given ones.
export function timezoneChoices(...own: string[]): Region[] {
  const regions = new Map<string, Region["zones"]>();
  for (const id of new Set([...own, ...knownTimezones()])) {
    const region = id.includes("/") ? id.slice(0, id.indexOf("/")) : OTHER;
    const zones = regions.get(region) ?? [];
    zones.push({ id, name: placeOf(id) });
    regions.set(region, zones);
  }
  const rank = ({ region }: Region) => (region === OTHER ? 1 : 0);
  return Array.from(regions, ([region, zones]) => ({
    region,
    zones: zones.toSorted((a, b) => a.name.localeCompare(b.name)),
  })).toSorted((a, b) => rank(a) - rank(b) || a.region.localeCompare(b.region));
}
