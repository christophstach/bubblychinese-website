import type { LessonPackage } from "@bubblychinese/contracts";
import { forgetAnswers } from "@bubblychinese/portal-ui";
import { render, screen } from "@solidjs/testing-library";
import axe from "axe-core";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { ExpiryNotice } from "../src/components/ExpiryNotice";

const PACKAGES = "/api/v1/member/packages";
const TERMS = "/api/v1/member/terms";
const pack = (change: Partial<LessonPackage> = {}): LessonPackage => ({
  id: "p-1",
  reference: null,
  granted: 10,
  available: 3,
  startsOn: "2026-10-01",
  lastDay: "2027-01-18",
  expired: false,
  ...change,
});
const routes = new Map<string, unknown>();
const fetched = vi.fn<(path: string) => void>();

beforeEach(() => {
  vi.stubEnv("TZ", "Europe/Berlin");
  // Monday 4 January, 09:00 in Berlin and 16:00 in Taipei.
  vi.useFakeTimers({ now: Date.parse("2027-01-04T08:00Z"), shouldAdvanceTime: true });
  fetched.mockClear();
  routes.clear();
  setFirstStart("2027-01-05T08:00Z");
  vi.stubGlobal("fetch", (path: string) => {
    fetched(path);
    const body = routes.get(path);
    return Promise.resolve(
      body === undefined ? new Response(null, { status: 500 }) : Response.json(body),
    );
  });
});
afterEach(() => {
  forgetAnswers();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const show = (...packages: LessonPackage[]) => {
  routes.set(PACKAGES, packages);
  return render(() => <ExpiryNotice />);
};
const setFirstStart = (time: string) =>
  routes.set(TERMS, {
    needsPackage: true,
    timezone: "Asia/Taipei",
    firstStart: Date.parse(time),
    lastStart: 0,
  });
const LATE = "It’s too late to book online, so ask Ines for a time.";
const settle = () => vi.advanceTimersByTimeAsync(50);

test("lessons that expire in exactly 14 days are announced with a way to book", async () => {
  const { container } = show(pack());
  expect(await screen.findByText("3 lessons expire on 18 January 2027.")).toBeVisible();
  expect(screen.getByRole("link", { name: "Find a time" })).toHaveAttribute("href", "/book");
  const { violations } = await axe.run(container, {
    rules: { "color-contrast": { enabled: false }, region: { enabled: false } },
  });
  expect(violations.map(({ id }) => id)).toEqual([]);
});

test("a single lesson and the last day itself are announced too", async () => {
  setFirstStart("2027-01-04T08:00Z");
  show(pack({ available: 1, lastDay: "2027-01-04" }));
  expect(await screen.findByText("1 lesson expires on 4 January 2027.")).toBeVisible();
  expect(screen.getByRole("link", { name: "Find a time" })).toBeVisible();
});

test("whoever can no longer book in time is sent to Ines instead of the calendar", async () => {
  show(pack({ available: 1, lastDay: "2027-01-04" }));
  expect(await screen.findByText("1 lesson expires on 4 January 2027. " + LATE)).toBeVisible();
  expect(screen.queryByRole("link")).toBeNull();
});

test("the first possible time counts on the day it has where Ines teaches", async () => {
  // Still 5 January in Berlin, but 6 January in Taipei.
  setFirstStart("2027-01-05T17:00Z");
  show(pack({ lastDay: "2027-01-05" }), pack({ id: "p-2", lastDay: "2027-01-06" }));
  expect(await screen.findByText("3 lessons expire on 5 January 2027. " + LATE)).toBeVisible();
  // The other package can still be used.
  expect(screen.getByText("3 lessons expire on 6 January 2027.")).toBeVisible();
  expect(screen.getByRole("link", { name: "Find a time" })).toBeVisible();
});

test("several packages come in the order they expire, with one link", async () => {
  show(
    pack({ id: "c", available: 4, lastDay: "2027-01-15" }),
    pack({ id: "b", available: 1, lastDay: "2027-01-10" }),
    pack({ id: "a", available: 2, lastDay: "2027-01-15" }),
  );
  await screen.findByRole("link");
  const texts = screen.getAllByText(/expires? on/u).map(({ textContent }) => textContent);
  expect(texts).toEqual([
    "1 lesson expires on 10 January 2027.",
    "6 lessons expire on 15 January 2027.",
  ]);
  expect(screen.getAllByRole("link")).toHaveLength(1);
});

test.each<[string, Partial<LessonPackage>]>([
  ["15 days are left", { lastDay: "2027-01-19" }],
  ["no lesson is left", { available: 0 }],
  ["the package has expired", { lastDay: "2027-01-03", expired: true }],
])("nothing is announced when %s", async (_, change) => {
  const { container } = show(pack(change));
  await settle();
  expect(fetched).toHaveBeenCalledTimes(2);
  expect(container).toHaveTextContent(/^$/u);
});

test("the days are counted where Ines teaches", async () => {
  // Still 4 January in Berlin, but 5 January in Taipei.
  vi.setSystemTime(Date.parse("2027-01-04T17:00Z"));
  show(pack({ lastDay: "2027-01-19" }));
  expect(await screen.findByText("3 lessons expire on 19 January 2027.")).toBeVisible();
});

test("without the timezone, the device's day has to do", async () => {
  routes.delete(TERMS);
  show(pack());
  expect(await screen.findByText("3 lessons expire on 18 January 2027.")).toBeVisible();
});
