import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";
import { MAX_SERIES } from "./booking";
import { IdempotencyHeaders } from "./directory";
import { ApiErrors } from "./errors";
import { DaySchema } from "./orders";

// A time on Ines's clock. "24:00" is the midnight that ends the day.
const clock = Schema.String.check(Schema.isPattern(/^(?:(?:[01]\d|2[0-3]):[0-5]\d|24:00)$/u));
export const HoursSchema = Schema.Struct({ from: clock, to: clock });
export type Hours = typeof HoursSchema.Type;
const dayHours = Schema.Array(HoursSchema).check(Schema.isMaxLength(8));
const count = (min: number, max: number) =>
  Schema.Finite.check(Schema.isInt(), Schema.isBetween({ minimum: min, maximum: max }));

export const BookingRulesSchema = Schema.Struct({
  // Monday first, in the teaching timezone.
  weekly: Schema.Array(dayHours).check(Schema.isMinLength(7), Schema.isMaxLength(7)),
  // These replace the weekly hours of one day. Without hours, the day is off.
  exceptions: Schema.Array(Schema.Struct({ day: DaySchema, hours: dayHours })).check(
    Schema.isMaxLength(366),
  ),
  noticeHours: count(0, 336),
  weeksAhead: count(1, 52),
  cutoffHours: count(0, 168),
  // Empty until Ines enters it.
  zoomUrl: Schema.String.check(Schema.isMaxLength(500)),
});
export type BookingRules = typeof BookingRulesSchema.Type;

export const RulesGroup = HttpApiGroup.make("rules").add(
  HttpApiEndpoint.get("hours", "/api/v1/admin/hours", {
    success: BookingRulesSchema,
    error: ApiErrors,
  }),
  HttpApiEndpoint.patch("saveHours", "/api/v1/admin/hours", {
    payload: BookingRulesSchema,
    success: BookingRulesSchema,
    error: ApiErrors,
  }),
);

export const CalendarChoiceSchema = Schema.Struct({ id: Schema.String, name: Schema.String });
export type CalendarChoice = typeof CalendarChoiceSchema.Type;
export const CalendarStatusSchema = Schema.Struct({
  state: Schema.Literals(["none", "connected", "disconnected"]),
  // The address of the connected Google account.
  account: Schema.NullOr(Schema.String),
  calendarId: Schema.NullOr(Schema.String),
  calendarName: Schema.NullOr(Schema.String),
  // The calendars Ines can choose from. Null while Google can't be asked.
  calendars: Schema.NullOr(Schema.Array(CalendarChoiceSchema)),
});
export type CalendarStatus = typeof CalendarStatusSchema.Type;

export const CalendarGroup = HttpApiGroup.make("calendar").add(
  HttpApiEndpoint.get("calendar", "/api/v1/admin/calendar", {
    success: CalendarStatusSchema,
    error: ApiErrors,
  }),
  HttpApiEndpoint.post("connectCalendar", "/api/v1/admin/calendar/connect", {
    success: Schema.Struct({ url: Schema.String }),
    error: ApiErrors,
  }),
  HttpApiEndpoint.patch("chooseCalendar", "/api/v1/admin/calendar", {
    payload: Schema.Struct({ calendarId: Schema.String.check(Schema.isMaxLength(500)) }),
    success: CalendarStatusSchema,
    error: ApiErrors,
  }),
);

const moment = Schema.Finite.check(Schema.isInt());
const lessonKind = Schema.Literals(["call", "trial", "lesson"]);

export const WeeklySchema = Schema.Struct({
  // 1 is Monday.
  weekdays: Schema.Array(count(1, 7)).check(Schema.isMinLength(1), Schema.isMaxLength(7)),
  // On the clock of the booking's timezone, like the days.
  time: Schema.String.check(Schema.isPattern(/^(?:[01]\d|2[0-3]):[0-5]\d$/u)),
  firstDay: DaySchema,
  end: Schema.Union([
    Schema.Struct({ count: count(1, MAX_SERIES) }),
    Schema.Struct({ lastDay: DaySchema }),
  ]),
});
export type Weekly = typeof WeeklySchema.Type;

