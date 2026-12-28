import type {
  AcademySettings,
  AdminLesson,
  Attention,
  LessonPackage,
  Range,
  Today,
} from "@bubblychinese/contracts";
import { go } from "@bubblychinese/portal/navigation";
import { fireEvent, screen } from "@solidjs/testing-library";
import axe from "axe-core";
import { flush } from "solid-js";
import { expect, vi } from "vitest";

export const at = (iso: string) => Date.parse(iso);
export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;
// Monday, 16:00 in Taipei, where Ines teaches. Her device is in Berlin.
export const NOW = at("2027-01-04T08:00Z");
// 17:00 in Taipei and 10:00 in Berlin.
export const TUESDAY = at("2027-01-12T09:00Z");

export const lesson = (change: Partial<AdminLesson> = {}): AdminLesson => {
  const { startsAt = TUESDAY } = change;
  return {
    id: "l-1",
    kind: "lesson",
    startsAt,
    endsAt: startsAt + 50 * MINUTE,
    timezone: "Europe/Berlin",
    state: "booked",
    outcome: null,
    changing: null,
    seriesId: null,
    covered: "package",
    outstanding: false,
    freeUntil: startsAt - DAY,
    zoomUrl: "https://zoom.example.test/j/1",
    studentId: "s-lena",
    contactId: null,
    name: "Lena Vogt",
    email: "lena@example.test",
    suspended: false,
    goals: null,
    packageId: "p-1",
    paymentMethod: null,
    instructions: "",
    payment:
      change.covered === "payment"
        ? { amountCents: 4500, currency: "USD", method: "wise", receivedOn: "2027-01-04" }
        : null,
    ...change,
  };
};
export const owed = (change: Partial<AdminLesson> = {}) =>
  lesson({ covered: null, packageId: null, outstanding: true, ...change });
export const trial = (change: Partial<AdminLesson> = {}) =>
  owed({
    id: "t-1",
    kind: "trial",
    studentId: null,
    contactId: "c-tom",
    name: "Tom Weber",
    email: "tom@example.test",
    goals: "Order <b>food</b>",
    paymentMethod: "wise",
    instructions: "Wise tag: @ines-test",
    ...change,
  });
export const pack = (change: Partial<LessonPackage> = {}): LessonPackage => ({
  id: "p-1",
  reference: null,
  granted: 10,
  available: 4,
  startsOn: "2027-01-01",
  lastDay: "2027-02-14",
  expired: false,
  ...change,
});
export const entry = (change: Partial<Attention> = {}): Attention => ({
  id: "a-1",
  kind: "failed-booking",
  details: "Words of the API",
  seenAt: NOW - HOUR,
  lesson: lesson({ state: "failed", covered: null, zoomUrl: null }),
  doubts: [],
  ...change,
});
const none = { items: [], more: false };
export const today = (change: Partial<Today> = {}): Today => ({
  timezone: "Asia/Taipei",
  emailsUsedUp: false,
  zoomBroken: false,
  lessons: none,
  toMark: none,
  unpaidTrials: none,
  outstanding: none,
  suspended: none,
  expiring: none,
  attention: none,
  ...change,
});
export const shown = <T>(...items: T[]) => ({ items, more: false });
const settings: AcademySettings = { timezone: "Asia/Taipei", wise: "", paypal: "", bank: "" };

interface Sent {
  route: string;
  query: URLSearchParams;
  key: string | null;
  body: unknown;
}
type Answer = (request: Sent) => Response | Promise<Response>;
export const routes = new Map<string, Answer>();
export const requests: Sent[] = [];
export const json = (body: unknown) => () => Response.json(body);
export const status = (code: number) => () => new Response(null, { status: code });
export const warn = (...warnings: string[]) =>
  Response.json({ _tag: "Conflict", requestId: "r", warnings }, { status: 409 });
export const sentTo = (route: string) => requests.filter((request) => request.route === route);
export function sent(route: string, index = 0): Sent {
  const request = sentTo(route).at(index);
  if (!request) throw new Error("Nothing was sent to " + route);
  return request;
}

