import {
  AuthGroup,
  EnrollPasswordSchema,
  GoogleSignInSchema,
  GoogleUrlSchema,
  MethodSchema,
  NavigationGroup,
  NewPasswordSchema,
  RecoveryFormSchema,
  RecoverySchema,
  SignInSchema,
  safeReturnPath,
  type Methods,
  type Portal,
} from "@bubblychinese/contracts";
import { Schema } from "effect";
import { awaitsAdmin } from "./acceptance";
import { bindState, requireAttempt } from "./attempts";
import { authFor } from "./auth";
import { normalizeEmail } from "./db";
import { enrollWithPassword } from "./enrollment";
import { Failure } from "./failure";
import { checkForm } from "./formCheck";
import type { ApiEnv } from "./index";
import { DAY_MS, limit, limitSignIn, limitSource } from "./limits";
import { methodsOf, requireRecent, setPassword, unlink } from "./methods";
import { completeRecovery, requestRecovery } from "./recovery";
import { tagOf, reportNow } from "./report";
import type { Current } from "./session";

const routeOf = ({ method, path }: { method: string; path: string }) => method + " " + path;
export const GOOGLE_RETURN = routeOf(NavigationGroup.endpoints.googleReturn);
// Everything the library offers beyond these routes stays closed.
export const AUTH_ROUTES: ReadonlySet<string> = new Set([
  ...Object.values(AuthGroup.endpoints).map((endpoint) => routeOf(endpoint)),
  GOOGLE_RETURN,
]);

// For each address, so that a stranger can't use up the day's emails with one of them.
const RECOVERIES_A_DAY = 5;

export interface AuthCall {
  request: Request;
  env: ApiEnv;
  portal: Portal;
  // Sent with the answer exactly as the library wrote them.
  cookies: string[];
}

const isGoogleUrl = Schema.is(GoogleUrlSchema);
const decodeSignIn = Schema.decodeUnknownSync(SignInSchema);
const decodeGoogleSignIn = Schema.decodeUnknownSync(GoogleSignInSchema);
const decodeEnrollment = Schema.decodeUnknownSync(EnrollPasswordSchema);
const decodeNewPassword = Schema.decodeUnknownSync(NewPasswordSchema);
const decodeMethod = Schema.decodeUnknownSync(MethodSchema);
const decodeRecoveryRequest = Schema.decodeUnknownSync(RecoveryFormSchema);
const decodeRecovery = Schema.decodeUnknownSync(RecoverySchema);

function copyCookies(from: Response, headers: Headers) {
  for (const cookie of from.headers.getSetCookie()) headers.append("set-cookie", cookie);
  return headers;
}

// Builds the library request here, so callers cannot pass any of its options.
function post(request: Request, env: ApiEnv, portal: Portal, path: string, body: object) {
  const headers = new Headers(request.headers);
  headers.set("content-type", "application/json");
  headers.delete("content-length");
  return authFor(env, portal).handler(
    new Request(env.ORIGINS[portal] + "/api/auth" + path, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
    }),
  );
}

async function readBody<A>(request: Request, decode: (input: unknown) => A): Promise<A> {
  try {
    return decode(await request.json());
  } catch {
    throw new Failure("Validation");
  }
}

async function readOptionalBody<A>(
  request: Request,
  decode: (input: unknown) => A,
  empty: A,
): Promise<A> {
  const text = await request.text();
  if (text.trim() === "") return empty;
  try {
    return decode(JSON.parse(text));
  } catch {
    throw new Failure("Validation");
  }
}

async function toGoogle(
  { request, env, portal }: AuthCall,
  path: string,
  pages: { done: string; failed: string },
  options: object = {},
) {
  const origin = env.ORIGINS[portal];
  const response = await post(request, env, portal, path, {
    provider: "google",
    callbackURL: origin + pages.done,
    errorCallbackURL: origin + pages.failed,
    ...options,
  });
  const url = response.headers.get("location");
  if (!isGoogleUrl(url)) throw new Failure("TemporaryFailure");
  const state = new URL(url).searchParams.get("state");
  if (state === null) throw new Failure("TemporaryFailure");
  return { url, state, cookies: response.headers.getSetCookie() };
}

export async function signInWithGoogle(call: AuthCall): Promise<{ url: string }> {
  const { request, env, portal } = call;
  await limitSource(request, env, "google");
  const { next } = await readOptionalBody(request, decodeGoogleSignIn, {});
  const target = safeReturnPath(next);
  const pages = {
    done: target ?? "/",
    failed: target === null ? "/login" : "/login?next=" + encodeURIComponent(target),
  };
  const first = portal === "admin" && (await awaitsAdmin(env));
  const options = first ? { requestSignUp: true } : {};
  const { url, cookies } = await toGoogle(call, "/sign-in/social", pages, options);
  call.cookies.push(...cookies);
  return { url };
}

