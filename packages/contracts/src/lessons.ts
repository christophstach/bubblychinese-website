import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";
import { GoogleStartSchema } from "./accounts";
import { Changes } from "./auth";
import { MAX_SERIES, WARNINGS } from "./booking";
import { IdempotencyHeaders, Reason } from "./directory";
import { ApiErrors } from "./errors";
import { PAYMENT_METHODS } from "./offers";
import { DaySchema, ReceiptSchema } from "./orders";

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
  // The shared link, for bookings without a room of their own. Empty until Ines enters it.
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
    success: GoogleStartSchema,
    error: ApiErrors,
  }),
  HttpApiEndpoint.patch("chooseCalendar", "/api/v1/admin/calendar", {
    payload: Schema.Struct({ calendarId: Schema.String.check(Schema.isMaxLength(500)) }),
    success: CalendarStatusSchema,
    error: ApiErrors,
  }),
);

// shared: every booking uses the link from the booking rules. own: each gets a Zoom room of its own.
const rooms = Schema.Literals(["shared", "own"]);
export const ZoomStatusSchema = Schema.Struct({
  state: Schema.Literals(["none", "connected", "disconnected"]),
  // Which Zoom account is linked. The client secret never leaves the API.
  accountId: Schema.NullOr(Schema.String),
  rooms,
});
export type ZoomStatus = typeof ZoomStatusSchema.Type;
export type ZoomRooms = ZoomStatus["rooms"];

// What Zoom's app credentials page shows.
const credential = Schema.Trim.check(Schema.isMinLength(1), Schema.isMaxLength(200));
export const ZoomCredentialsSchema = Schema.Struct({
  accountId: credential,
  clientId: credential,
  clientSecret: credential,
});
export type ZoomCredentials = typeof ZoomCredentialsSchema.Type;

export const ZoomLinkSchema = Schema.Struct({
  // Why nothing was saved, in a way that Ines can do something about. Null once it is linked.
  problem: Schema.NullOr(
    Schema.Literals([
      // Zoom refuses the three values, or the app isn't active.
      "credentials",
      // The app lacks the permission to create or to delete meetings.
      "create-permission",
      "delete-permission",
      // Links from this account leave out the passcode.
      "passcode",
      // Zoom doesn't want to create or delete the test room for another reason.
      "room",
    ]),
  ),
  zoom: ZoomStatusSchema,
});
export type ZoomLink = typeof ZoomLinkSchema.Type;
export type ZoomLinkProblem = NonNullable<ZoomLink["problem"]>;

export const ZoomGroup = HttpApiGroup.make("zoom").add(
  HttpApiEndpoint.get("zoom", "/api/v1/admin/zoom", {
    success: ZoomStatusSchema,
    error: ApiErrors,
  }),
  // Creates and deletes a test room before anything is saved.
  HttpApiEndpoint.post("linkZoom", "/api/v1/admin/zoom/link", {
    payload: ZoomCredentialsSchema,
    success: ZoomLinkSchema,
    error: ApiErrors,
  }).annotate(Changes, "data"),
  HttpApiEndpoint.post("unlinkZoom", "/api/v1/admin/zoom/unlink", {
    success: ZoomStatusSchema,
    error: ApiErrors,
  }).annotate(Changes, "data"),
  // Own rooms are a conflict while no working account is linked.
  HttpApiEndpoint.patch("chooseRooms", "/api/v1/admin/zoom", {
    payload: Schema.Struct({ rooms }),
    success: ZoomStatusSchema,
    error: ApiErrors,
  }),
);

export const moment = Schema.Finite.check(Schema.isInt());
const lessonKind = Schema.Literals(["call", "trial", "lesson"]);

