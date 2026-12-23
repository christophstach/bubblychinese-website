import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";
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
