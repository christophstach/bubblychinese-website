import {
  addMonths,
  clockAt,
  commonStarts,
  dayAt,
  detectTimezone,
  momentsAt,
  monthRange,
  placeOf,
  requestsFor,
  runsOf,
  startsIn,
  timezoneChoices,
  whenText,
} from "@bubblychinese/ui";
import { MAX_TIMES_MS, STEP_MS } from "@bubblychinese/contracts/booking";
import { afterEach, describe, expect, it, vi } from "vitest";

const at = (iso: string) => Date.parse(iso);
const HOUR = 3_600_000;
afterEach(() => vi.restoreAllMocks());

const detect = (timeZone: string) =>
  vi
    .spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions")
    .mockReturnValue({ ...new Intl.DateTimeFormat("en").resolvedOptions(), timeZone });

describe("possible starts", () => {
  it("cuts ranges into five-minute steps, both ends included", () => {
    const from = at("2027-01-12T09:00Z");
    expect(startsIn([{ from, to: from + 10 * 60_000 }])).toEqual([
      from,
      from + STEP_MS,
      from + 2 * STEP_MS,
    ]);
    expect(startsIn([{ from, to: from }])).toEqual([from]);
    expect(startsIn([])).toEqual([]);
  });

  it("groups them by hour on the student's day, not the teacher's", () => {
    // Tuesday morning in Taipei is Monday evening in New York.
    const starts = startsIn([{ from: at("2027-01-12T00:50Z"), to: at("2027-01-12T01:05Z") }]);
    expect(new Set(starts.map((start) => dayAt(start, "Asia/Taipei")))).toEqual(
      new Set(["2027-01-12"]),
    );
    expect(clockAt(starts[0] ?? 0, "America/New_York")).toMatch(/^19:/u);
  });

  it("splits one range over the days it spans", () => {
    const starts = startsIn([{ from: at("2027-01-11T22:55Z"), to: at("2027-01-11T23:00Z") }]);
    expect(starts.map((start) => dayAt(start, "Europe/Berlin"))).toEqual([
      "2027-01-11",
      "2027-01-12",
    ]);
  });

  it("tells the two hours apart when the clocks go back", () => {
    expect(clockAt(at("2027-10-31T00:30Z"), "Europe/Berlin")).toBe("02:30 (GMT+2)");
    expect(clockAt(at("2027-10-31T01:30Z"), "Europe/Berlin")).toBe("02:30 (GMT+1)");
    expect(clockAt(at("2027-10-31T02:30Z"), "Europe/Berlin")).toBe("03:30");
  });

  it("copes with a change of half an hour", () => {
    // Lord Howe repeats only 01:30 to 02:00.
    const clocks = ["14:00", "14:30", "15:00", "15:30"].map((time) =>
      clockAt(at("2027-04-03T" + time + "Z"), "Australia/Lord_Howe"),
    );
    expect(clocks).toEqual(["01:00", "01:30 (GMT+11)", "01:30 (GMT+10:30)", "02:00"]);
  });

  it("skips the hour that the clocks skip", () => {
    const starts = startsIn([{ from: at("2027-03-28T00:55Z"), to: at("2027-03-28T01:00Z") }]);
    expect(starts.map((start) => clockAt(start, "Europe/Berlin"))).toEqual(["01:55", "03:00"]);
  });
});

const commonClocks = (ranges: Parameters<typeof startsIn>[0], timezone: string) => {
  const starts = startsIn(ranges);
  return commonStarts(starts, runsOf(starts), timezone).map((start) => clockAt(start, timezone));
};

describe("common starts", () => {
  it("are full and half hours and the beginning of each free stretch", () => {
    expect(
      commonClocks(
        [
          { from: at("2027-01-12T09:05Z"), to: at("2027-01-12T10:10Z") },
          { from: at("2027-01-12T13:00Z"), to: at("2027-01-12T13:55Z") },
        ],
        "Europe/Berlin",
      ),
    ).toEqual(["10:05", "10:30", "11:00", "14:00", "14:30"]);
  });

  it("follow the visitor's clock where it differs by a quarter of an hour", () => {
    // Kathmandu is 5:45 ahead.
    expect(
      commonClocks(
        [{ from: at("2027-01-12T09:00Z"), to: at("2027-01-12T10:00Z") }],
        "Asia/Kathmandu",
      ),
    ).toEqual(["14:45", "15:00", "15:30"]);
  });

  it("keep both halves of a repeated hour", () => {
    expect(
      commonClocks(
        [{ from: at("2027-10-31T00:00Z"), to: at("2027-10-31T01:30Z") }],
        "Europe/Berlin",
      ),
    ).toEqual(["02:00 (GMT+2)", "02:30 (GMT+2)", "02:00 (GMT+1)", "02:30 (GMT+1)"]);
  });

  it("joins stretches in any order", () => {
    const [first, second] = [at("2027-01-12T09:00Z"), at("2027-01-12T09:05Z")];
    expect(runsOf([second, first])).toEqual([{ from: first, to: second }]);
  });
});