export const WeeklySchema = Schema.Struct({
  // 1 is Monday.
  weekdays: Schema.Array(count(1, 7)).check(
    Schema.isMinLength(1),
    Schema.isMaxLength(7),
    Schema.makeFilter((days) => new Set(days).size === days.length, { onlyInApi: true }),
  ),
  // On the clock of the booking's timezone, like the days. Lessons start every five minutes.
  time: Schema.String.check(Schema.isPattern(/^(?:[01]\d|2[0-3]):[0-5][05]$/u)),
  firstDay: DaySchema,
  // At most MAX_SERIES dates, also those that are skipped.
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
  // With a weekly rule, one start at most for each of its days. A day without one is skipped.
  starts: Schema.Array(moment).check(Schema.isMinLength(1), Schema.isMaxLength(MAX_SERIES)),
});
export type Booking = typeof BookingSchema.Type;

// Asks what would become of a series, without booking anything.
export const SeriesDraftSchema = Schema.Struct({
  timezone: BookingSchema.fields.timezone,
  weekly: WeeklySchema,
  // The starts chosen so far, as they would be booked. Null: every date at the time of the rule.
  starts: Schema.NullOr(Schema.Array(moment).check(Schema.isMaxLength(MAX_SERIES))),
});
export type SeriesDraft = typeof SeriesDraftSchema.Type;

// The first that applies, in the order skipped, clock-change, outside, lesson, taken, no-lesson.
export const DATE_STATUSES = [
  "free",
  // Something else is there or less than 15 minutes away.
  "taken",
  // The same, but it is another lesson of this student.
  "lesson",
  // Outside Ines's hours, too soon, too far ahead or over.
  "outside",
  // The clocks skip this time on that day, or show it twice.
  "clock-change",
  // No package covers the day, or its lessons are used up by the dates before.
  "no-lesson",
  // The draft has no start for this day.
  "skipped",
] as const;
export const PlannedDateSchema = Schema.Struct({
  // In the timezone of the draft.
  day: Schema.String,
  // Null for a skipped day and while a clock change leaves the start open.
  startsAt: Schema.NullOr(Schema.Finite),
  status: Schema.Literals(DATE_STATUSES),
  // Other possible starts on that day, for every status that needs one. At most 12, near the
  // time of the rule and in the order of time. For a time that comes twice, just those two.
  choices: Schema.Array(Schema.Finite),
  // It would be booked without a package.
  outstanding: Schema.Boolean,
  // Only for Ines: what she has to confirm. Empty unless confirming is enough.
  warnings: Schema.Array(Schema.Literals(WARNINGS)),
});
export type PlannedDate = typeof PlannedDateSchema.Type;
export type DateStatus = PlannedDate["status"];
const plan = Schema.Array(PlannedDateSchema);

// The lessons that a change to the rest of a series is about, and what becomes of them.
export const RestPlanSchema = Schema.Struct({
  lessons: Schema.Array(
    Schema.Struct({
      id: Schema.String,
      startsAt: Schema.Finite,
      // Its date in the weekly rule. Null if it was booked at another time from the start.
      originalAt: Schema.NullOr(Schema.Finite),
      // Whether it differs from the weekly rule.
      moved: Schema.Boolean,
      // Its new start. Null if the draft leaves no date for it, so that it would be cancelled.
      becomes: Schema.NullOr(Schema.Finite),
    }),
  ),
  dates: plan,
});
export type RestPlan = typeof RestPlanSchema.Type;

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
  // Set while Google hasn't confirmed this change yet. A lesson also moves with its series.
  changing: Schema.NullOr(Schema.Literals(["move", "cancel"])),
  seriesId: Schema.NullOr(Schema.String),
  // What pays for it, or did before it was cancelled. Only a lesson from a package goes back into
  // one. Null: nothing yet, or a free call.
  covered: Schema.NullOr(Schema.Literals(["package", "payment", "waiver"])),
  // A lesson or trial that nothing covers yet although it has to be paid.
  outstanding: Schema.Boolean,
  // The last moment at which a move or cancellation is free.
  freeUntil: Schema.Finite,
  // Only for booked lessons that aren't over.
  zoomUrl: Schema.NullOr(Schema.String),
});
export type Lesson = typeof LessonSchema.Type;

// What a booking page has to know about one student before they choose a time.
export const BookingTermsSchema = Schema.Struct({
  // The days of a package are days in this timezone.
  timezone: Schema.String,
  // Nothing after this moment can be booked yet.
  lastStart: Schema.Finite,
});
export type BookingTerms = typeof BookingTermsSchema.Type;

