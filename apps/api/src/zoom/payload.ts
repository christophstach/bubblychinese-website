import { Schema } from "effect";

const TokenSchema = Schema.Struct({
  access_token: Schema.NonEmptyString,
  // The permissions of the app, separated by spaces.
  scope: Schema.optionalKey(Schema.String),
});
// Such as {"reason":"Invalid client_id or client_secret","error":"invalid_client"}.
const TokenErrorSchema = Schema.Struct({ error: Schema.NonEmptyString });
const ApiErrorSchema = Schema.Struct({ code: Schema.Finite });
const MeetingSchema = Schema.Struct({
  // Longer than 32 bits.
  id: Schema.Finite.check(Schema.isInt()),
  join_url: Schema.String.check(
    Schema.makeFilter((value) => URL.parse(value)?.protocol === "https:"),
  ),
});

export const decodeToken = Schema.decodeUnknownResult(TokenSchema);
export const decodeTokenError = Schema.decodeUnknownResult(TokenErrorSchema);
export const decodeApiError = Schema.decodeUnknownResult(ApiErrorSchema);
export const decodeMeeting = Schema.decodeUnknownResult(MeetingSchema);
