import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";
import { GOALS_LENGTH, VISITOR_NAME_LENGTH } from "./constants";
import {
  EmailSchema,
  IdempotencyHeaders,
  NewPersonSchema,
  StudentSummarySchema,
} from "./directory";
import { ApiErrors } from "./errors";
import { between, BookingSchema, FreeTimesSchema, LessonSchema, moment } from "./lessons";
import { PAYMENT_METHODS } from "./offers";
import { FormCheckSchema, LessonTimeSchema } from "./orders";

// Ines reads what a visitor types, so nothing in it may be invisible or reorder other text. Two
// invisible characters are allowed: U+200C and U+200D separate and join letters in Persian and
// Indian scripts, and U+200D also joins emoji.
const HIDDEN = String.raw`\u061C\u180E\u200B\u200E\u200F\u202A-\u202E\u2060-\u2069\uFEFF`;
const oneLine = Schema.isPattern(new RegExp(String.raw`^[^\p{Cc}\u2028\u2029${HIDDEN}]*$`, "u"));
const lines = Schema.isPattern(
  new RegExp(String.raw`^[^\0-\x08\x0B\x0C\x0E-\x1F\x7F-\x9F${HIDDEN}]*$`, "u"),
);

// Visitors book only these. Lessons need an account.
const introduction = Schema.Literals(["call", "trial"]);
export type Introduction = typeof introduction.Type;

const visit = {
  name: NewPersonSchema.fields.name.check(Schema.isMaxLength(VISITOR_NAME_LENGTH), oneLine),
  email: EmailSchema,
  goals: Schema.NullOr(
    Schema.String.check(
      Schema.isTrimmed(),
      Schema.isMinLength(1),
      Schema.isMaxLength(GOALS_LENGTH),
      lines,
    ),
  ),
  timezone: BookingSchema.fields.timezone,
  startsAt: moment,
};
export const VisitSchema = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("call"), ...visit }),
  // How the visitor will pay Ines. Nothing is paid on the website.
  Schema.Struct({
    kind: Schema.Literal("trial"),
    ...visit,
    method: Schema.Literals(PAYMENT_METHODS),
  }),
]);
export type Visit = typeof VisitSchema.Type;

export const BookVisitSchema = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("call"), ...visit, form: FormCheckSchema }),
  Schema.Struct({
    kind: Schema.Literal("trial"),
    ...visit,
    method: Schema.Literals(PAYMENT_METHODS),
    form: FormCheckSchema,
  }),
]);

export const VisitTermsSchema = Schema.Struct({
  // Nothing after this moment can be booked yet.
  lastStart: Schema.Finite,
  // Moving and cancelling is free until this long before the start.
  cutoffHours: Schema.Finite,
});
export type VisitTerms = typeof VisitTermsSchema.Type;

const { startsAt, endsAt, timezone, state, changing, freeUntil } = LessonSchema.fields;
export const BookedVisitSchema = Schema.Struct({
  // With the private link. Its part after # is the token for the requests below.
  link: Schema.String,
  startsAt,
  state,
});
export type BookedVisit = typeof BookedVisitSchema.Type;

// What the private link shows. Whoever holds it may not be who booked, so it names nobody.
export const GuestBookingSchema = Schema.Struct({
  kind: introduction,
  startsAt,
  endsAt,
  timezone,
  state,
  changing,
  freeUntil,
  // Null: nothing has to be paid.
  payment: Schema.NullOr(Schema.Literals(["open", "paid"])),
  // Cancelled too late to be free. The API decides that, not the clock of the device.
  usedUp: Schema.Boolean,
});
export type GuestBooking = typeof GuestBookingSchema.Type;

// Always in the body, because addresses of requests end up in logs.
const token = Schema.String.check(Schema.isMaxLength(200));
const change = { headers: IdempotencyHeaders, success: GuestBookingSchema, error: ApiErrors };

export const GuestLessonGroup = HttpApiGroup.make("guestLessons").add(
  HttpApiEndpoint.get("guestTerms", "/api/v1/guest/terms", {
    success: VisitTermsSchema,
    error: ApiErrors,
  }),
  HttpApiEndpoint.get("guestTimes", "/api/v1/guest/times", {
    query: Schema.Struct({ kind: introduction, ...between }),
    success: FreeTimesSchema,
    error: ApiErrors,
  }),
  // Every booking that isn't possible is a Conflict, whatever the reason.
  HttpApiEndpoint.post("bookVisit", "/api/v1/guest/bookings", {
    headers: IdempotencyHeaders,
    payload: BookVisitSchema,
    success: BookedVisitSchema,
    error: ApiErrors,
  }),
  // Only shows the booking, although it is a POST.
  HttpApiEndpoint.post("guestBooking", "/api/v1/guest/booking", {
    payload: Schema.Struct({ token }),
    success: GuestBookingSchema,
    error: ApiErrors,
  }),
  // Free times for a move. The booking's own time doesn't count as taken.
  HttpApiEndpoint.post("guestMoveTimes", "/api/v1/guest/booking/times", {
    payload: Schema.Struct({ token, from: moment, to: moment }),
    success: FreeTimesSchema,
    error: ApiErrors,
  }),
  HttpApiEndpoint.post("moveVisit", "/api/v1/guest/booking/move", {
    ...change,
    payload: Schema.Struct({ token, startsAt: moment }),
  }),
  HttpApiEndpoint.post("cancelVisit", "/api/v1/guest/booking/cancel", {
    ...change,
    // Without acceptLate, a cancellation that comes too late is refused.
    payload: Schema.Struct({ token, acceptLate: Schema.Boolean }),
  }),
);

const useOf = Schema.Struct({
  // free: this address can book one. booked: one is ahead. used: it needs Ines to allow another.
  state: Schema.Literals(["free", "booked", "used"]),
  // The one it was used for. Null too if Ines marked it.
  lesson: Schema.NullOr(LessonTimeSchema),
});
export type IntroductionUse = typeof useOf.Type;
export const IntroductionsSchema = Schema.Struct({
  call: useOf,
  trial: useOf,
  // Students who use the same address. Anyone can type it, so nothing is linked to them.
  matches: Schema.Array(StudentSummarySchema),
});
export type Introductions = typeof IntroductionsSchema.Type;
export const IntroductionChangeSchema = Schema.Struct({
  email: EmailSchema,
  kind: introduction,
  used: Schema.Boolean,
});
export type IntroductionChange = typeof IntroductionChangeSchema.Type;

export const IntroductionGroup = HttpApiGroup.make("introductions").add(
  // Only reads. The address is in the body to keep it out of logs.
  HttpApiEndpoint.post("introductions", "/api/v1/admin/introductions", {
    payload: Schema.Struct({ email: EmailSchema }),
    success: IntroductionsSchema,
    error: ApiErrors,
  }),
  // While a booking is ahead, allowing another is a Conflict. Cancelling it does that.
  HttpApiEndpoint.patch("setIntroduction", "/api/v1/admin/introductions", {
    headers: IdempotencyHeaders,
    payload: IntroductionChangeSchema,
    success: IntroductionsSchema,
    error: ApiErrors,
  }),
);