// What a student loses after one day, in however many packages.
export const MyExpiringSchema = Schema.Struct({
  lessons: Schema.Finite,
  lastDay: Schema.String,
  // Only Ines can still book them, because she wants to know about a lesson some time before.
  late: Schema.Boolean,
});
export type MyExpiring = typeof MyExpiringSchema.Type;

const lessonId = Schema.Struct({ id: Schema.String });
export const between = {
  from: Schema.FiniteFromString.check(Schema.isInt()),
  to: Schema.FiniteFromString.check(Schema.isInt()),
};
export const FreeTimesSchema = Schema.Array(
  Schema.Struct({ from: Schema.Finite, to: Schema.Finite }),
);
const possibleStarts = {
  query: Schema.Struct({
    kind: lessonKind,
    ...between,
    // The lesson to move, whose own time doesn't count as taken.
    moving: Schema.optionalKey(Schema.String),
  }),
  success: FreeTimesSchema,
  error: ApiErrors,
};

export const LessonGroup = HttpApiGroup.make("lessons").add(
  // Upcoming ones in the order of their time, then the others with the newest first.
  HttpApiEndpoint.get("myLessons", "/api/v1/member/lessons", {
    success: Schema.Array(LessonSchema),
    error: ApiErrors,
  }),
  // Lessons that expire soon and aren't booked. The first to expire come first.
  HttpApiEndpoint.get("myExpiring", "/api/v1/member/expiring", {
    success: Schema.Array(MyExpiringSchema),
    error: ApiErrors,
  }),
  HttpApiEndpoint.get("myTerms", "/api/v1/member/terms", {
    success: BookingTermsSchema,
    error: ApiErrors,
  }),
  // Possible starts between two moments. Both ends of each range are one, and so is every
  // five-minute step in between.
  HttpApiEndpoint.get("times", "/api/v1/member/times", possibleStarts),
  HttpApiEndpoint.post("bookLessons", "/api/v1/member/lessons", {
    headers: IdempotencyHeaders,
    payload: BookingSchema,
    success: Schema.Array(LessonSchema),
    error: ApiErrors,
  }),
  HttpApiEndpoint.post("planLessons", "/api/v1/member/lessons/plan", {
    payload: SeriesDraftSchema,
    success: plan,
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

const method = Schema.Literals(PAYMENT_METHODS);
const { amountCents, currency, receivedOn } = ReceiptSchema.fields;
// What was paid for one lesson by itself.
const LessonPaymentSchema = Schema.Struct({ amountCents, currency, method, receivedOn });
export type LessonPayment = typeof LessonPaymentSchema.Type;
// How a lesson or trial that is outstanding gets covered.
export const SettlementSchema = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("payment"), ...LessonPaymentSchema.fields }),
  // Valid on the lesson's day and with a lesson left. Not for trials.
  Schema.Struct({ kind: Schema.Literal("package"), packageId: Schema.String }),
  Schema.Struct({ kind: Schema.Literal("waiver"), reason: Reason }),
]);
export type Settlement = typeof SettlementSchema.Type;

// A lesson as Ines sees it, with whoever takes it.
export const AdminLessonSchema = Schema.Struct({
  ...LessonSchema.fields,
  // One of the two is set.
  studentId: Schema.NullOr(Schema.String),
  contactId: Schema.NullOr(Schema.String),
  name: Schema.String,
  email: Schema.String,
  suspended: Schema.Boolean,
  goals: Schema.NullOr(Schema.String),
  packageId: Schema.NullOr(Schema.String),
  // How the visitor wants to pay for a trial.
  paymentMethod: Schema.NullOr(method),
  // While a trial is outstanding, what Ines entered for that method. Otherwise empty.
  instructions: Schema.String,
  // Null unless covered is payment.
  payment: Schema.NullOr(LessonPaymentSchema),
});
export type AdminLesson = typeof AdminLessonSchema.Type;

const lessonsShown = Schema.Struct({
  items: Schema.Array(AdminLessonSchema),
  // There are more than these.
  more: Schema.Boolean,
});
export type LessonsShown = typeof lessonsShown.Type;

