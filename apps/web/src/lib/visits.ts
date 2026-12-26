import type {
  BookedVisit,
  FormCheck,
  GuestBooking,
  Introduction,
  Range,
  Visit,
} from "@bubblychinese/contracts";
import { pick, type Result } from "@bubblychinese/portal-ui/client";
import { request } from "./request";

// What a private link has after #, which browsers never send anywhere.
function readBooked({ link, state }: BookedVisit) {
  const token = URL.parse(link)?.hash.slice(1) ?? "";
  return token === "" ? null : { token, state };
}

// There is nothing to sign in to here, so a refused request is only one that didn't work.
async function open<T>(sent: Promise<Result<T>>): Promise<Result<T>> {
  const result = await sent;
  return !result.ok && (result.failure === "Forbidden" || result.failure === "Unauthenticated")
    ? { ok: false, failure: "TemporaryFailure" }
    : result;
}

export const visits = {
  terms: (signal: AbortSignal) => open(request("GET /api/v1/guest/terms", { signal })),
  times: (kind: Introduction) => (range: Range, signal: AbortSignal) =>
    open(request("GET /api/v1/guest/times", { query: { kind, ...range }, signal })),
  book: (visit: Visit, form: FormCheck, key: string) =>
    open(
      pick(request("POST /api/v1/guest/bookings", { body: { ...visit, form }, key }), readBooked),
    ),
  // Null: the link doesn't open a booking, or not any more.
  booking: async (token: string, signal: AbortSignal): Promise<Result<GuestBooking | null>> => {
    const result = await open(request("POST /api/v1/guest/booking", { body: { token }, signal }));
    return !result.ok && result.failure === "NotFound" ? { ok: true, value: null } : result;
  },
  moveTimes: (token: string) => (range: Range, signal: AbortSignal) =>
    open(request("POST /api/v1/guest/booking/times", { body: { token, ...range }, signal })),
  move: (token: string, startsAt: number, key: string) =>
    open(request("POST /api/v1/guest/booking/move", { body: { token, startsAt }, key })),
  cancel: (token: string, acceptLate: boolean, key: string) =>
    open(request("POST /api/v1/guest/booking/cancel", { body: { token, acceptLate }, key })),
};
