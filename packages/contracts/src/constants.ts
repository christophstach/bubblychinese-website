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

export const PASSWORD_LENGTH = { min: 12, max: 128 } as const;

export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/u;
// What a visitor may write about their goals.
export const GOALS_LENGTH = 1000;