// What nobody but Ines can find out: whether her calendar has what a change was meant to write.
export const DoubtSchema = Schema.Struct({
  job: Schema.String,
  kind: Schema.Literals(["create", "move", "cancel", "rest", "zoom"]),
  // The new start of a move.
  movingTo: Schema.NullOr(Schema.Finite),
  // The answers that are possible now. done: the calendar looks as if the change had worked.
  // undone: it looks as if the change had never been made.
  answers: Schema.Array(Schema.Literals(["done", "undone"])),
});
export type Doubt = typeof DoubtSchema.Type;

export const AttentionSchema = Schema.Struct({
  id: Schema.String,
  kind: Schema.Literals([
    "failed-booking",
    "failed-move",
    "unclear-event",
    "paid-cancellation",
    "overlap",
    "moved-in-google",
    "deleted-in-google",
    "declined",
    "calendar-unreachable",
  ]),
  details: Schema.String,
  seenAt: Schema.Finite,
  lesson: Schema.NullOr(AdminLessonSchema),
  // Each has to be answered before the entry can be closed.
  doubts: Schema.Array(DoubtSchema),
});
export type Attention = typeof AttentionSchema.Type;

// The same for Ines, about one of her students.
export const ExpiringSchema = Schema.Struct({
  studentId: Schema.String,
  name: Schema.String,
  lessons: Schema.Finite,
  lastDay: Schema.String,
});
export type Expiring = typeof ExpiringSchema.Type;

export const TodaySchema = Schema.Struct({
  // The one that today's lessons are about.
  timezone: Schema.String,
  // No more emails go out today. Waiting invitations are sent the next day.
  emailsUsedUp: Schema.Boolean,
  // Own rooms are chosen, but Zoom refuses the access. Nobody can book until Ines links it again.
  zoomBroken: Schema.Boolean,
  // These start today and aren't cancelled.
  lessons: lessonsShown,
  // Begun or over, the oldest first.
  toMark: lessonsShown,
  unpaidTrials: lessonsShown,
  outstanding: lessonsShown,
  // Upcoming lessons of suspended students.
  suspended: lessonsShown,
  // Lessons nobody has booked, in packages that end soon. The first to expire come first. Without
  // suspended students.
  expiring: Schema.Struct({ items: Schema.Array(ExpiringSchema), more: Schema.Boolean }),
  // The oldest first.
  attention: Schema.Struct({ items: Schema.Array(AttentionSchema), more: Schema.Boolean }),
});
export type Today = typeof TodaySchema.Type;

// Every warning Ines has seen and accepted. If another one applies by now, nothing happens and
// the 409 names them all.
const acceptedWarnings = Schema.Array(Schema.Literals(WARNINGS)).check(
  Schema.isMaxLength(WARNINGS.length),
);
export const AdminBookingSchema = Schema.Struct({ ...BookingSchema.fields, acceptedWarnings });
export type AdminBooking = typeof AdminBookingSchema.Type;
export const AdminMoveSchema = Schema.Struct({
  startsAt: moment,
  acceptedWarnings,
  // Needed only together with the warning "late".
  reason: Schema.NullOr(Reason),
});
export type AdminMove = typeof AdminMoveSchema.Type;
const MAX_CHANGED = 100;
// The lesson is the first to change. It and all later ones of its series take the new dates in
// order. Lessons left without a date are cancelled, and dates without a lesson are booked.
export const RestChangeSchema = Schema.Struct({
  timezone: BookingSchema.fields.timezone,
  weekly: WeeklySchema,
  starts: BookingSchema.fields.starts,
  // Exactly what the preview for these starts showed. If anything about it is different by now,
  // nothing happens and a 409 without warnings asks for a new preview.
  lessons: Schema.Array(
    Schema.Struct({
      id: Schema.String,
      startsAt: Schema.Finite,
      becomes: Schema.NullOr(Schema.Finite),
    }),
  ).check(Schema.isMaxLength(MAX_CHANGED)),
  acceptedWarnings,
  reason: Reason,
});
export type RestChange = typeof RestChangeSchema.Type;
// Gives the lesson back, however late it is, unless useLesson is true.
export const AdminCancellationSchema = Schema.Struct({ reason: Reason, useLesson: Schema.Boolean });
export type AdminCancellation = typeof AdminCancellationSchema.Type;
const attended = Schema.Literals(["attended", "missed"]);
export type Attendance = typeof attended.Type;

