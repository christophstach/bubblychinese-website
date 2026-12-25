import type { Site } from "./identity";

// Free of Effect, so browser code can import these without loading it.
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

// The largest request. A year of special hours takes about 100 KiB, a booking with long goals 6 KiB.
export const MAX_BODY_BYTES: Record<Site, number> = {
  public: 16 * 1024,
  members: 256 * 1024,
  admin: 256 * 1024,
};

// What a request changes for the browser that sent it. After "session", nothing it remembers may
// stay, because it can belong to somebody else.
export type Change = "session" | "data";

export const PASSWORD_LENGTH = { min: 12, max: 128 } as const;

// Without characters that nobody sees, because each would make another address of the same one.
export const EMAIL_PATTERN = /^[^\s@\p{Cc}\p{DI}]+@[^\s@\p{Cc}\p{DI}]+\.[^\s@\p{Cc}\p{DI}]+$/u;
// What a visitor may write.
export const VISITOR_NAME_LENGTH = 80;
export const GOALS_LENGTH = 1000;
// The shortest time a person is expected to take on a public form.
export const MIN_FILL_MS = 2000;
