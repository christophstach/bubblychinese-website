import type {
  Booking,
  FailureTag,
  LessonKind,
  Methods,
  Range,
  Route,
  RouteInput,
  RouteOutput,
  SeriesDraft,
  Warning,
} from "@bubblychinese/contracts";
import { answers } from "@bubblychinese/contracts/answers/portal";
import { WARNINGS } from "@bubblychinese/contracts/booking";
import { FAILURE_STATUS } from "@bubblychinese/contracts/constants";
import { matches, type Shape } from "@bubblychinese/contracts/shape";

export type Result<T> =
  | { ok: true; value: T }
  // The warnings are what Ines can confirm. Without them, a conflict can't be confirmed away.
  | { ok: false; failure: FailureTag; warnings?: readonly Warning[] };

type Fields = Record<string, unknown>;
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

const isFields = (value: unknown): value is Fields => typeof value === "object" && value !== null;
const text = (value: unknown) => (typeof value === "string" ? value : null);

const oneOf = <T extends string>(allowed: readonly T[], value: unknown) =>
  allowed.find((entry) => entry === value);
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
async function call<T>(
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
const send = <T>(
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
const done = () => true as const;

let onChange = () => {};
// Called after each request that may have changed something.
export function whenChanged(listener: () => void): void {
  onChange = listener;
}

interface AnyInput {
  params?: Readonly<Record<string, string>>;
  query?: Readonly<Record<string, string | number | undefined>>;
  body?: object;
  key?: string;
  signal?: AbortSignal | undefined;
}
// Asks the endpoints whose answers are given. The type check compares the route and all that is
// sent with the contracts. An answer that doesn't have their shape counts as a failure.
export const createRequest =
  <Known extends Route>(shapes: Readonly<Record<Known, Shape>>) =>
  <R extends Known>(route: R, input: RouteInput<R> & AnyInput): Promise<Result<RouteOutput<R>>> => {
    const { params = {}, query = {}, body = {}, key, signal }: AnyInput = input;
    const [method = "", template = ""] = route.split(" ");
    const path = template.replaceAll(/:(\w+)/gu, (_, name: string) =>
      encodeURIComponent(params[name] ?? ""),
    );
    const read = (answer: Fields): RouteOutput<R> | null =>
      // The shape was generated from the same schema as the type.
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion
      matches(shapes[route], answer) ? (answer as RouteOutput<R>) : null;
    if (method === "POST" || method === "PATCH") {
      const sent = send(path, body, read, {
        method,
        ...(key === undefined ? {} : { key }),
        ...(signal === undefined ? {} : { signal }),
      });
      // A POST without a key only looks something up. A missing answer doesn't mean that nothing
      // happened.
      return method === "POST" && key === undefined
        ? sent
        : sent.then((result) => {
            onChange();
            return result;
          });
    }
    const search = new URLSearchParams(
      Object.entries(query).flatMap(([name, value]) =>
        value === undefined ? [] : [[name, String(value)]],
      ),
    ).toString();
    return call(path + (search === "" ? "" : "?" + search), read, signal ? { signal } : {});
  };
// Takes what is needed out of an answer. Null counts as a failure.
export async function pick<T, U>(
  asked: Promise<Result<T>>,
  take: (value: T) => U | null | undefined,
): Promise<Result<U>> {
  const result = await asked;
  if (!result.ok) return result;
  const value = take(result.value);
  return value === null || value === undefined ? failed("TemporaryFailure") : { ok: true, value };
}

const readMethods = ({ google, password }: Fields): Methods | null =>
  typeof google === "boolean" && typeof password === "boolean" ? { google, password } : null;

// The next page must be Google's own sign-in and nothing else.
export const googleUrl = ({ url }: Fields): string | null => {
  const address = text(url);
  return address !== null && URL.parse(address)?.origin === "https://accounts.google.com"
    ? address
    : null;
};
// For an address that becomes a link, so nothing but a web address may pass.
export const webAddress = (url: string | null): string | null =>
  url !== null && URL.parse(url)?.protocol === "https:" ? url : null;

// What the times are for: a new lesson, or one that moves and doesn't count as taken.
export interface Timed {
  kind: LessonKind;
  moving?: string;
}

export type GoogleStart = "sign-in" | "enroll" | "methods";

const request = createRequest(answers);
export const portalClient = {
  me: (signal: AbortSignal) => request("GET /api/v1/me", { signal }),
  profile: (signal: AbortSignal) => request("GET /api/v1/member/profile", { signal }),
  expiring: (signal: AbortSignal) => request("GET /api/v1/member/expiring", { signal }),
  packages: (signal: AbortSignal) => request("GET /api/v1/member/packages", { signal }),
  lessons: (signal: AbortSignal) => request("GET /api/v1/member/lessons", { signal }),
  terms: (signal: AbortSignal) => request("GET /api/v1/member/terms", { signal }),
  times: (timed: Timed, range: Range, signal: AbortSignal) =>
    request("GET /api/v1/member/times", { query: { ...timed, ...range }, signal }),
  bookLesson: (booking: Booking, key: string) =>
    pick(request("POST /api/v1/member/lessons", { body: booking, key }), ([lesson]) => lesson),
  bookLessons: (booking: Booking, key: string) =>
    request("POST /api/v1/member/lessons", { body: booking, key }),
  planLessons: (draft: SeriesDraft, signal?: AbortSignal) =>
    request("POST /api/v1/member/lessons/plan", { body: draft, signal }),
  moveLesson: (id: string, startsAt: number, key: string) =>
    request("POST /api/v1/member/lessons/:id/move", { params: { id }, body: { startsAt }, key }),
  cancelLesson: (id: string, acceptLate: boolean, key: string) =>
    request("POST /api/v1/member/lessons/:id/cancel", {
      params: { id },
      body: { acceptLate },
      key,
    }),
  exchange: (token: string) => request("POST /api/v1/invitations/exchange", { body: { token } }),
  // Signing in isn't part of the contracts, so nothing checks these paths.
  methods: (signal: AbortSignal) => call("/api/auth/methods", readMethods, { signal }),
  signIn: (email: string, password: string) =>
    send("/api/auth/sign-in/email", { email, password }, done),
  signOut: () => send("/api/auth/sign-out", {}, done),
  startGoogle: (start: GoogleStart) => send("/api/auth/" + start + "/google", {}, googleUrl),
  enroll: (password: string, name?: string) =>
    send("/api/auth/enroll/password", name === undefined ? { password } : { password, name }, done),
  requestRecovery: (email: string) => send("/api/auth/recovery/request", { email }, done),
  completeRecovery: (token: string, password: string) =>
    send("/api/auth/recovery/complete", { token, password }, done),
  setPassword: (password: string) => send("/api/auth/methods/password", { password }, done),
  removeMethod: (method: keyof Methods) => send("/api/auth/methods/unlink", { method }, done),
};
