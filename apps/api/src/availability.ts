import type { BookingRules } from "@bubblychinese/contracts";
import { GAP_MS, STEP_MS, type Range } from "@bubblychinese/contracts/booking";
import { spanOf } from "./academyTime";

const DAY_MS = 86_400_000;

// Sorted, with ranges that touch or overlap made into one.
function joined(ranges: readonly Range[]): Range[] {
  const result: Range[] = [];
  for (const { from, to } of ranges.toSorted((a, b) => a.from - b.from)) {
    const last = result.at(-1);
    if (last && from <= last.to) last.to = Math.max(last.to, to);
    else result.push({ from, to });
  }
  return result;
}

// The teaching hours within a range, as moments.
export function openHours(rules: BookingRules, timezone: string, range: Range): Range[] {
  const spans: Range[] = [];
  // A day's hours lie less than a day away from the same date in UTC.
  const first = Math.floor(range.from / DAY_MS - 1) * DAY_MS;
  for (let time = first; time <= range.to + DAY_MS; time += DAY_MS) {
    const day = new Date(time).toISOString().slice(0, 10);
    const weekday = (new Date(time).getUTCDay() + 6) % 7;
    const exception = rules.exceptions.find((each) => each.day === day);
    for (const { from, to } of exception?.hours ?? rules.weekly[weekday] ?? []) {
      const span = spanOf(day, from, to, timezone);
      const cut = { from: Math.max(span.from, range.from), to: Math.min(span.to, range.to) };
      if (cut.from < cut.to) spans.push(cut);
    }
  }
  return joined(spans);
}

// When a lesson of this length can start: it lies within the open hours and keeps the gap to
// everything busy. Both ends of a returned range are possible starts.
export function possibleStarts(
  open: readonly Range[],
  busy: readonly Range[],
  minutes: number,
): Range[] {
  const length = minutes * 60_000;
  // Starts strictly inside one of these would come too close to something busy.
  const blocked = busy
    .map(({ from, to }) => ({ from: from - length - GAP_MS, to: to + GAP_MS }))
    .toSorted((a, b) => a.from - b.from);
  const starts: Range[] = [];
  for (const hours of joined(open)) {
    const latest = hours.to - length;
    let earliest = hours.from;
    const offer = (until: number) => {
      const from = Math.ceil(earliest / STEP_MS) * STEP_MS;
      const to = Math.floor(Math.min(until, latest) / STEP_MS) * STEP_MS;
      if (from <= to) starts.push({ from, to });
    };
    for (const taken of blocked) {
      if (taken.from >= earliest) offer(taken.from);
      earliest = Math.max(earliest, taken.to);
    }
    offer(latest);
  }
  return starts;
}