export const BookingSchema = Schema.Struct({
  // A name such as Europe/Berlin. Google doesn't know offsets such as +01:00.
  timezone: Schema.String.check(Schema.isPattern(/^[A-Za-z][\w+/-]{1,59}$/u)),
  // Null books a single lesson.
  weekly: Schema.NullOr(WeeklySchema),
  starts: Schema.Array(moment).check(Schema.isMinLength(1), Schema.isMaxLength(MAX_SERIES)),
});
export type Booking = typeof BookingSchema.Type;

export const LessonSchema = Schema.Struct({
  id: Schema.String,
  kind: lessonKind,
  // While a move is open, still the old time.
  startsAt: Schema.Finite,
  endsAt: Schema.Finite,
  // The one it was booked in.
  timezone: Schema.String,
  // holding: Google hasn't confirmed the booking yet. failed: it never will.
  state: Schema.Literals(["holding", "booked", "cancelled", "failed"]),
  outcome: Schema.NullOr(Schema.Literals(["attended", "missed", "late"])),
  // Set while Google hasn't confirmed this change yet.
  changing: Schema.NullOr(Schema.Literals(["move", "cancel"])),
  seriesId: Schema.NullOr(Schema.String),
  // Without a package, and not settled in another way.
  outstanding: Schema.Boolean,
  // The last moment at which a move or cancellation is free.
  freeUntil: Schema.Finite,
  // Only for booked lessons that aren't over.
  zoomUrl: Schema.NullOr(Schema.String),
});
export type Lesson = typeof LessonSchema.Type;

// What a booking page has to know about one student before they choose a time.
export const BookingTermsSchema = Schema.Struct({
  // Otherwise lessons without a package are booked too and stay outstanding.
  needsPackage: Schema.Boolean,
  // The days of a package are days in this timezone.
  timezone: Schema.String,
  // Nothing after this moment can be booked yet.
  lastStart: Schema.Finite,
});
export type BookingTerms = typeof BookingTermsSchema.Type;

const lessonId = Schema.Struct({ id: Schema.String });

export const LessonGroup = HttpApiGroup.make("lessons").add(
  // Upcoming ones in the order of their time, then the others with the newest first.
  HttpApiEndpoint.get("myLessons", "/api/v1/member/lessons", {
    success: Schema.Array(LessonSchema),
    error: ApiErrors,
  }),
  HttpApiEndpoint.get("myTerms", "/api/v1/member/terms", {
    success: BookingTermsSchema,
    error: ApiErrors,
  }),
  // Possible starts between two moments. Both ends of each range are one, and so is every
  // five-minute step in between.
  HttpApiEndpoint.get("times", "/api/v1/member/times", {
    query: Schema.Struct({
      kind: lessonKind,
      from: Schema.FiniteFromString.check(Schema.isInt()),
      to: Schema.FiniteFromString.check(Schema.isInt()),
      // The lesson to move, whose own time doesn't count as taken.
      moving: Schema.optionalKey(Schema.String),
    }),
    success: Schema.Array(Schema.Struct({ from: Schema.Finite, to: Schema.Finite })),
    error: ApiErrors,
  }),
  HttpApiEndpoint.post("bookLessons", "/api/v1/member/lessons", {
    headers: IdempotencyHeaders,
    payload: BookingSchema,
    success: Schema.Array(LessonSchema),
    error: ApiErrors,
  }),
  HttpApiEndpoint.post("moveLesson", "/api/v1/member/lessons/:id/move", {
    params: lessonId,
    headers: IdempotencyHeaders,
    payload: Schema.Struct({ startsAt: moment }),
    success: LessonSchema,
    error: ApiErrors,
  }),
  HttpApiEndpoint.post("cancelLesson", "/api/v1/member/lessons/:id/cancel", {
    params: lessonId,
    headers: IdempotencyHeaders,
    // Without acceptLate, a cancellation that would use up the lesson is refused.
    payload: Schema.Struct({ acceptLate: Schema.Boolean }),
    success: LessonSchema,
    error: ApiErrors,
  }),
);