// The answer to one doubt, or null to close an entry without any.
export const ResolutionSchema = Schema.Struct({
  doubt: Schema.NullOr(
    Schema.Struct({ job: Schema.String, answer: Schema.Literals(["done", "undone"]) }),
  ),
});
export type Resolution = typeof ResolutionSchema.Type;

const change = { params: lessonId, headers: IdempotencyHeaders, error: ApiErrors };

export const AdminLessonGroup = HttpApiGroup.make("adminLessons").add(
  HttpApiEndpoint.get("today", "/api/v1/admin/today", { success: TodaySchema, error: ApiErrors }),
  // Every lesson that starts between two moments, in the order of time.
  HttpApiEndpoint.get("lessons", "/api/v1/admin/lessons", {
    // Of everyone, or of one student.
    query: Schema.Struct({ ...between, student: Schema.optionalKey(Schema.String) }),
    success: lessonsShown,
    error: ApiErrors,
  }),
  HttpApiEndpoint.get("lesson", "/api/v1/admin/lessons/:id", {
    params: lessonId,
    success: AdminLessonSchema,
    error: ApiErrors,
  }),
  // The same free times as a student gets, for a new lesson or for one that moves.
  HttpApiEndpoint.get("timesForAdmin", "/api/v1/admin/times", possibleStarts),
  HttpApiEndpoint.post("bookForStudent", "/api/v1/admin/students/:id/lessons", {
    ...change,
    payload: AdminBookingSchema,
    success: Schema.Array(AdminLessonSchema),
  }),
  HttpApiEndpoint.post("planForStudent", "/api/v1/admin/students/:id/lessons/plan", {
    params: lessonId,
    payload: SeriesDraftSchema,
    success: plan,
    error: ApiErrors,
  }),
  HttpApiEndpoint.post("planRest", "/api/v1/admin/lessons/:id/rest/plan", {
    params: lessonId,
    payload: SeriesDraftSchema,
    success: RestPlanSchema,
    error: ApiErrors,
  }),
  // Every lesson that was moved, cancelled or added.
  HttpApiEndpoint.post("changeRest", "/api/v1/admin/lessons/:id/rest", {
    ...change,
    payload: RestChangeSchema,
    success: Schema.Array(AdminLessonSchema),
  }),
  HttpApiEndpoint.post("moveForStudent", "/api/v1/admin/lessons/:id/move", {
    ...change,
    payload: AdminMoveSchema,
    success: AdminLessonSchema,
  }),
  HttpApiEndpoint.post("cancelForStudent", "/api/v1/admin/lessons/:id/cancel", {
    ...change,
    payload: AdminCancellationSchema,
    success: AdminLessonSchema,
  }),
  HttpApiEndpoint.post("markLesson", "/api/v1/admin/lessons/:id/mark", {
    ...change,
    payload: Schema.Struct({ outcome: attended }),
    success: AdminLessonSchema,
  }),
  HttpApiEndpoint.post("settleLesson", "/api/v1/admin/lessons/:id/settle", {
    ...change,
    payload: SettlementSchema,
    success: AdminLessonSchema,
  }),
  // Takes back a payment or waiver that was entered by mistake. Not for packages.
  HttpApiEndpoint.post("undoSettlement", "/api/v1/admin/lessons/:id/settle/undo", {
    ...change,
    payload: Schema.Struct({ reason: Reason }),
    success: AdminLessonSchema,
  }),
  // resolved is false while the entry still needs something from Ines.
  HttpApiEndpoint.post("resolveAttention", "/api/v1/admin/attention/:id/resolve", {
    ...change,
    payload: ResolutionSchema,
    success: Schema.Struct({ resolved: Schema.Boolean }),
  }),
);