export async function enrollWithGoogle(call: AuthCall): Promise<{ url: string }> {
  const { request, env, portal } = call;
  await limitSource(request, env, "google");
  const attempt = await requireAttempt(env, request.headers, portal);
  const pages = { done: "/", failed: "/activate" };
  const { url, state, cookies } = await toGoogle(call, "/sign-in/social", pages, {
    requestSignUp: true,
    loginHint: attempt.email,
  });
  await bindState(env, attempt, state);
  call.cookies.push(...cookies);
  return { url };
}

export async function linkGoogle(call: AuthCall, current: Current): Promise<{ url: string }> {
  const { env } = call;
  requireRecent(env, current);
  if ((await methodsOf(env, current.me.userId)).google) throw new Failure("Conflict");
  const pages = { done: "/settings", failed: "/settings" };
  const { url, cookies } = await toGoogle(call, "/link-social", pages);
  call.cookies.push(...cookies);
  return { url };
}

export async function signInWithPassword(call: AuthCall): Promise<void> {
  const { request, env, portal } = call;
  const { email, password } = await readBody(request, decodeSignIn);
  await limitSignIn(request, env, email);
  const response = await post(request, env, portal, "/sign-in/email", {
    email: normalizeEmail(email),
    password,
  });
  if (response.ok) {
    call.cookies.push(...response.headers.getSetCookie());
    return;
  }
  if (response.status >= 500) throw new Failure("TemporaryFailure");
  throw new Failure(response.status === 403 ? "Forbidden" : "Unauthenticated");
}

export async function signOut({ request, env, portal, cookies }: AuthCall): Promise<void> {
  const response = await post(request, env, portal, "/sign-out", {});
  cookies.push(...response.headers.getSetCookie());
}

export async function enroll({ request, env, portal }: AuthCall): Promise<void> {
  await enrollWithPassword(request, env, portal, await readBody(request, decodeEnrollment));
}

export const readMethods = ({ env }: AuthCall, { me }: Current): Promise<Methods> =>
  methodsOf(env, me.userId);

export async function savePassword({ request, env }: AuthCall, current: Current): Promise<void> {
  requireRecent(env, current);
  await setPassword(env, current, (await readBody(request, decodeNewPassword)).password);
}

export async function removeMethod({ request, env }: AuthCall, current: Current): Promise<void> {
  requireRecent(env, current);
  await unlink(env, current.me.userId, (await readBody(request, decodeMethod)).method);
}

export async function startRecovery({ request, env, portal }: AuthCall): Promise<void> {
  const { email, form } = await readBody(request, decodeRecoveryRequest);
  await limitSource(request, env, "recovery");
  await limit(env.DB, "recovery:target", normalizeEmail(email), env.now());
  checkForm(form);
  // After the form check, so that a simple bot can't use up somebody's requests. The address
  // isn't looked up, so the answer is the same with and without an account.
  await limit(env.DB, "recovery:day", normalizeEmail(email), env.now(), RECOVERIES_A_DAY, DAY_MS);
  await requestRecovery(env, portal, email);
}

export async function finishRecovery({ request, env, portal }: AuthCall): Promise<void> {
  const { token, password } = await readBody(request, decodeRecovery);
  await limitSource(request, env, "reset");
  await completeRecovery(env, portal, token, password);
}

// The library catches these itself and only tells the browser. Others are the visitor's doing.
const FAULTS: ReadonlySet<string> = new Set([
  "internal_server_error",
  "unable_to_create_user",
  "unable_to_get_user_info",
]);

// Google sends the browser itself here, so every answer is a redirect.
export async function finishGoogle(request: Request, env: ApiEnv, portal: Portal) {
  const response = await authFor(env, portal)
    .handler(request)
    .catch((error: unknown) => {
      reportNow("Auth.returnFromGoogle", tagOf(error));
      return new Response(null, { status: 500 });
    });
  if (response.status < 400) {
    const target = URL.parse(response.headers.get("location") ?? "", env.ORIGINS[portal]);
    if (FAULTS.has(target?.searchParams.get("error") ?? ""))
      reportNow("Auth.returnFromGoogle", "TemporaryFailure");
    return response;
  }
  const body: unknown = await response.json().catch(() => null);
  const code =
    typeof body === "object" && body !== null && "code" in body && typeof body.code === "string"
      ? body.code
      : "sign_in_failed";
  const page = code.startsWith("invitation_") ? "/activate" : "/login";
  const location = env.ORIGINS[portal] + page + "?error=" + encodeURIComponent(code.toLowerCase());
  return new Response(null, {
    status: 302,
    headers: copyCookies(response, new Headers({ location })),
  });
}
