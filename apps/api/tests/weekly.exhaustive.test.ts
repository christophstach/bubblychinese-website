import { expect, test } from "vitest";
import { expandWeekly } from "../src/weekly";
import { rule } from "./weeklyRule";

// Every moment at which a clock in this timezone shows the time, found by trying each offset.
function shownAt(day: string, time: string, clock: Intl.DateTimeFormat): number[] {
  const local = Date.parse(day + "T" + time + "Z");
  const found: number[] = [];
  for (let offset = -14 * 60; offset <= 14 * 60; offset += 15) {
    const moment = local + offset * 60_000;
    if (clock.format(moment) === day + " " + time) found.push(moment);
  }
  return found;
}

test.each([
  "Europe/Berlin",
  "America/New_York",
  "America/St_Johns",
  "America/Sao_Paulo",
  "America/Havana",
  "Africa/Cairo",
  "Africa/Casablanca",
  "Asia/Beirut",
  "Asia/Kathmandu",
  "Asia/Taipei",
  "Australia/Lord_Howe",
  "Pacific/Apia",
  "Pacific/Chatham",
  "UTC",
])("dates in %s are where its clocks show the time", (timezone) => {
  const clock = new Intl.DateTimeFormat("sv-SE", {
    timeZone: timezone,
    dateStyle: "short",
    timeStyle: "short",
  });
  let checked = 0;
  // The second half of each rule lies behind the clock changes of spring and autumn.
  for (const firstDay of ["2027-02-01", "2027-03-14", "2027-08-29", "2027-10-01"])
    for (const time of ["00:00", "00:30", "01:45", "02:00", "02:30", "03:05", "10:00", "23:30"]) {
      const weekly = rule({ weekdays: [1, 4, 5, 6, 7], time, firstDay, end: { count: 24 } });
      for (const { day, instants } of expandWeekly(weekly, timezone)) {
        checked += 1;
        expect([day, time, instants]).toEqual([day, time, shownAt(day, time, clock)]);
      }
    }
  expect(checked).toBe(4 * 8 * 24);
});
