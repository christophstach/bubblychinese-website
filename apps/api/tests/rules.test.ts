import type { BookingRules } from "@bubblychinese/contracts";
import { expect, test } from "vitest";
import { academy } from "./academy";

const DEFAULTS: BookingRules = {
  weekly: [[], [], [], [], [], [], []],
  exceptions: [],
  noticeHours: 24,
  weeksAhead: 16,
  cutoffHours: 24,
  zoomUrl: "",
};
const day = (...hours: [string, string][]) => hours.map(([from, to]) => ({ from, to }));
const monday = (...hours: [string, string][]) => [day(...hours), [], [], [], [], [], []];

test("nobody can book until Ines sets hours, and what she saves is kept", async () => {
  const { f, ines } = await academy();
  expect(await (await ines("/admin/hours")).json()).toEqual(DEFAULTS);
  const saved: BookingRules = {
    weekly: monday(["18:00", "24:00"], ["10:00", "12:00"], ["12:00", "13:00"]),
    exceptions: [
      { day: "2027-05-01", hours: day(["09:00", "10:00"]) },
      { day: "2027-02-08", hours: [] },
    ],
    noticeHours: 0,
    weeksAhead: 52,
    cutoffHours: 168,
    zoomUrl: "https://zoom.example.test/j/1?pwd=x",
  };
  const sorted = {
    ...saved,
    weekly: monday(["10:00", "12:00"], ["12:00", "13:00"], ["18:00", "24:00"]),
    exceptions: saved.exceptions.toReversed(),
  };
  const answer = await ines("/admin/hours", "PATCH", saved);
  expect(await answer.json()).toEqual(sorted);
  expect(await (await ines("/admin/hours")).json()).toEqual(sorted);
  expect(await (await ines("/admin/academy")).json()).toMatchObject({ timezone: "Asia/Taipei" });
  expect(await f.db.prepare("SELECT action FROM audit").first("action")).toBe("booking.rules");
});

test("a whole year of the most detailed special hours fits into one request", async () => {
  const { ines } = await academy();
  const hours = Array.from({ length: 8 }, (_, index) => ({
    from: `${10 + index}:00`,
    to: `${10 + index}:30`,
  }));
  const exceptions = Array.from({ length: 366 }, (_, index) => ({
    day: new Date(Date.UTC(2028, 0, 1 + index)).toISOString().slice(0, 10),
    hours,
  }));
  const saved = { ...DEFAULTS, exceptions, zoomUrl: "https://z.test/" + "x".repeat(480) };
  const answer = await ines("/admin/hours", "PATCH", saved);
  expect(answer.status).toBe(200);
  expect(await answer.json()).toEqual(saved);
});

test.each<[string, object]>([
  ["overlapping hours", { weekly: monday(["10:00", "12:00"], ["11:00", "13:00"]) }],
  ["reversed hours", { weekly: monday(["12:00", "10:00"]) }],
  ["empty hours", { weekly: monday(["10:00", "10:00"]) }],
  ["a time that doesn't exist", { weekly: monday(["10:00", "24:05"]) }],
  ["six days", { weekly: [[], [], [], [], [], []] }],
  [
    "overlapping special hours",
    { exceptions: [{ day: "2027-02-08", hours: day(["10:00", "12:00"], ["10:00", "11:00"]) }] },
  ],
  [
    "a day listed twice",
    {
      exceptions: [
        { day: "2027-02-08", hours: [] },
        { day: "2027-02-08", hours: [] },
      ],
    },
  ],
  ["a day that doesn't exist", { exceptions: [{ day: "2027-02-30", hours: [] }] }],
  ["a Zoom link without https", { zoomUrl: "http://zoom.example.test/j/1" }],
  ["a Zoom link that is no address", { zoomUrl: "zoom" }],
  ["negative notice", { noticeHours: -1 }],
  ["too much notice", { noticeHours: 337 }],
  ["no weeks", { weeksAhead: 0 }],
  ["too many weeks", { weeksAhead: 53 }],
  ["a negative cancellation window", { cutoffHours: -1 }],
  ["a long cancellation window", { cutoffHours: 169 }],
  ["half an hour of notice", { noticeHours: 0.5 }],
])("%s is refused", async (_, change) => {
  const { ines } = await academy();
  const answer = await ines("/admin/hours", "PATCH", { ...DEFAULTS, ...change });
  expect(answer.status).toBe(400);
  expect(await (await ines("/admin/hours")).json()).toEqual(DEFAULTS);
});

test("students can neither read nor change the rules", async () => {
  const { mei } = await academy();
  expect((await mei("/admin/hours")).status).toBe(403);
  expect((await mei("/admin/hours", "PATCH", DEFAULTS)).status).toBe(403);
});
