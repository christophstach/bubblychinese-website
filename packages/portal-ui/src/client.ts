import type { FailureTag } from "@bubblychinese/contracts";
import type { Contact, Exchange, LessonPackage, Me, Methods, Role } from "@bubblychinese/contracts";
import { FAILURE_STATUS } from "@bubblychinese/contracts/constants";

export type Result<T> = { ok: true; value: T } | { ok: false; failure: FailureTag };

export type Fields = Record<string, unknown>;
const failed = (failure: FailureTag): { ok: false; failure: FailureTag } => ({
  ok: false,
  failure,
});
const TAGS: FailureTag[] = [
  "Validation",
  "Unauthenticated",
  "Forbidden",
  "NotFound",
  "Conflict",
  "Throttled",
];
const tagFor = (status: number) =>
  TAGS.find((tag) => FAILURE_STATUS[tag] === status) ?? "TemporaryFailure";

export const isFields = (value: unknown): value is Fields =>
  typeof value === "object" && value !== null;
export const text = (value: unknown) => (typeof value === "string" ? value : null);

export const oneOf = <T extends string>(allowed: readonly T[], value: unknown) =>
  allowed.find((entry) => entry === value);
// Reads every entry or, if one is wrong, nothing.
export function readAll<T>(value: unknown, read: (entry: Fields) => T | null): T[] | null {
  if (!Array.isArray(value)) return null;
  const entries = value.flatMap((entry: unknown) => (isFields(entry) ? (read(entry) ?? []) : []));
  return entries.length === value.length ? entries : null;
}

// Anything unexpected counts as a temporary failure and never reaches the page.
export async function call<T>(
  path: string,
  read: (body: Fields) => T | null,
  init: RequestInit = {},
): Promise<Result<T>> {
  try {
    const response = await fetch(path, { credentials: "same-origin", cache: "no-store", ...init });
    if (!response.ok) return failed(tagFor(response.status));
    const body: unknown = response.status === 204 ? {} : await response.json();
    const value = isFields(body) ? read(body) : null;
    return value === null ? failed("TemporaryFailure") : { ok: true, value };
  } catch {
    return failed("TemporaryFailure");
  }
}
export const send = <T>(
  path: string,
  body: object,
  read: (body: Fields) => T | null,
  { method = "POST", key }: { method?: "POST" | "PATCH"; key?: string } = {},
) =>
  call(path, read, {
    method,
    headers: { "content-type": "application/json", ...(key ? { "idempotency-key": key } : {}) },
    body: JSON.stringify(body),
  });
export const done = () => true as const;

const isRole = (value: unknown): value is Role => value === "member" || value === "admin";
function readMe(body: Fields): Me | null {
  const userId = text(body.userId);
  const { portal, roles } = body;
  if (userId === null || (portal !== "members" && portal !== "admin") || !Array.isArray(roles))
    return null;
  return {
    userId,
    portal,
    roles: roles.filter((role) => isRole(role)),
    studentId: text(body.studentId),
  };
}
export function readContact(body: Fields): Contact | null {
  const [id, name, email] = [text(body.id), text(body.name), text(body.email)];
  return id === null || name === null || email === null ? null : { id, name, email };
}
const readMethods = ({ google, password }: Fields): Methods | null =>
  typeof google === "boolean" && typeof password === "boolean" ? { google, password } : null;
function readExchange(body: Fields): Exchange | null {
  const email = text(body.email);
  return email !== null && typeof body.expiresAt === "number"
    ? { email, expiresAt: body.expiresAt }
    : null;
}
function readPackage(body: Fields): LessonPackage | null {
  const [id, startsOn, lastDay] = [text(body.id), text(body.startsOn), text(body.lastDay)];
  const { granted, available, expired } = body;
  if (id === null || startsOn === null || lastDay === null) return null;
  if (typeof granted !== "number" || typeof available !== "number" || typeof expired !== "boolean")
    return null;
  return { id, reference: text(body.reference), granted, available, startsOn, lastDay, expired };
}
export const readPackages = (body: Fields) => readAll(body, readPackage);
// The next page must be Google's own sign-in and nothing else.
export function readGoogleUrl(body: Fields): string | null {
  const url = text(body.url);
  return url !== null && URL.parse(url)?.origin === "https://accounts.google.com" ? url : null;
}

export type GoogleStart = "sign-in" | "enroll" | "methods";

export const portalClient = {
  me: (signal: AbortSignal) => call("/api/v1/me", readMe, { signal }),
  profile: (signal: AbortSignal) => call("/api/v1/member/profile", readContact, { signal }),
  packages: (signal: AbortSignal) => call("/api/v1/member/packages", readPackages, { signal }),
  methods: (signal: AbortSignal) => call("/api/auth/methods", readMethods, { signal }),
  signIn: (email: string, password: string) =>
    send("/api/auth/sign-in/email", { email, password }, done),
  signOut: () => send("/api/auth/sign-out", {}, done),
  startGoogle: (start: GoogleStart) => send("/api/auth/" + start + "/google", {}, readGoogleUrl),
  exchange: (token: string) => send("/api/v1/invitations/exchange", { token }, readExchange),
  enroll: (password: string, name?: string) =>
    send("/api/auth/enroll/password", name === undefined ? { password } : { password, name }, done),
  requestRecovery: (email: string) => send("/api/auth/recovery/request", { email }, done),
  completeRecovery: (token: string, password: string) =>
    send("/api/auth/recovery/complete", { token, password }, done),
  setPassword: (password: string) => send("/api/auth/methods/password", { password }, done),
  removeMethod: (method: keyof Methods) => send("/api/auth/methods/unlink", { method }, done),
};
