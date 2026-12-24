import type {
  Booking,
  BookingTerms,
  Contact,
  DateStatus,
  Exchange,
  FailureTag,
  Lesson,
  LessonKind,
  LessonPackage,
  Me,
  Methods,
  PlannedDate,
  Range,
  RestPlan,
  Role,
  Route,
  RouteInput,
  SeriesDraft,
  Warning,
} from "@bubblychinese/contracts";
import { WARNINGS } from "@bubblychinese/contracts/booking";
import { FAILURE_STATUS } from "@bubblychinese/contracts/constants";

export type Result<T> =
  | { ok: true; value: T }
  // The warnings are what Ines can confirm. Without them, a conflict can't be confirmed away.
  | { ok: false; failure: FailureTag; warnings?: readonly Warning[] };

export type Fields = Record<string, unknown>;
const failed = (failure: FailureTag, warnings?: readonly Warning[]): Result<never> => ({
  ok: false,
  failure,
  ...(warnings === undefined ? {} : { warnings }),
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

// Undefined if one of them has no words here, because nobody can confirm what they can't read.
async function readWarnings(response: Response): Promise<Warning[] | undefined> {
  if (response.status !== FAILURE_STATUS.Conflict) return undefined;
  try {
    const body: unknown = await response.json();
    if (!isFields(body) || !Array.isArray(body.warnings)) return undefined;
    const names: unknown[] = body.warnings;
    const known = names.flatMap((name) => oneOf(WARNINGS, name) ?? []);
    return known.length > 0 && known.length === names.length ? known : undefined;
  } catch {
    return undefined;
  }
}

// Anything unexpected counts as a temporary failure and never reaches the page.
export async function call<T>(
  path: string,
  read: (body: Fields) => T | null,
  init: RequestInit = {},
): Promise<Result<T>> {
  try {
    const response = await fetch(path, { credentials: "same-origin", cache: "no-store", ...init });
    if (!response.ok) return failed(tagFor(response.status), await readWarnings(response));
    const body: unknown = response.status === 204 ? {} : await response.json();
    const value = isFields(body) ? read(body) : null;
    return value === null ? failed("TemporaryFailure") : { ok: true, value };
  } catch {
    return failed("TemporaryFailure");
  }
}
interface SendOptions {
  method?: "POST" | "PATCH";
  key?: string;
  signal?: AbortSignal;
}
export const send = <T>(
  path: string,
  body: object,
  read: (body: Fields) => T | null,
  { method = "POST", key, signal }: SendOptions = {},
) =>
  call(path, read, {
    method,
    signal: signal ?? null,
    headers: { "content-type": "application/json", ...(key ? { "idempotency-key": key } : {}) },
    body: JSON.stringify(body),
  });
export const done = () => true as const;

interface AnyInput {
  params?: Readonly<Record<string, string>>;
  query?: Readonly<Record<string, string | number | undefined>>;
  body?: object;
  key?: string;
  signal?: AbortSignal | undefined;
}
// A request to an endpoint of the contracts. The type check compares the route and all that is
// sent with them. Only the answer is read by hand.
export function request<R extends Route, T>(
  route: R,
  input: RouteInput<R> & AnyInput,
  read: (body: Fields) => T | null,
): Promise<Result<T>> {
  const { params = {}, query = {}, body = {}, key, signal }: AnyInput = input;
  const [method = "", template = ""] = route.split(" ");
  const path = template.replaceAll(/:(\w+)/gu, (_, name: string) =>
    encodeURIComponent(params[name] ?? ""),
  );
  if (method === "POST" || method === "PATCH")
    return send(path, body, read, {
      method,
      ...(key === undefined ? {} : { key }),
      ...(signal === undefined ? {} : { signal }),
    });
  const search = new URLSearchParams(
    Object.entries(query).flatMap(([name, value]) =>
      value === undefined ? [] : [[name, String(value)]],
    ),
  ).toString();
  return call(path + (search === "" ? "" : "?" + search), read, signal ? { signal } : {});
}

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

const KINDS: LessonKind[] = ["call", "trial", "lesson"];
const LESSON_STATES: Lesson["state"][] = ["holding", "booked", "cancelled", "failed"];
const OUTCOMES = ["attended", "missed", "late"] as const;
const COVERS = ["package", "payment", "waiver"] as const;
const CHANGES = ["move", "cancel"] as const;
export function readLesson(body: Fields): Lesson | null {
  const [id, timezone, zoom] = [text(body.id), text(body.timezone), text(body.zoomUrl)];
  const [kind, state] = [oneOf(KINDS, body.kind), oneOf(LESSON_STATES, body.state)];
  const { startsAt, endsAt, freeUntil, outstanding } = body;
  if (id === null || timezone === null || kind === undefined || state === undefined) return null;
  if (typeof startsAt !== "number" || typeof endsAt !== "number") return null;
  if (typeof freeUntil !== "number" || typeof outstanding !== "boolean") return null;
  return {
    id,
    kind,
    startsAt,
    endsAt,
    timezone,
    state,
    outcome: oneOf(OUTCOMES, body.outcome) ?? null,
    changing: oneOf(CHANGES, body.changing) ?? null,
    seriesId: text(body.seriesId),
    covered: oneOf(COVERS, body.covered) ?? null,
    outstanding,
    freeUntil,
    // It becomes a link, so nothing but a web address may pass.
    zoomUrl: zoom !== null && URL.parse(zoom)?.protocol === "https:" ? zoom : null,
  };
}
export const readLessons = (body: Fields) => readAll(body, readLesson);
const readRange = ({ from, to }: Fields): Range | null =>
  typeof from === "number" && typeof to === "number" ? { from, to } : null;
export const readTimes = (body: Fields) => readAll(body, readRange);

const DATE_STATUSES: readonly DateStatus[] = [
  "free",
  "taken",
  "lesson",
  "outside",
  "clock-change",
  "no-lesson",
  "skipped",
];
function readWarningList(value: unknown): Warning[] | null {
  if (!Array.isArray(value)) return null;
  const names: unknown[] = value;
  const known = names.flatMap((name) => oneOf(WARNINGS, name) ?? []);
  return known.length === names.length ? known : null;
}
function readPlannedDate(body: Fields): PlannedDate | null {
  const day = text(body.day);
  const status = oneOf(DATE_STATUSES, body.status);
  const warnings = readWarningList(body.warnings);
  const { startsAt, choices, outstanding } = body;
  if (day === null || status === undefined || warnings === null) return null;
  if (startsAt !== null && typeof startsAt !== "number") return null;
  if (typeof outstanding !== "boolean" || !Array.isArray(choices)) return null;
  if (!choices.every((entry): entry is number => typeof entry === "number")) return null;
  return { day, startsAt, status, choices, outstanding, warnings };
}
export const readPlan = (body: Fields) => readAll(body, readPlannedDate);

function readRestLesson(body: Fields): RestPlan["lessons"][number] | null {
  const id = text(body.id);
  const { startsAt, originalAt, moved, becomes } = body;
  if (id === null || typeof startsAt !== "number" || typeof moved !== "boolean") return null;
  if (originalAt !== null && typeof originalAt !== "number") return null;
  if (becomes !== null && typeof becomes !== "number") return null;
  return { id, startsAt, originalAt, moved, becomes };
}
export function readRestPlan(body: Fields): RestPlan | null {
  const items = readAll(body.lessons, readRestLesson);
  const dates = isFields(body.dates) ? readPlan(body.dates) : null;
  return items === null || dates === null ? null : { lessons: items, dates };
}

// The next page must be Google's own sign-in and nothing else.
export function readGoogleUrl(body: Fields): string | null {
  const url = text(body.url);
  return url !== null && URL.parse(url)?.origin === "https://accounts.google.com" ? url : null;
}

function readTerms({ needsPackage, timezone, lastStart }: Fields): BookingTerms | null {
  const zone = text(timezone);
  return zone !== null && typeof needsPackage === "boolean" && typeof lastStart === "number"
    ? { needsPackage, timezone: zone, lastStart }
    : null;
}

// What the times are for: a new lesson, or one that moves and doesn't count as taken.
export interface Timed {
  kind: LessonKind;
  moving?: string;
}
export type GoogleStart = "sign-in" | "enroll" | "methods";

export const portalClient = {
  me: (signal: AbortSignal) => request("GET /api/v1/me", { signal }, readMe),
  profile: (signal: AbortSignal) => request("GET /api/v1/member/profile", { signal }, readContact),
  packages: (signal: AbortSignal) =>
    request("GET /api/v1/member/packages", { signal }, readPackages),
  lessons: (signal: AbortSignal) => request("GET /api/v1/member/lessons", { signal }, readLessons),
  terms: (signal: AbortSignal) => request("GET /api/v1/member/terms", { signal }, readTerms),
  times: (timed: Timed, range: Range, signal: AbortSignal) =>
    request("GET /api/v1/member/times", { query: { ...timed, ...range }, signal }, readTimes),
  bookLesson: (booking: Booking, key: string) =>
    request(
      "POST /api/v1/member/lessons",
      { body: booking, key },
      (body) => readLessons(body)?.[0] ?? null,
    ),
  bookLessons: (booking: Booking, key: string) =>
    request("POST /api/v1/member/lessons", { body: booking, key }, readLessons),
  planLessons: (draft: SeriesDraft, signal?: AbortSignal) =>
    request("POST /api/v1/member/lessons/plan", { body: draft, signal }, readPlan),
  moveLesson: (id: string, startsAt: number, key: string) =>
    request(
      "POST /api/v1/member/lessons/:id/move",
      { params: { id }, body: { startsAt }, key },
      readLesson,
    ),
  cancelLesson: (id: string, acceptLate: boolean, key: string) =>
    request(
      "POST /api/v1/member/lessons/:id/cancel",
      { params: { id }, body: { acceptLate }, key },
      readLesson,
    ),
  exchange: (token: string) =>
    request("POST /api/v1/invitations/exchange", { body: { token } }, readExchange),
  // Signing in isn't part of the contracts, so nothing checks these paths.
  methods: (signal: AbortSignal) => call("/api/auth/methods", readMethods, { signal }),
  signIn: (email: string, password: string) =>
    send("/api/auth/sign-in/email", { email, password }, done),
  signOut: () => send("/api/auth/sign-out", {}, done),
  startGoogle: (start: GoogleStart) => send("/api/auth/" + start + "/google", {}, readGoogleUrl),
  enroll: (password: string, name?: string) =>
    send("/api/auth/enroll/password", name === undefined ? { password } : { password, name }, done),
  requestRecovery: (email: string) => send("/api/auth/recovery/request", { email }, done),
  completeRecovery: (token: string, password: string) =>
    send("/api/auth/recovery/complete", { token, password }, done),
  setPassword: (password: string) => send("/api/auth/methods/password", { password }, done),
  removeMethod: (method: keyof Methods) => send("/api/auth/methods/unlink", { method }, done),
};
