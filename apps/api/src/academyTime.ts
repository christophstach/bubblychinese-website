const DAY_MS = 86_400_000;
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

// How far the timezone's clocks are ahead of UTC at one moment.
function offsetAt(time: number, timezone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    hourCycle: "h23",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    second: "numeric",
  }).formatToParts(time);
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

// The first moment after a day is over. The second look corrects for a clock change nearby.
export function startOfNextDay(day: string, timezone: string): number {
  const midnight = utc(day) + DAY_MS;
  const near = midnight - offsetAt(midnight, timezone);
  return midnight - offsetAt(near, timezone);
}

export const lastDayOf = (startsOn: string, weeks: number): string =>
  toDay(utc(startsOn) + (weeks * 7 - 1) * DAY_MS);