describe("months", () => {
  it("covers exactly the local month", () => {
    expect(monthRange("2027-01", "Europe/Berlin")).toEqual({
      from: at("2026-12-31T23:00Z"),
      to: at("2027-01-31T22:55Z"),
    });
    expect(monthRange("2027-10", "Europe/Berlin")).toEqual({
      from: at("2027-09-30T22:00Z"),
      to: at("2027-10-31T22:55Z"),
    });
  });

  it("starts a day whose midnight the clocks skip at its first moment", () => {
    // Clocks in Beirut go from 00:00 to 01:00 on 28 March 2027.
    const { to } = monthRange("2027-03", "Asia/Beirut");
    expect(dayAt(to, "Asia/Beirut")).toBe("2027-03-31");
    const first = monthRange("2027-08", "Asia/Beirut").from;
    expect([dayAt(first, "Asia/Beirut"), dayAt(first - 1, "Asia/Beirut")]).toEqual([
      "2027-08-01",
      "2027-07-31",
    ]);
  });

  it("asks twice for a month that is longer than one request may be", () => {
    const october = monthRange("2027-10", "Europe/Berlin");
    expect(october.to - october.from).toBeGreaterThan(MAX_TIMES_MS);
    const [first, second, ...others] = requestsFor(october);
    expect(others).toEqual([]);
    expect(first).toEqual({ from: october.from, to: october.from + MAX_TIMES_MS });
    // No start is asked for twice and none is left out.
    expect(second).toEqual({ from: october.from + MAX_TIMES_MS + STEP_MS, to: october.to });
    const january = monthRange("2027-01", "Europe/Berlin");
    expect(requestsFor(january)).toEqual([january]);
  });

  it("counts months across a year", () => {
    expect([addMonths("2026-12", 1), addMonths("2027-01", -1)]).toEqual(["2027-01", "2026-12"]);
  });
});

const all = (detected: string) =>
  timezoneChoices(detected).flatMap(({ zones }) => zones.map(({ id }) => id));
describe("timezones", () => {
  it("offers the detected timezone even if the browser's list lacks it", () => {
    vi.spyOn(Intl, "supportedValuesOf").mockReturnValue(["Asia/Taipei", "Europe/Berlin"]);
    expect(all("Asia/Kolkata")).toEqual(["Asia/Kolkata", "Asia/Taipei", "Europe/Berlin"]);
    expect(all("Asia/Taipei")).toEqual(["Asia/Taipei", "Europe/Berlin"]);
    expect(timezoneChoices("UTC").at(-1)).toEqual({
      region: "Other",
      zones: [{ id: "UTC", name: "UTC" }],
    });
  });

  it("still offers the detected one if the browser has no list", () => {
    vi.spyOn(Intl, "supportedValuesOf").mockImplementation(() => {
      throw new TypeError("not a function");
    });
    expect(all("Europe/Berlin")).toEqual(["Europe/Berlin"]);
  });

  it("detects a named timezone and falls back to UTC", () => {
    detect("America/New_York");
    expect(detectTimezone()).toBe("America/New_York");
    // The API and Google don't know offsets.
    detect("+01:00");
    expect(detectTimezone()).toBe("UTC");
  });

  it("names them as people would", () => {
    expect(placeOf("Europe/Berlin")).toBe("Berlin");
    expect(placeOf("America/Argentina/Buenos_Aires")).toBe("Buenos Aires");
    expect(placeOf("UTC")).toBe("UTC");
  });
});

it("writes a lesson's day and time", () => {
  const start = at("2027-01-12T09:00Z");
  expect(whenText(start, start + 50 * 60_000, "Europe/Berlin")).toBe(
    "Tuesday 12 January 2027, 10:00–10:50",
  );
  expect(whenText(start + 13 * HOUR + 30 * 60_000, start + 14.5 * HOUR, "Europe/Berlin")).toBe(
    "Tuesday 12 January 2027, 23:30–00:30",
  );
});

it.each([
  ["2027-01-12", "10:05", "Asia/Taipei", ["2027-01-12T02:05Z"]],
  ["2027-01-12", "00:00", "America/New_York", ["2027-01-12T05:00Z"]],
  // The clocks jump from 02:00 to 03:00, and later show 02:30 twice.
  ["2027-03-28", "02:30", "Europe/Berlin", []],
  ["2027-03-28", "03:00", "Europe/Berlin", ["2027-03-28T01:00Z"]],
  ["2027-10-31", "02:30", "Europe/Berlin", ["2027-10-31T00:30Z", "2027-10-31T01:30Z"]],
  ["2027-10-31", "03:00", "Europe/Berlin", ["2027-10-31T02:00Z"]],
  ["", "10:00", "UTC", []],
  ["2027-01-12", "", "UTC", []],
])("%s %s in %s happens at %j", (day, clock, timezone, moments) => {
  expect(momentsAt(day, clock, timezone)).toEqual(moments.map((moment) => Date.parse(moment)));
});

it.each([
  ["", ""],
  ["2027-01-12", ""],
  ["", "10:00"],
  ["2027-02-31", "10:00"],
])("day “%s” with time “%s” is no moment", (day, clock) => {
  expect(momentsAt(day, clock, "Asia/Taipei")).toEqual([]);
});
