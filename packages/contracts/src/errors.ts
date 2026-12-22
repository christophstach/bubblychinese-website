import { Schema } from "effect";
import { HttpApiSchema } from "effect/http-api";

import { FAILURE_STATUS, type FailureTag } from "./constants";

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
