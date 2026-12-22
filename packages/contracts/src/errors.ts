import { Schema } from "effect";
import { HttpApiSchema } from "effect/http-api";

const failure = <Tag extends string>(tag: Tag, status: number) =>
  Schema.TaggedStruct(tag, { requestId: Schema.String }).pipe(HttpApiSchema.status(status));

export const ApiErrors = [
  failure("Validation", 400),
  failure("Unauthenticated", 401),
  failure("Forbidden", 403),
  failure("NotFound", 404),
  failure("Conflict", 409),
  failure("Throttled", 429),
  failure("TemporaryFailure", 503),
] as const;
