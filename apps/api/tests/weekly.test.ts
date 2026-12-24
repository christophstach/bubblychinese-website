import type { Weekly } from "@bubblychinese/contracts";
import { expect, test } from "vitest";
import { expandWeekly } from "../src/weekly";

const rule = (change: Partial<Weekly> = {}): Weekly => ({
  weekdays: [2],
  time: "10:00",
  firstDay: "2027-03-16",
  end: { count: 4 },
  ...change,
});
const read = (weekly: Weekly, timezone: string) =>
  expandWeekly(weekly, timezone).map(({ day, instants }) =>
    [day].concat(instants.map((time) => new Date(time).toISOString().slice(0, 16) + "Z")),
  );

test("a weekly time stays the same on the student's clock when the clocks change", () => {
  expect(read(rule(), "Europe/Berlin")).toEqual([
    ["2027-03-16", "2027-03-16T09:00Z"],
    ["2027-03-23", "2027-03-23T09:00Z"],
    ["2027-03-30", "2027-03-30T08:00Z"],
    ["2027-04-06", "2027-04-06T08:00Z"],
  ]);
});

test("a time the clocks skip has no start, and one they show twice has two", () => {
  const sunday = { weekdays: [7], time: "02:30", end: { count: 2 } };
  expect(read(rule({ ...sunday, firstDay: "2027-03-28" }), "Europe/Berlin")).toEqual([
    ["2027-03-28"],
    ["2027-04-04", "2027-04-04T00:30Z"],
  ]);
  expect(read(rule({ ...sunday, firstDay: "2027-10-31" }), "Europe/Berlin")).toEqual([
    ["2027-10-31", "2027-10-31T00:30Z", "2027-10-31T01:30Z"],
    ["2027-11-07", "2027-11-07T01:30Z"],
  ]);
});

const days = (change: Partial<Weekly>) =>
  expandWeekly(rule(change), "Asia/Taipei").map(({ day }) => day);

test("a rule ends with its last date or its last day, and begins on the first weekday", () => {
  expect(days({ weekdays: [4, 2], end: { count: 5 } })).toEqual([
    "2027-03-16",
    "2027-03-18",
    "2027-03-23",
    "2027-03-25",
    "2027-03-30",
  ]);
  expect(days({ firstDay: "2027-03-17", end: { lastDay: "2027-03-30" } })).toEqual([
    "2027-03-23",
    "2027-03-30",
  ]);
  expect(days({ end: { count: 24 } })).toHaveLength(24);
});

test("a rule without a date, with more than 24, or in no timezone is refused", () => {
  const refused = (change: Partial<Weekly>, timezone = "Asia/Taipei") => {
    expect(() => expandWeekly(rule(change), timezone)).toThrow("Validation");
  };
  refused({ end: { lastDay: "2027-03-15" } });
  refused({ firstDay: "2027-03-17", end: { lastDay: "2027-03-22" } });
  // The 24th Tuesday is 24 August.
  expect(expandWeekly(rule({ end: { lastDay: "2027-08-30" } }), "Asia/Taipei")).toHaveLength(24);
  refused({ end: { lastDay: "2027-08-31" } });
  refused({ end: { lastDay: "2099-12-31" } });
  refused({}, "Europe/Atlantis");
});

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
