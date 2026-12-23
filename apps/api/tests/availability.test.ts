import type { BookingRules } from "@bubblychinese/contracts";
import { expect, test } from "vitest";
import { openHours, possibleStarts } from "../src/availability";

const at = (time: string) => Date.parse("2027-01-04T" + time + ":00Z");
const range = (from: string, to: string) => ({ from: at(from), to: at(to) });
const morning = [range("10:00", "12:00")];

test.each([
  ["nothing busy", [], [range("10:00", "11:10")]],
  ["busy at the start", [range("10:00", "10:50")], [range("11:05", "11:10")]],
  ["busy after the hours", [range("12:00", "13:00")], [range("10:00", "10:55")]],
  // Ending exactly at the gap leaves the last start before it and the first one after.
  ["busy in the middle", [range("11:05", "11:10")], [range("10:00", "10:00")]],
  ["busy far away", [range("08:00", "09:00"), range("13:00", "14:00")], [range("10:00", "11:10")]],
  ["busy all morning", [range("09:00", "13:00")], []],
])("with %s, the starts for 50 minutes follow", (_, busy, starts) => {
  expect(possibleStarts(morning, busy, 50)).toEqual(starts);
});

test("busy ranges that touch or overlap never double the gap", () => {
  const open = [range("08:00", "14:00")];
  const whole = possibleStarts(open, [range("10:00", "11:00")], 50);
  expect(whole).toEqual([range("08:00", "08:55"), range("11:15", "13:10")]);
  for (const busy of [
    [range("10:30", "11:00"), range("10:00", "10:30")],
    [range("10:20", "11:00"), range("10:00", "10:40")],
  ])
    expect(possibleStarts(open, busy, 50)).toEqual(whole);
});

test("a gap that fits exactly leaves one start", () => {
  const busy = [range("11:05", "11:30"), range("09:00", "09:45")];
  expect(possibleStarts([range("09:00", "13:00")], busy, 50)).toEqual([
    range("10:00", "10:00"),
    range("11:45", "12:10"),
  ]);
});

test("open ranges are joined and starts fall on five-minute steps", () => {
  const open = [range("11:00", "12:02"), range("10:01", "11:00")];
  expect(possibleStarts(open, [], 50)).toEqual([range("10:05", "11:10")]);
  expect(possibleStarts([range("10:01", "10:54")], [], 50)).toEqual([]);
});

const rules = (changes: Partial<BookingRules> = {}): BookingRules => ({
  weekly: [[], [], [], [], [], [], []],
  exceptions: [],
  noticeHours: 24,
  weeksAhead: 16,
  cutoffHours: 24,
  zoomUrl: "",
  ...changes,
});
// Monday first.
const week = (days: Record<number, [string, string][]>) =>
  Array.from({ length: 7 }, (_, day) => (days[day] ?? []).map(([from, to]) => ({ from, to })));
const instants = (from: string, to: string) => ({ from: Date.parse(from), to: Date.parse(to) });
const january = instants("2027-01-01T00:00Z", "2027-02-01T00:00Z");

test("hours past midnight join, so a lesson can run across it", () => {
  const weekly = week({ 0: [["22:00", "24:00"]], 1: [["00:00", "02:00"]] });
  const oneNight = instants("2027-01-04T00:00Z", "2027-01-06T00:00Z");
  const open = openHours(rules({ weekly }), "Asia/Taipei", oneNight);
  expect(open).toEqual([instants("2027-01-04T14:00Z", "2027-01-04T18:00Z")]);
  // 23:30 in Taipei.
  const late = Date.parse("2027-01-04T15:30Z");
  expect(possibleStarts(open, [], 50).some(({ from, to }) => from <= late && late <= to)).toBe(
    true,
  );
});

test("a day off removes that day only, and special hours replace the weekly ones", () => {
  const weekly = week({ 0: [["10:00", "12:00"]] });
  const exceptions = [
    { day: "2027-01-11", hours: [] },
    { day: "2027-01-18", hours: [{ from: "15:00", to: "16:00" }] },
    // A Tuesday without weekly hours.
    { day: "2027-01-19", hours: [{ from: "09:00", to: "10:00" }] },
  ];
  expect(openHours(rules({ weekly, exceptions }), "UTC", january)).toEqual([
    instants("2027-01-04T10:00Z", "2027-01-04T12:00Z"),
    instants("2027-01-18T15:00Z", "2027-01-18T16:00Z"),
    instants("2027-01-19T09:00Z", "2027-01-19T10:00Z"),
    instants("2027-01-25T10:00Z", "2027-01-25T12:00Z"),
  ]);
});

test("hours are cut to the requested range", () => {
  const weekly = week({ 0: [["10:00", "12:00"]] });
  const asked = instants("2027-01-04T11:00Z", "2027-01-11T10:30Z");
  expect(openHours(rules({ weekly }), "UTC", asked)).toEqual([
    instants("2027-01-04T11:00Z", "2027-01-04T12:00Z"),
    instants("2027-01-11T10:00Z", "2027-01-11T10:30Z"),
  ]);
});

test("hours far from UTC belong to their own day", () => {
  const weekly = week({ 0: [["00:00", "01:00"]] });
  const monday = instants("2027-01-03T10:00Z", "2027-01-03T12:00Z");
  expect(openHours(rules({ weekly }), "Pacific/Kiritimati", monday)).toEqual([
    instants("2027-01-03T10:00Z", "2027-01-03T11:00Z"),
  ]);
});

// Clocks in Berlin go forward on Sunday 28 March 2027 and back on Sunday 31 October 2027.
const spring = instants("2027-03-27T12:00Z", "2027-03-28T12:00Z");
const autumn = instants("2027-10-30T12:00Z", "2027-10-31T12:00Z");
test.each([
  [spring, "00:00", "04:00", ["2027-03-27T23:00Z", "2027-03-28T02:00Z"]],
  [spring, "02:30", "04:00", ["2027-03-28T01:00Z", "2027-03-28T02:00Z"]],
  [spring, "01:00", "02:30", ["2027-03-28T00:00Z", "2027-03-28T01:00Z"]],
  [spring, "02:00", "03:00", null],
  [autumn, "00:00", "04:00", ["2027-10-30T22:00Z", "2027-10-31T03:00Z"]],
  [autumn, "02:00", "03:00", ["2027-10-31T00:00Z", "2027-10-31T02:00Z"]],
  [autumn, "01:00", "02:30", ["2027-10-30T23:00Z", "2027-10-31T01:30Z"]],
] as const)("at a clock change %#, %s to %s stays in order", (night, from, to, expected) => {
  const weekly = week({ 6: [[from, to]] });
  expect(openHours(rules({ weekly }), "Europe/Berlin", night)).toEqual(
    expected ? [instants(expected[0], expected[1])] : [],
  );
});

test("hours split inside the skipped hour still join", () => {
  const weekly = week({
    6: [
      ["00:00", "02:30"],
      ["02:30", "04:00"],
    ],
  });
  expect(openHours(rules({ weekly }), "Europe/Berlin", spring)).toEqual([
    instants("2027-03-27T23:00Z", "2027-03-28T02:00Z"),
  ]);
});
