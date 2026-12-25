import { Schema } from "effect";
import { HttpApiSchema } from "effect/http-api";
import { WARNINGS } from "./booking";
import { FAILURE_STATUS, type FailureTag } from "./constants";

const failure = <Tag extends FailureTag>(tag: Tag) =>
  Schema.TaggedStruct(tag, { requestId: Schema.String }).pipe(
    HttpApiSchema.status(FAILURE_STATUS[tag]),
  );
const conflict = Schema.TaggedStruct("Conflict", {
  requestId: Schema.String,
  // Only for Ines's bookings, moves and changes to a series: everything she has to confirm before the same request
  // succeeds. Without it, confirming doesn't help.
  warnings: Schema.optionalKey(Schema.Array(Schema.Literals(WARNINGS))),
}).pipe(HttpApiSchema.status(FAILURE_STATUS.Conflict));

// For signing in, whose failures have a status and no body.
const statusOnly = <Tag extends FailureTag>(tag: Tag) =>
  Schema.TaggedStruct(tag, {}).pipe(
    HttpApiSchema.asNoContent({ decode: () => ({ _tag: tag }) }),
    HttpApiSchema.status(FAILURE_STATUS[tag]),
  );
export const StatusErrors = [
  statusOnly("Validation"),
  statusOnly("Unauthenticated"),
  statusOnly("Forbidden"),
  statusOnly("NotFound"),
  statusOnly("Conflict"),
  statusOnly("Throttled"),
  statusOnly("TemporaryFailure"),
] as const;

export const ApiErrors = [
  failure("Validation"),
  failure("Unauthenticated"),
  failure("Forbidden"),
  failure("NotFound"),
  conflict,
  failure("Throttled"),
  failure("TemporaryFailure"),
] as const;
