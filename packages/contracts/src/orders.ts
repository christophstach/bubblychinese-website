import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";
import { IdempotencyHeaders, NewPersonSchema, Reason, StudentSummarySchema } from "./directory";
import { ApiErrors } from "./errors";
import { OFFERS, PAYMENT_METHODS } from "./offers";

const method = Schema.Literals(PAYMENT_METHODS);
const isDate = (value: string) => {
  const time = Date.parse(value + "T00:00:00Z");
  return !Number.isNaN(time) && new Date(time).toISOString().startsWith(value);
};
// A day as Ines sees it on her calendar, such as 2027-01-31.
export const DaySchema = Schema.String.check(
  Schema.isPattern(/^20\d{2}-\d{2}-\d{2}$/u),
  // The checks generated for browsers leave out what is marked with onlyInApi.
  Schema.makeFilter(isDate, { onlyInApi: true }),
);
const count = (min: number, max: number) =>
  Schema.Number.check(Schema.isInt(), Schema.isBetween({ minimum: min, maximum: max }));

export const FormCheckSchema = Schema.Struct({
  website: Schema.String,
  filledMs: Schema.Finite,
});
export type FormCheck = typeof FormCheckSchema.Type;

export const NewOrderSchema = Schema.Struct({
  ...NewPersonSchema.fields,
  packageId: Schema.Literals(OFFERS.map((offer) => offer.id)),
  method,
});
export type NewOrder = typeof NewOrderSchema.Type;

// A student's next package. The API already knows who they are.
export const NextOrderSchema = Schema.Struct({
  packageId: NewOrderSchema.fields.packageId,
  method,
});
export type NextOrder = typeof NextOrderSchema.Type;

// A student's own order that waits for its payment, with everything needed to pay it.
export const OpenOrderSchema = Schema.Struct({
  id: Schema.String,
  reference: Schema.String,
  lessons: Schema.Number,
  weeks: Schema.Number,
  amountCents: Schema.Number,
  method,
  // Empty until Ines enters them.
  instructions: Schema.String,
});
export type OpenOrder = typeof OpenOrderSchema.Type;

export const OrderFormSchema = Schema.Struct({
  ...NewOrderSchema.fields,
  form: FormCheckSchema,
});

const orderState = Schema.Literals(["pending", "paid", "cancelled"]);
export const OrderSummarySchema = Schema.Struct({
  id: Schema.String,
  reference: Schema.String,
  name: Schema.String,
  lessons: Schema.Number,
  amountCents: Schema.Number,
  state: orderState,
  createdAt: Schema.Number,
});
export type OrderSummary = typeof OrderSummarySchema.Type;

export const OrderSchema = Schema.Struct({
  ...OrderSummarySchema.fields,
  email: Schema.String,
  weeks: Schema.Number,
  method,
  // What Ines entered for this payment method. Empty until she does.
  instructions: Schema.String,
  studentId: Schema.NullOr(Schema.String),
  // The student who ordered in the portal. Only they can get the lessons.
  orderedBy: Schema.NullOr(StudentSummarySchema),
  // Students who use the same address. Ines decides whether one of them is the buyer.
  matches: Schema.Array(StudentSummarySchema),
});
export type Order = typeof OrderSchema.Type;

export const ReceiptSchema = Schema.Struct({
  // Null adds the buyer as a new student.
  studentId: Schema.NullOr(Schema.String),
  amountCents: count(1, 100_000_000),
  currency: Schema.String.check(Schema.isPattern(/^[A-Z]{3}$/u)),
  method,
  receivedOn: DaySchema,
  startsOn: DaySchema,
});
export type Receipt = typeof ReceiptSchema.Type;

export const LessonPackageSchema = Schema.Struct({
  id: Schema.String,
  reference: Schema.NullOr(Schema.String),
  granted: Schema.Number,
  available: Schema.Number,
  startsOn: Schema.String,
  lastDay: Schema.String,
  expired: Schema.Boolean,
});
export type LessonPackage = typeof LessonPackageSchema.Type;

export const NewPackageSchema = Schema.Struct({
  lessons: count(1, 200),
  startsOn: DaySchema,
  lastDay: DaySchema,
  reason: Reason,
});
export type NewPackage = typeof NewPackageSchema.Type;

