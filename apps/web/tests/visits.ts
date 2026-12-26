import type { GuestBooking, Range } from "@bubblychinese/contracts";
import { MAX_TIMES_MS } from "@bubblychinese/contracts/booking";
import { fireEvent, screen } from "@solidjs/testing-library";
import { flush } from "solid-js";
import { afterEach, beforeEach, vi } from "vitest";

export const at = (iso: string) => Date.parse(iso);
export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
// Monday morning in Berlin.
export const NOW = at("2027-01-04T08:00Z");
export const TUESDAY = at("2027-01-12T09:00Z");
export const TOKEN = "3f1c-1." + "a".repeat(43);
export const OTHER = "9b2d-2." + "b".repeat(43);

export const booking = (change: Partial<GuestBooking> = {}): GuestBooking => {
  const { startsAt = TUESDAY, kind = "call" } = change;
  return {
    kind,
    startsAt,
    endsAt: startsAt + (kind === "call" ? 30 : 50) * MINUTE,
    timezone: "Europe/Berlin",
    state: "booked",
    changing: null,
    freeUntil: startsAt - 24 * HOUR,
    payment: kind === "call" ? null : "open",
    usedUp: false,
    ...change,
  };
};

interface Sent {
  route: string;
  // Everything after the path.
  search: string;
  key: string | null;
  body: unknown;
}
type Answer = (request: Sent) => Response | Promise<Response>;
export const routes = new Map<string, Answer>();
export const requests: Sent[] = [];
export const json = (body: unknown) => () => Response.json(body);
export const status = (code: number) => () => new Response(null, { status: code });
export const lost = () => Promise.reject(new Error("offline"));
export const sentTo = (route: string) => requests.filter((request) => request.route === route);

export const TERMS = "GET /api/v1/guest/terms";
export const TIMES = "GET /api/v1/guest/times";
export const BOOK = "POST /api/v1/guest/bookings";
export const SHOW = "POST /api/v1/guest/booking";
export const MOVE_TIMES = "POST /api/v1/guest/booking/times";
export const MOVE = "POST /api/v1/guest/booking/move";
export const CANCEL = "POST /api/v1/guest/booking/cancel";

export const calendar: { free: Range[] } = { free: [] };
const isRange = (value: unknown): value is Range =>
  typeof value === "object" &&
  value !== null &&
  "from" in value &&
  "to" in value &&
  typeof value.from === "number" &&
  typeof value.to === "number";
// Like the API: only what lies in the range that was asked for.
const freeIn: Answer = ({ search, body }) => {
  const query = new URLSearchParams(search);
  const sent = isRange(body) ? body : undefined;
  const from = sent?.from ?? Number(query.get("from"));
  const to = sent?.to ?? Number(query.get("to"));
  if (to - from > MAX_TIMES_MS) return new Response(null, { status: 400 });
  return Response.json(
    calendar.free
      .map((entry) => ({ from: Math.max(entry.from, from), to: Math.min(entry.to, to) }))
      .filter((entry) => entry.from <= entry.to),
  );
};

// Answers like the API, with a fixed time and timezone.
export function useVisits() {
  beforeEach(() => {
    vi.stubEnv("TZ", "Europe/Berlin");
    vi.useFakeTimers({ now: NOW, shouldAdvanceTime: true });
    requests.length = 0;
    routes.clear();
    calendar.free = [
      { from: TUESDAY, to: TUESDAY + HOUR },
      { from: at("2027-01-14T09:00Z"), to: at("2027-01-14T09:55Z") },
    ];
    routes.set(TERMS, json({ lastStart: NOW + 56 * 24 * HOUR, cutoffHours: 24 }));
    routes.set(TIMES, freeIn);
    routes.set(MOVE_TIMES, freeIn);
    routes.set(SHOW, json(booking()));
    vi.stubGlobal("fetch", (path: string, init?: RequestInit) => {
      const url = new URL(path, "https://bubblychinese.academy");
      const body: unknown = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
      const request = {
        route: (init?.method ?? "GET") + " " + url.pathname,
        search: url.search,
        key: new Headers(init?.headers).get("idempotency-key"),
        body,
      };
      requests.push(request);
      return Promise.resolve((routes.get(request.route) ?? status(500))(request));
    });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });
}

export const press = async (name: string | RegExp) => {
  fireEvent.click(await screen.findByRole("button", { name }));
  flush();
};
export const pick = async (name: string | RegExp) => {
  fireEvent.click(await screen.findByRole("radio", { name }));
  flush();
};
export const chooseTime = async (start = "10:00", day = "Tuesday 12 January 2027") => {
  await pick(day);
  await pick(start);
};
export const type = (label: string | RegExp, value: string) => {
  fireEvent.input(screen.getByLabelText(label), { target: { value } });
  flush();
};
export const later = async (ms: number) => {
  await vi.advanceTimersByTimeAsync(ms);
  flush();
};
