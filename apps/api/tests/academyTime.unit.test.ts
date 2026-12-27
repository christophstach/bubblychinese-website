import { expect, test } from "vitest";
import { instantsOf, isTimezone, lastDayOf, startOfNextDay } from "../src/academyTime";

test.each([
  ["Asia/Taipei", "2027-03-15", "2027-03-15T16:00:00Z"],
  // Clocks go forward on 28 March 2027 and back on 31 October 2027.
  ["Europe/Berlin", "2027-03-27", "2027-03-27T23:00:00Z"],
  ["Europe/Berlin", "2027-03-28", "2027-03-28T22:00:00Z"],
  ["Europe/Berlin", "2027-10-30", "2027-10-30T22:00:00Z"],
  ["Europe/Berlin", "2027-10-31", "2027-10-31T23:00:00Z"],
  ["America/New_York", "2027-03-13", "2027-03-14T05:00:00Z"],
  ["America/New_York", "2027-03-14", "2027-03-15T04:00:00Z"],
  ["Pacific/Auckland", "2026-12-31", "2026-12-31T11:00:00Z"],
  // Beirut has no midnight on 28 March 2027. The day starts at one o'clock.
  ["Asia/Beirut", "2027-03-27", "2027-03-27T22:00:00Z"],
  // So do these, west of UTC.
  ["Atlantic/Azores", "2027-03-27", "2027-03-28T01:00:00Z"],
  ["America/Havana", "2027-03-13", "2027-03-14T05:00:00Z"],
  ["America/Santiago", "2027-09-04", "2027-09-05T04:00:00Z"],
])("in %s, %s ends at %s", (timezone, day, instant) => {
  expect(new Date(startOfNextDay(day, timezone)).toISOString()).toBe(instant.replace("Z", ".000Z"));
});

test("a package of six weeks ends on the same weekday it would restart", () => {
  expect(lastDayOf("2027-01-05", 6)).toBe("2027-02-15");
  expect(lastDayOf("2028-02-01", 6)).toBe("2028-03-13");
});

test("only real timezones are accepted", () => {
  expect(["Asia/Taipei", "Mars/Base", ""].map((name) => isTimezone(name))).toEqual([
    true,
    false,
    false,
  ]);
});

test.each([
  ["2027-03-28", "02:30", []],
  ["2027-10-31", "02:30", ["2027-10-31T00:30:00Z", "2027-10-31T01:30:00Z"]],
  ["2027-06-01", "10:00", ["2027-06-01T08:00:00Z"]],
  ["2027-06-01", "24:00", ["2027-06-01T22:00:00Z"]],
])("in Berlin, %s at %s is %j", (day, time, instants) => {
  expect(instantsOf(day, time, "Europe/Berlin")).toEqual(instants.map((one) => Date.parse(one)));
});
