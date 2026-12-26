import type {
  Booking,
  Change,
  Checks,
  FailureTag,
  FormCheck,
  LessonKind,
  Methods,
  NextOrder,
  Range,
  Route,
  RouteFailure,
  RouteInput,
  RouteOutput,
  SeriesDraft,
  Warning,
} from "@bubblychinese/contracts";
import { answers } from "@bubblychinese/contracts/answers/portal";
import { FAILURE_STATUS } from "@bubblychinese/contracts/constants";

export type Result<T> =
  | { ok: true; value: T }
  // The warnings are what Ines can confirm. Without them, a conflict can't be confirmed away.
  | { ok: false; failure: FailureTag; warnings?: readonly Warning[] };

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

// Undefined if one of them has no words here, because nobody can confirm what they can't read.
async function readWarnings(
  response: Response,
  explains: (body: unknown) => body is RouteFailure,
): Promise<readonly Warning[] | undefined> {
  if (response.status !== FAILURE_STATUS.Conflict) return undefined;
  const body: unknown = await response.json().catch(() => null);
  const warnings =
    explains(body) && typeof body === "object" && "warnings" in body ? body.warnings : undefined;
  return warnings?.length === 0 ? undefined : warnings;
}

// Anything unexpected counts as a temporary failure and never reaches the page.
async function call<T>(
  path: string,
  accepts: (answer: unknown) => answer is T,
  explains: (body: unknown) => body is RouteFailure,
  init: RequestInit,
): Promise<Result<T>> {
  try {
    const response = await fetch(path, { credentials: "same-origin", cache: "no-store", ...init });
    if (!response.ok)
      return failed(tagFor(response.status), await readWarnings(response, explains));
    const answer: unknown = response.status === 204 ? undefined : await response.json();
    return accepts(answer) ? { ok: true, value: answer } : failed("TemporaryFailure");
  } catch {
    return failed("TemporaryFailure");
  }
}

let onChange = (_change: Change) => {};
// Called after each request that may have changed something.
export function whenChanged(listener: (change: Change) => void): void {
  onChange = listener;
}

interface AnyInput {
  params?: Readonly<Record<string, string>>;
  query?: Readonly<Record<string, string | number | undefined>>;
  body?: object;
  key?: string;
  signal?: AbortSignal | undefined;
}
// Asks the endpoints whose checks are given. They were generated from the contracts, like the types.
// What the API would refuse is never sent, and an answer of another shape counts as a failure.
export const createRequest =
  <Known extends Route>(checks: Checks<Known>) =>
  async <R extends Known>(
    route: R,
    input: RouteInput<R> & AnyInput,
  ): Promise<Result<RouteOutput<R>>> => {
    const check = checks[route];
    if (!check.input(input)) return failed("Validation");
    const { params = {}, query = {}, body = {}, key, signal }: AnyInput = input;
    const [method = "", template = ""] = route.split(" ");
    const path = template.replaceAll(/:(\w+)/gu, (_, name: string) =>
      encodeURIComponent(params[name] ?? ""),
    );
    if (method === "GET") {
      const search = new URLSearchParams(
        Object.entries(query).flatMap(([name, value]) =>
          value === undefined ? [] : [[name, String(value)]],
        ),
      ).toString();
      const address = path + (search === "" ? "" : "?" + search);
      return call(address, check.output, check.failure, { signal: signal ?? null });
    }
    const result = await call(path, check.output, check.failure, {
      method,
      signal: signal ?? null,
      headers: {
        "content-type": "application/json",
        ...(key === undefined ? {} : { "idempotency-key": key }),
      },
      body: JSON.stringify(body),
    });
    // A POST without a key only looks something up, unless its contract says more. A missing answer
    // doesn't mean that nothing happened.
    const changes = check.changes ?? (method === "PATCH" || key !== undefined ? "data" : undefined);
    if (changes !== undefined) onChange(changes);
    return result;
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

// For an address that becomes a link, so nothing but a web address may pass.
export const webAddress = (url: string | null): string | null =>
  url !== null && URL.parse(url)?.protocol === "https:" ? url : null;

// What the times are for: a new lesson, or one that moves and doesn't count as taken.
export interface Timed {
  kind: LessonKind;
  moving?: string;
}

export type GoogleStart = "sign-in" | "enroll" | "methods";

const GOOGLE_STARTS = {
  enroll: "POST /api/auth/enroll/google",
  methods: "POST /api/auth/methods/google",
} as const satisfies Record<Exclude<GoogleStart, "sign-in">, Route>;
const done = (asked: Promise<Result<void>>) => pick(asked, () => true as const);

const request = createRequest(answers);
export const portalClient = {
  me: (signal: AbortSignal) => request("GET /api/v1/me", { signal }),
  profile: (signal: AbortSignal) => request("GET /api/v1/member/profile", { signal }),
  expiring: (signal: AbortSignal) => request("GET /api/v1/member/expiring", { signal }),
  packages: (signal: AbortSignal) => request("GET /api/v1/member/packages", { signal }),
  orders: (signal: AbortSignal) => request("GET /api/v1/member/orders", { signal }),
  placeOrder: (order: NextOrder, key: string) =>
    request("POST /api/v1/member/orders", { body: order, key }),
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
  methods: (signal: AbortSignal) => request("GET /api/auth/methods", { signal }),
  signIn: (email: string, password: string) =>
    done(request("POST /api/auth/sign-in/email", { body: { email, password } })),
  signOut: () => done(request("POST /api/auth/sign-out", {})),
  startGoogle: (start: GoogleStart, next?: string) =>
    pick(
      start === "sign-in"
        ? request("POST /api/auth/sign-in/google", {
            body: next === undefined ? {} : { next },
          })
        : request(GOOGLE_STARTS[start], {}),
      ({ url }) => url,
    ),
  enroll: (password: string, name?: string) =>
    done(
      request("POST /api/auth/enroll/password", {
        body: name === undefined ? { password } : { password, name },
      }),
    ),
  requestRecovery: (email: string, form: FormCheck) =>
    done(request("POST /api/auth/recovery/request", { body: { email, form } })),
  completeRecovery: (token: string, password: string) =>
    done(request("POST /api/auth/recovery/complete", { body: { token, password } })),
  setPassword: (password: string) =>
    done(request("POST /api/auth/methods/password", { body: { password } })),
  removeMethod: (method: keyof Methods) =>
    done(request("POST /api/auth/methods/unlink", { body: { method } })),
};
