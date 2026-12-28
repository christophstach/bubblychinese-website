import { Result, Schema } from "effect";

const EventTimeSchema = Schema.Struct({
  dateTime: Schema.optionalKey(Schema.String),
  date: Schema.optionalKey(Schema.String),
  timeZone: Schema.optionalKey(Schema.String),
});
const AttendeeSchema = Schema.Struct({
  email: Schema.String,
  responseStatus: Schema.optionalKey(Schema.String),
});

export const GoogleEventSchema = Schema.Struct({
  id: Schema.String,
  // A deleted event can still be read. It is "cancelled".
  status: Schema.optionalKey(Schema.String),
  summary: Schema.optionalKey(Schema.String),
  description: Schema.optionalKey(Schema.String),
  location: Schema.optionalKey(Schema.String),
  start: Schema.optionalKey(EventTimeSchema),
  end: Schema.optionalKey(EventTimeSchema),
  recurrence: Schema.optionalKey(Schema.mutable(Schema.Array(Schema.String))),
  recurringEventId: Schema.optionalKey(Schema.String),
  originalStartTime: Schema.optionalKey(EventTimeSchema),
  attendees: Schema.optionalKey(Schema.mutable(Schema.Array(AttendeeSchema))),
  transparency: Schema.optionalKey(Schema.String),
  visibility: Schema.optionalKey(Schema.String),
  guestsCanModify: Schema.optionalKey(Schema.Boolean),
  guestsCanInviteOthers: Schema.optionalKey(Schema.Boolean),
});
export type GoogleEvent = typeof GoogleEventSchema.Type;

// Kept with the job, so that a later run goes on where this one ended.
export const ProgressSchema = Schema.Struct({
  // new: nothing was sent to Google yet. sent: something may have been.
  // ending: all new events of a changed series exist, and its old ones may be gone already.
  step: Schema.mutableKey(Schema.Literals(["new", "sent", "ending"])),
  // Until then a write without an answer may still arrive, so nothing counts as missing.
  landedBy: Schema.mutableKey(Schema.Finite),
  // New events that Google has.
  live: Schema.mutableKey(Schema.mutable(Schema.Array(Schema.String))),
  // Set once the job has failed: the events that still have to go.
  undo: Schema.mutableKey(Schema.NullOr(Schema.mutable(Schema.Array(Schema.String)))),
  // Old events that are gone.
  ended: Schema.mutableKey(Schema.mutable(Schema.Array(Schema.String))),
  // Zoom, not Google, stood in the way of the last attempt.
  lacksLink: Schema.optionalKey(Schema.mutableKey(Schema.Boolean)),
});
export type Progress = typeof ProgressSchema.Type;

const RangeSchema = Schema.Struct({ from: Schema.Finite, to: Schema.Finite });
export const PackageMoveSchema = Schema.Struct({
  lessonId: Schema.String,
  from: Schema.NullOr(Schema.String),
  to: Schema.NullOr(Schema.String),
});
export type PackageMove = typeof PackageMoveSchema.Type;

const CreateJobSchema = Schema.Struct({
  kind: Schema.Literal("create"),
  seriesId: Schema.NullOr(Schema.String),
  lessonIds: Schema.mutable(Schema.Array(Schema.String)),
  events: Schema.mutable(Schema.Array(GoogleEventSchema)),
});
// With packages, the lesson changes from one to the other and is reserved in both until the move
// is over. Null is no package, which leaves the lesson outstanding.
const MoveJobSchema = Schema.Struct({
  kind: Schema.Literal("move"),
  lessonId: Schema.String,
  from: RangeSchema,
  to: RangeSchema,
  packages: Schema.optionalKey(
    Schema.Struct({ from: Schema.NullOr(Schema.String), to: Schema.NullOr(Schema.String) }),
  ),
});
const CancelJobSchema = Schema.Struct({
  kind: Schema.Literal("cancel"),
  lessonId: Schema.String,
});
// The new slots carry this job's ID as their change_id. queueJob fills in the lessons. Those that
// change their package are listed, and reserved in both like a lesson that moves alone.
const RestJobSchema = Schema.Struct({
  kind: Schema.Literal("rest"),
  seriesId: Schema.String,
  from: Schema.Finite,
  events: Schema.mutable(Schema.Array(GoogleEventSchema)),
  packages: Schema.optionalKey(Schema.mutable(Schema.Array(PackageMoveSchema))),
  lessonIds: Schema.optionalKey(Schema.mutable(Schema.Array(Schema.String))),
});
// Writes the link that its booking has now to one event. With own rooms, that is a room of its own.
const ZoomJobSchema = Schema.Struct({
  kind: Schema.Literal("zoom"),
  eventId: Schema.String,
});

// Every write to Ines's calendar is one of these. It is committed together with the lessons it is
// about and runs right afterwards. The schedule repeats what is left.
export const JobSchema = Schema.Union([
  CreateJobSchema,
  MoveJobSchema,
  CancelJobSchema,
  RestJobSchema,
  ZoomJobSchema,
]);
export type Job = typeof JobSchema.Type;