export const PackageChangeSchema = Schema.Struct({
  // Added to the balance, or taken away when negative.
  lessons: count(-200, 200),
  lastDay: DaySchema,
  reason: Reason,
});
export type PackageChange = typeof PackageChangeSchema.Type;

// A time that a reserved lesson holds.
export const LessonTimeSchema = Schema.Struct({ id: Schema.String, startsAt: Schema.Finite });
export type LessonTime = typeof LessonTimeSchema.Type;

const instructions = Schema.String.check(Schema.isMaxLength(2000));
export const AcademySettingsSchema = Schema.Struct({
  timezone: Schema.String.check(Schema.isMaxLength(60)),
  wise: instructions,
  paypal: instructions,
  bank: instructions,
});
export type AcademySettings = typeof AcademySettingsSchema.Type;

const id = Schema.Struct({ id: Schema.String });
const student = Schema.Struct({ studentId: Schema.String });

export const GuestGroup = HttpApiGroup.make("guest").add(
  HttpApiEndpoint.post("placeOrder", "/api/v1/guest/orders", {
    headers: IdempotencyHeaders,
    payload: OrderFormSchema,
    success: Schema.Struct({ reference: Schema.String }),
    error: ApiErrors,
  }),
);

export const OrderGroup = HttpApiGroup.make("orders").add(
  // Waiting orders first, then the newest.
  HttpApiEndpoint.get("orders", "/api/v1/admin/orders", {
    success: Schema.Array(OrderSummarySchema),
    error: ApiErrors,
  }),
  HttpApiEndpoint.get("order", "/api/v1/admin/orders/:id", {
    params: id,
    success: OrderSchema,
    error: ApiErrors,
  }),
  HttpApiEndpoint.post("confirmOrder", "/api/v1/admin/orders/:id/confirm", {
    params: id,
    headers: IdempotencyHeaders,
    payload: ReceiptSchema,
    success: student,
    error: ApiErrors,
  }),
  HttpApiEndpoint.post("cancelOrder", "/api/v1/admin/orders/:id/cancel", {
    params: id,
    headers: IdempotencyHeaders,
    payload: Schema.Struct({ reason: Reason }),
    success: OrderSchema,
    error: ApiErrors,
  }),
  HttpApiEndpoint.get("myOrders", "/api/v1/member/orders", {
    success: Schema.Array(OpenOrderSchema),
    error: ApiErrors,
  }),
  HttpApiEndpoint.post("placeMyOrder", "/api/v1/member/orders", {
    headers: IdempotencyHeaders,
    payload: NextOrderSchema,
    success: OpenOrderSchema,
    error: ApiErrors,
  }),
  HttpApiEndpoint.get("myPackages", "/api/v1/member/packages", {
    success: Schema.Array(LessonPackageSchema),
    error: ApiErrors,
  }),
  HttpApiEndpoint.get("packages", "/api/v1/admin/students/:id/packages", {
    params: id,
    success: Schema.Array(LessonPackageSchema),
    error: ApiErrors,
  }),
  HttpApiEndpoint.post("addPackage", "/api/v1/admin/students/:id/packages", {
    params: id,
    headers: IdempotencyHeaders,
    payload: NewPackageSchema,
    success: Schema.Array(LessonPackageSchema),
    error: ApiErrors,
  }),
  HttpApiEndpoint.post("changePackage", "/api/v1/admin/packages/:id/change", {
    params: id,
    headers: IdempotencyHeaders,
    payload: PackageChangeSchema,
    success: Schema.Array(LessonPackageSchema),
    error: ApiErrors,
  }),
  // The reserved lessons that this last day would leave out.
  HttpApiEndpoint.get("lessonsBeyond", "/api/v1/admin/packages/:id/lessons-beyond", {
    params: id,
    query: Schema.Struct({ lastDay: DaySchema }),
    success: Schema.Array(LessonTimeSchema),
    error: ApiErrors,
  }),
  HttpApiEndpoint.get("settings", "/api/v1/admin/academy", {
    success: AcademySettingsSchema,
    error: ApiErrors,
  }),
  HttpApiEndpoint.patch("saveSettings", "/api/v1/admin/academy", {
    payload: AcademySettingsSchema,
    success: AcademySettingsSchema,
    error: ApiErrors,
  }),
);
