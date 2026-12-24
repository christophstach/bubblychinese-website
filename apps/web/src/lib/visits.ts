import type {
  GuestBooking,
  Introduction,
  Lesson,
  Range,
  Visit,
  VisitTerms,
} from "@bubblychinese/contracts";
import {
  oneOf,
  readTimes,
  request,
  text,
  type Fields,
  type Result,
} from "@bubblychinese/portal-ui/client";

const KINDS: Introduction[] = ["call", "trial"];
const STATES: Lesson["state"][] = ["holding", "booked", "cancelled", "failed"];
const CHANGES = ["move", "cancel"] as const;
const PAYMENTS = ["open", "paid"] as const;

const readTerms = ({ lastStart, cutoffHours }: Fields): VisitTerms | null =>
  typeof lastStart === "number" && typeof cutoffHours === "number"
    ? { lastStart, cutoffHours }
    : null;

function readBooking(body: Fields): GuestBooking | null {
  const [kind, state] = [oneOf(KINDS, body.kind), oneOf(STATES, body.state)];
  const timezone = text(body.timezone);
  const { startsAt, endsAt, freeUntil, usedUp } = body;
  if (kind === undefined || state === undefined || timezone === null) return null;
  if (typeof startsAt !== "number" || typeof endsAt !== "number" || typeof freeUntil !== "number")
    return null;
  if (typeof usedUp !== "boolean") return null;
  return {
    kind,
    startsAt,
    endsAt,
    timezone,
    state,
    changing: oneOf(CHANGES, body.changing) ?? null,
    freeUntil,
    payment: oneOf(PAYMENTS, body.payment) ?? null,
    usedUp,
  };
}

// What a private link has after #, which browsers never send anywhere.
function readBooked(body: Fields): { token: string; state: Lesson["state"] } | null {
  const [link, state] = [text(body.link), oneOf(STATES, body.state)];
  const token = link === null ? "" : (URL.parse(link)?.hash.slice(1) ?? "");
  return token === "" || state === undefined ? null : { token, state };
}

// There is nothing to sign in to here, so a refused request is only one that didn't work.
async function open<T>(sent: Promise<Result<T>>): Promise<Result<T>> {
  const result = await sent;
  return !result.ok && (result.failure === "Forbidden" || result.failure === "Unauthenticated")
    ? { ok: false, failure: "TemporaryFailure" }
    : result;
}

export const visits = {
  terms: (signal: AbortSignal) => open(request("GET /api/v1/guest/terms", { signal }, readTerms)),
  times: (kind: Introduction) => (range: Range, signal: AbortSignal) =>
    open(request("GET /api/v1/guest/times", { query: { kind, ...range }, signal }, readTimes)),
  book: (visit: Visit, key: string) =>
    open(request("POST /api/v1/guest/bookings", { body: visit, key }, readBooked)),
  // Null: the link doesn't open a booking, or not any more.
  booking: async (token: string, signal: AbortSignal): Promise<Result<GuestBooking | null>> => {
    const result = await open(
      request("POST /api/v1/guest/booking", { body: { token }, signal }, readBooking),
    );
    return !result.ok && result.failure === "NotFound" ? { ok: true, value: null } : result;
  },
  moveTimes: (token: string) => (range: Range, signal: AbortSignal) =>
    open(
      request("POST /api/v1/guest/booking/times", { body: { token, ...range }, signal }, readTimes),
    ),
  move: (token: string, startsAt: number, key: string) =>
    open(
      request("POST /api/v1/guest/booking/move", { body: { token, startsAt }, key }, readBooking),
    ),
  cancel: (token: string, acceptLate: boolean, key: string) =>
    open(
      request(
        "POST /api/v1/guest/booking/cancel",
        { body: { token, acceptLate }, key },
        readBooking,
      ),
    ),
};
