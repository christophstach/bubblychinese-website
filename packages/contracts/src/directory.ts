import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup, HttpApiSchema } from "effect/http-api";
import { EMAIL_PATTERN } from "./constants";
import { ApiErrors } from "./errors";

const text = (max: number) =>
  Schema.String.check(Schema.isTrimmed(), Schema.isMinLength(1), Schema.isMaxLength(max));
export const EmailSchema = text(254).check(Schema.isPattern(EMAIL_PATTERN));
export const Reason = text(500);
// Every write that creates or changes a record can be retried safely with the same key.
export const IdempotencyHeaders = Schema.Struct({
  "idempotency-key": Schema.String.check(Schema.isMinLength(8), Schema.isMaxLength(100)),
});

export const NewPersonSchema = Schema.Struct({ name: text(120), email: EmailSchema });
export type NewPerson = typeof NewPersonSchema.Type;

export const ContactSchema = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  email: Schema.String,
});
export type Contact = typeof ContactSchema.Type;

const studentStatus = Schema.Literals(["pending", "active", "suspended"]);
export const StudentSummarySchema = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  status: studentStatus,
});
export type StudentSummary = typeof StudentSummarySchema.Type;

export const StudentSchema = Schema.Struct({
  ...ContactSchema.fields,
  status: studentStatus,
  enforceCredits: Schema.Boolean,
});
export type Student = typeof StudentSchema.Type;

export const StudentPageSchema = Schema.Struct({
  items: Schema.Array(StudentSummarySchema),
  total: Schema.Number,
  next: Schema.NullOr(Schema.String),
});
export type StudentPage = typeof StudentPageSchema.Type;

export const StudentChangeSchema = Schema.Struct({
  name: Schema.optionalKey(text(120)),
  // Where Ines writes to. It never changes the address someone signs in with.
  email: Schema.optionalKey(EmailSchema),
  enforceCredits: Schema.optionalKey(Schema.Boolean),
  suspended: Schema.optionalKey(Schema.Boolean),
  reason: Reason,
});
export type StudentChange = typeof StudentChangeSchema.Type;

const id = Schema.Struct({ id: Schema.String });

export const DirectoryGroup = HttpApiGroup.make("directory").add(
  HttpApiEndpoint.get("profile", "/api/v1/member/profile", {
    success: ContactSchema,
    error: ApiErrors,
  }),
  HttpApiEndpoint.get("contacts", "/api/v1/admin/contacts", {
    query: Schema.Struct({ search: Schema.optionalKey(Schema.String) }),
    success: Schema.Array(ContactSchema),
    error: ApiErrors,
  }),
  HttpApiEndpoint.post("createContact", "/api/v1/admin/contacts", {
    headers: IdempotencyHeaders,
    payload: NewPersonSchema,
    success: ContactSchema,
    error: ApiErrors,
  }),
  HttpApiEndpoint.get("students", "/api/v1/admin/students", {
    query: Schema.Struct({ cursor: Schema.optionalKey(Schema.String) }),
    success: StudentPageSchema,
    error: ApiErrors,
  }),
  HttpApiEndpoint.post("createStudent", "/api/v1/admin/students", {
    headers: IdempotencyHeaders,
    payload: NewPersonSchema,
    success: StudentSchema,
    error: ApiErrors,
  }),
  HttpApiEndpoint.get("student", "/api/v1/admin/students/:id", {
    params: id,
    success: StudentSchema,
    error: ApiErrors,
  }),
  HttpApiEndpoint.patch("changeStudent", "/api/v1/admin/students/:id", {
    params: id,
    headers: IdempotencyHeaders,
    payload: StudentChangeSchema,
    success: StudentSchema,
    error: ApiErrors,
  }),
  // Takes their orders, payments, packages and lessons along, and cancels what is ahead in the
  // calendar. A conflict while a calendar change of theirs is open.
  HttpApiEndpoint.post("deleteStudent", "/api/v1/admin/students/:id/delete", {
    params: id,
    headers: IdempotencyHeaders,
    success: HttpApiSchema.NoContent,
    error: ApiErrors,
  }),
);
