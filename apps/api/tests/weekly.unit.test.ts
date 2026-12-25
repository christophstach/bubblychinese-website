import type { Weekly } from "@bubblychinese/contracts";
import { expect, test } from "vitest";
import { expandWeekly } from "../src/weekly";
import { rule } from "./weeklyRule";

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

const refused = (change: Partial<Weekly>, timezone = "Asia/Taipei") => {
  expect(() => expandWeekly(rule(change), timezone)).toThrow("Validation");
};

test("a rule without a date, with more than 24, or in no timezone is refused", () => {
  refused({ end: { lastDay: "2027-03-15" } });
  refused({ firstDay: "2027-03-17", end: { lastDay: "2027-03-22" } });
  // The 24th Tuesday is 24 August.
  expect(expandWeekly(rule({ end: { lastDay: "2027-08-30" } }), "Asia/Taipei")).toHaveLength(24);
  refused({ end: { lastDay: "2027-08-31" } });
  refused({ end: { lastDay: "2099-12-31" } });
  refused({}, "Europe/Atlantis");
});