const ADMIN = "/api/v1/admin/";
export const TODAY = `GET ${ADMIN}today`;
export const ORDERS = `GET ${ADMIN}orders`;
const STUDENTS = `GET ${ADMIN}students`;
export const LESSONS = `GET ${ADMIN}lessons`;
export const LESSON = `GET ${ADMIN}lessons/l-1`;
export const TIMES = `GET ${ADMIN}times`;
export const SETTINGS = `GET ${ADMIN}academy`;
export const PACKAGES = `GET ${ADMIN}students/s-lena/packages`;
export const BOOK = `POST ${ADMIN}students/s-lena/lessons`;
export const change = (action: string, id = "l-1") => `POST ${ADMIN}lessons/${id}/${action}`;
export const resolve = (id = "a-1") => `POST ${ADMIN}attention/${id}/resolve`;

let free: Range[];
const freeIn: Answer = ({ query }) => {
  const [from, to] = [Number(query.get("from")), Number(query.get("to"))];
  return Response.json(free.filter((range) => range.to >= from && range.from <= to));
};

export function openOffice() {
  vi.stubEnv("TZ", "Europe/Berlin");
  vi.useFakeTimers({ now: NOW, shouldAdvanceTime: true });
  vi.mocked(go).mockClear();
  requests.length = 0;
  routes.clear();
  free = [{ from: TUESDAY, to: TUESDAY + HOUR - 5 * MINUTE }];
  routes.set(TIMES, freeIn);
  routes.set(SETTINGS, json(settings));
  routes.set(ORDERS, json([]));
  routes.set(TODAY, json(today()));
  routes.set(LESSON, json(lesson()));
  routes.set(LESSONS, json(none));
  routes.set(PACKAGES, json([pack()]));
  routes.set(
    STUDENTS,
    json({
      items: [
        { id: "s-ana", name: "Ana Silva", status: "active" },
        { id: "s-lena", name: "Lena Vogt", status: "active" },
        { id: "s-max", name: "Max Roth", status: "suspended" },
      ],
      total: 3,
      next: null,
    }),
  );
  vi.stubGlobal("fetch", (path: string, init?: RequestInit) => {
    const url = new URL(path, "https://admin.example.test");
    const body: unknown = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
    const request = {
      route: (init?.method ?? "GET") + " " + url.pathname,
      query: url.searchParams,
      key: new Headers(init?.headers).get("idempotency-key"),
      body,
    };
    requests.push(request);
    return Promise.resolve((routes.get(request.route) ?? status(500))(request));
  });
}
export function closeOffice() {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
}

export const press = async (name: string | RegExp) => {
  fireEvent.click(await screen.findByRole("button", { name }));
  flush();
};
export const pick = async (name: string | RegExp) => {
  fireEvent.click(await screen.findByRole("radio", { name }));
  flush();
};
export const type = (label: string | RegExp, value: string) => {
  fireEvent.input(screen.getByLabelText(label), { target: { value } });
  flush();
};
// Common times are listed. The timeline has all others.
export const pickStart = async (start: string) => {
  const listed = await screen.findAllByRole("radio", { name: /^\d\d:\d\d/u });
  const isListed = listed.some((radio) => radio.getAttribute("aria-label")?.startsWith(start));
  if (isListed) {
    await pick(start);
    return;
  }
  if (!screen.queryByRole("slider")) await press("Show more times");
  const slider = screen.getByRole("slider");
  fireEvent.keyDown(slider, { key: "PageDown" });
  for (let steps = 0; steps < 300; steps += 1) {
    if (slider.getAttribute("aria-valuetext") === start) return;
    fireEvent.keyDown(slider, { key: steps < 50 ? "PageDown" : "ArrowRight" });
    flush();
  }
  throw new Error("No start at " + start);
};
export const chooseTime = async (start = "17:00") => {
  await pick("Tuesday 12 January 2027");
  await pickStart(start);
};
export const enterTime = async (day: string, clock: string) => {
  await pick(/Enter another time/u);
  type("Date", day);
  type("Start", clock);
};
export const later = async (ms: number) => {
  await vi.advanceTimersByTimeAsync(ms);
  flush();
};
export const returnToTab = async () => {
  fireEvent(window, new Event("focus"));
  await later(20);
};
export async function expectAccessible(container: Element) {
  const { violations } = await axe.run(container, {
    rules: { "color-contrast": { enabled: false }, region: { enabled: false } },
  });
  expect(violations.map(({ id }) => id)).toEqual([]);
}
export const clipboard = () => {
  const copied: string[] = [];
  const writeText = (text: string) => {
    copied.push(text);
    return Promise.resolve();
  };
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
  return copied;
};