export type JobState = "queued" | "unclear" | "done" | "failed";

const optionalProgress = { progress: Schema.optionalKey(ProgressSchema) };
const PersistedJobSchema = Schema.Union([
  Schema.Struct({ ...CreateJobSchema.fields, ...optionalProgress }),
  Schema.Struct({ ...MoveJobSchema.fields, ...optionalProgress }),
  Schema.Struct({ ...CancelJobSchema.fields, ...optionalProgress }),
  Schema.Struct({ ...RestJobSchema.fields, ...optionalProgress }),
  Schema.Struct({ ...ZoomJobSchema.fields, ...optionalProgress }),
]);

const WatchPageSchema = Schema.Struct({
  token: Schema.NonEmptyString,
  startedAt: Schema.Finite,
  from: Schema.Finite,
  to: Schema.Finite,
}).check(Schema.makeFilter(({ from, to }) => to > from));
export type WatchPage = typeof WatchPageSchema.Type;

const TokenErrorSchema = Schema.Struct({
  error: Schema.Literal("invalid_grant"),
});
const TokenResponseSchema = Schema.Struct({
  access_token: Schema.NonEmptyString,
  refresh_token: Schema.optionalKey(Schema.String),
  scope: Schema.optionalKey(Schema.String),
});
const GoogleErrorSchema = Schema.Struct({
  error: Schema.Struct({
    errors: Schema.Array(Schema.Struct({ reason: Schema.optionalKey(Schema.String) })),
  }),
});
const CalendarListResponseSchema = Schema.Struct({
  items: Schema.optionalKey(
    Schema.Array(
      Schema.Struct({
        id: Schema.String,
        summary: Schema.optionalKey(Schema.String),
        summaryOverride: Schema.optionalKey(Schema.String),
        primary: Schema.optionalKey(Schema.Boolean),
      }),
    ),
  ),
});
const FreeBusyResponseSchema = Schema.Struct({
  calendars: Schema.Record(Schema.String, Schema.Unknown),
});
const FreeBusyCalendarSchema = Schema.Struct({
  busy: Schema.Array(Schema.Struct({ start: Schema.String, end: Schema.String })),
  errors: Schema.optionalKey(Schema.Unknown),
});
const EventListResponseSchema = Schema.Struct({
  timeZone: Schema.String,
  items: Schema.optionalKey(Schema.Array(GoogleEventSchema)),
  nextPageToken: Schema.optionalKey(Schema.NonEmptyString),
});

// Holds no raw payload or field value, because persisted jobs can contain visitor links.
export class InvalidJobPayloadError extends Error {
  override readonly name = "InvalidJobPayloadError";
  constructor() {
    super("Invalid calendar job payload");
  }
}

export class InvalidWatchPageError extends Error {
  override readonly name = "InvalidWatchPageError";
  constructor() {
    super("Invalid calendar watch page");
  }
}

const decodePersistedJob = Schema.decodeUnknownResult(PersistedJobSchema);
const decodeWatchPageValue = Schema.decodeUnknownResult(WatchPageSchema);

export const decodeTokenError = Schema.decodeUnknownResult(TokenErrorSchema);
export const decodeTokenResponse = Schema.decodeUnknownResult(TokenResponseSchema);
export const decodeGoogleError = Schema.decodeUnknownResult(GoogleErrorSchema);
export const decodeCalendarList = Schema.decodeUnknownResult(CalendarListResponseSchema);
export const decodeFreeBusyResponse = Schema.decodeUnknownResult(FreeBusyResponseSchema);
export const decodeFreeBusyCalendar = Schema.decodeUnknownResult(FreeBusyCalendarSchema);
export const decodeEventList = Schema.decodeUnknownResult(EventListResponseSchema);
export const decodeGoogleEvent = Schema.decodeUnknownResult(GoogleEventSchema);

function parseJson(raw: string, onInvalid: () => Error): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    throw onInvalid();
  }
}

export function decodeJob(raw: string): Job & { progress?: Progress } {
  const decoded = decodePersistedJob(parseJson(raw, () => new InvalidJobPayloadError()));
  if (Result.isFailure(decoded)) throw new InvalidJobPayloadError();
  return decoded.success;
}

const isEmptyObject = (value: unknown): boolean =>
  typeof value === "object" &&
  value !== null &&
  !Array.isArray(value) &&
  Object.keys(value).length === 0;

// Completed and failed jobs scrub their payload to {} so visitor links don't linger.
export function decodeStoredJob(
  raw: string,
  state: JobState,
): (Job & { progress?: Progress }) | null {
  const parsed = parseJson(raw, () => new InvalidJobPayloadError());
  if ((state === "done" || state === "failed") && isEmptyObject(parsed)) return null;
  const decoded = decodePersistedJob(parsed);
  if (Result.isFailure(decoded)) throw new InvalidJobPayloadError();
  return decoded.success;
}

export function decodeWatchPage(raw: string): WatchPage {
  const decoded = decodeWatchPageValue(parseJson(raw, () => new InvalidWatchPageError()));
  if (Result.isFailure(decoded)) throw new InvalidWatchPageError();
  return decoded.success;
}
