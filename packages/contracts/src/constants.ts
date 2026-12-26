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

// Maximum length for a same-origin portal return path (?next=).
export const RETURN_PATH_MAX_LENGTH = 500;

const RETURN_ORIGIN = "https://return.invalid";
const PORTAL_ENTRY_PATHS = ["/login", "/activate", "/recover", "/reset"] as const;
const CONTROL_CHARS = /\p{Cc}/u;
const ENCODED_SEPARATORS = /%2f|%5c/iu;

// Accepts only same-origin relative portal paths that can safely follow sign-in.
export function safeReturnPath(raw: string | null | undefined): string | null {
  if (typeof raw !== "string" || raw.length === 0 || raw.length > RETURN_PATH_MAX_LENGTH)
    return null;
  if (!raw.startsWith("/") || raw.startsWith("//") || raw.includes("\\") || raw.includes("#"))
    return null;
  if (CONTROL_CHARS.test(raw)) return null;
  const queryStart = raw.indexOf("?");
  const rawPath = queryStart === -1 ? raw : raw.slice(0, queryStart);
  if (ENCODED_SEPARATORS.test(rawPath)) return null;
  const parsed = URL.parse(raw, RETURN_ORIGIN);
  if (parsed === null || parsed.origin !== RETURN_ORIGIN) return null;
  const { pathname } = parsed;
  if (!pathname.startsWith("/") || pathname.startsWith("//")) return null;
  const lower = pathname.toLowerCase();
  if (lower === "/" || lower === "/api" || lower.startsWith("/api/")) return null;
  if (PORTAL_ENTRY_PATHS.some((entry) => lower === entry || lower.startsWith(entry + "/")))
    return null;
  const normalized = pathname + parsed.search;
  if (normalized.length > RETURN_PATH_MAX_LENGTH) return null;
  return normalized;
}
