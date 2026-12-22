import { Schema } from "effect";
import { HttpApiSchema } from "effect/http-api";

export type FailureTag =
  | "Validation"
  | "Unauthenticated"
  | "Forbidden"
  | "NotFound"
  | "Conflict"
  | "Throttled"
  | "TemporaryFailure";

export const FAILURE_STATUS: Record<FailureTag, number> = {
  Validation: 400,
  Unauthenticated: 401,
  Forbidden: 403,
  NotFound: 404,
  Conflict: 409,
  Throttled: 429,
  TemporaryFailure: 503,
};

const failure = <Tag extends FailureTag>(tag: Tag) =>
  Schema.TaggedStruct(tag, { requestId: Schema.String }).pipe(
    HttpApiSchema.status(FAILURE_STATUS[tag]),
  );

export const ApiErrors = [
  failure("Validation"),
  failure("Unauthenticated"),
  failure("Forbidden"),
  failure("NotFound"),
  failure("Conflict"),
  failure("Throttled"),
  failure("TemporaryFailure"),
] as const;
