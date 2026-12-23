import {
  EnrollPasswordSchema,
  MethodSchema,
  NewPasswordSchema,
  RecoveryRequestSchema,
  RecoverySchema,
  SignInSchema,
  type Portal,
} from "@bubblychinese/contracts";
import { Schema } from "effect";
import { awaitsAdmin } from "./acceptance";
import { bindState, requireAttempt } from "./attempts";
import { authFor } from "./auth";
import { normalizeEmail } from "./db";
import { enrollWithPassword } from "./enrollment";
import { Failure } from "./failure";
import type { ApiEnv } from "./index";
import { limit, limitSignIn, limitSource } from "./limits";
import { methodsOf, requireRecent, setPassword, unlink } from "./methods";
import { completeRecovery, requestRecovery } from "./recovery";
import { report } from "./report";
import { principal } from "./session";

const decodeSignIn = Schema.decodeUnknownSync(SignInSchema);
const decodeEnrollment = Schema.decodeUnknownSync(EnrollPasswordSchema);
const decodeNewPassword = Schema.decodeUnknownSync(NewPasswordSchema);
const decodeMethod = Schema.decodeUnknownSync(MethodSchema);
const decodeRecoveryRequest = Schema.decodeUnknownSync(RecoveryRequestSchema);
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

const noContent = (response?: Response) =>
  new Response(null, {
    status: 204,
    headers: response ? copyCookies(response, new Headers()) : new Headers(),
  });

async function toGoogle(
  request: Request,
  env: ApiEnv,
  portal: Portal,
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
  const state = url === null ? null : new URL(url).searchParams.get("state");
  if (url === null || state === null) throw new Failure("TemporaryFailure");
  return {
    state,
    response: Response.json({ url }, { headers: copyCookies(response, new Headers()) }),
  };
}

async function signInWithGoogle(request: Request, env: ApiEnv, portal: Portal) {
  await limitSource(request, env, "google");
  const pages = { done: "/", failed: "/login" };
  const first = portal === "admin" && (await awaitsAdmin(env));
  const options = first ? { requestSignUp: true } : {};
  return (await toGoogle(request, env, portal, "/sign-in/social", pages, options)).response;
}

async function enrollWithGoogle(request: Request, env: ApiEnv, portal: Portal) {
  await limitSource(request, env, "google");
  const attempt = await requireAttempt(env, request.headers, portal);
  const pages = { done: "/", failed: "/activate" };
  const { state, response } = await toGoogle(request, env, portal, "/sign-in/social", pages, {
    requestSignUp: true,
    loginHint: attempt.email,
  });
  await bindState(env, attempt, state);
  return response;
}

async function linkGoogle(request: Request, env: ApiEnv, portal: Portal) {
  const { me } = await requireRecent(request, env, portal);
  if ((await methodsOf(env, me.userId)).google) throw new Failure("Conflict");
  const pages = { done: "/settings", failed: "/settings" };
  return (await toGoogle(request, env, portal, "/link-social", pages)).response;
}

async function signInWithPassword(request: Request, env: ApiEnv, portal: Portal) {
  const { email, password } = await readBody(request, decodeSignIn);
  await limitSignIn(request, env, email);
  const response = await post(request, env, portal, "/sign-in/email", {
    email: normalizeEmail(email),
    password,
  });
  if (response.ok) return noContent(response);
  if (response.status >= 500) throw new Failure("TemporaryFailure");
  throw new Failure(response.status === 403 ? "Forbidden" : "Unauthenticated");
}

async function finishGoogle(request: Request, env: ApiEnv, portal: Portal) {
  const response = await authFor(env, portal)
    .handler(request)
    .catch((error: unknown) => {
      report("return from Google", error);
      return new Response(null, { status: 500 });
    });
  if (response.status < 400) return response;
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

type Route = (request: Request, env: ApiEnv, portal: Portal) => Promise<Response>;

// Everything the library offers beyond these routes stays closed.
const ROUTES: Record<string, Route> = {
  "POST /sign-in/google": signInWithGoogle,
  "POST /sign-in/email": signInWithPassword,
  "GET /callback/google": finishGoogle,
  "POST /enroll/google": enrollWithGoogle,
  "POST /enroll/password": async (request, env, portal) => {
    await enrollWithPassword(request, env, portal, await readBody(request, decodeEnrollment));
    return noContent();
  },
  "GET /methods": async (request, env, portal) => {
    const { userId } = await principal(request, env, portal);
    return Response.json(await methodsOf(env, userId));
  },
  "POST /methods/google": linkGoogle,
  "POST /methods/password": async (request, env, portal) => {
    const current = await requireRecent(request, env, portal);
    await setPassword(env, current, (await readBody(request, decodeNewPassword)).password);
    return noContent();
  },
  "POST /methods/unlink": async (request, env, portal) => {
    const { me } = await requireRecent(request, env, portal);
    await unlink(env, me.userId, (await readBody(request, decodeMethod)).method);
    return noContent();
  },
  "POST /recovery/request": async (request, env, portal) => {
    const { email } = await readBody(request, decodeRecoveryRequest);
    await limitSource(request, env, "recovery");
    await limit(env.DB, "recovery:target", normalizeEmail(email), env.now());
    await requestRecovery(env, portal, email);
    return noContent();
  },
  "POST /recovery/complete": async (request, env, portal) => {
    const { token, password } = await readBody(request, decodeRecovery);
    await limitSource(request, env, "reset");
    await completeRecovery(env, portal, token, password);
    return noContent();
  },
  "POST /sign-out": async (request, env, portal) => {
    await principal(request, env, portal);
    return noContent(await post(request, env, portal, "/sign-out", {}));
  },
};

export function authRoute(request: Request, env: ApiEnv, portal: Portal): Promise<Response> {
  const path = new URL(request.url).pathname.slice("/api/auth".length);
  const route = ROUTES[request.method + " " + path];
  return route ? route(request, env, portal) : Promise.resolve(new Response(null, { status: 403 }));
}
