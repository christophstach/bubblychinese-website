import type { Portal } from "@bubblychinese/contracts";
import { bindState, requireAttempt } from "./attempts";
import { authFor } from "./auth";
import { Failure } from "./failure";
import type { ApiEnv } from "./index";
import { limit } from "./limits";
import { principal } from "./session";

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

async function startGoogle(request: Request, env: ApiEnv, portal: Portal, enrolling: boolean) {
  await limit(
    env.DB,
    "google:source",
    request.headers.get("x-academy-source") ?? "unknown",
    env.now(),
  );
  const attempt = enrolling ? await requireAttempt(env, request.headers, portal) : null;
  const origin = env.ORIGINS[portal];
  const response = await post(request, env, portal, "/sign-in/social", {
    provider: "google",
    callbackURL: origin + "/",
    errorCallbackURL: origin + (enrolling ? "/activate" : "/login"),
    ...(attempt ? { requestSignUp: true, loginHint: attempt.email } : {}),
  });
  const location = response.headers.get("location");
  const state = location === null ? null : new URL(location).searchParams.get("state");
  if (location === null || state === null) throw new Failure("TemporaryFailure");
  if (attempt) await bindState(env, attempt, state);
  return Response.json({ url: location }, { headers: copyCookies(response, new Headers()) });
}

async function finishGoogle(request: Request, env: ApiEnv, portal: Portal) {
  const response = await authFor(env, portal).handler(request);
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

export async function authRoute(request: Request, env: ApiEnv, portal: Portal): Promise<Response> {
  switch (request.method + " " + new URL(request.url).pathname) {
    case "POST /api/auth/sign-in/google":
      return startGoogle(request, env, portal, false);
    case "POST /api/auth/enroll/google":
      return startGoogle(request, env, portal, true);
    case "GET /api/auth/callback/google":
      return finishGoogle(request, env, portal);
    case "POST /api/auth/sign-out": {
      await principal(request, env, portal);
      const response = await post(request, env, portal, "/sign-out", {});
      return new Response(null, { status: 204, headers: copyCookies(response, new Headers()) });
    }
    default:
      return new Response(null, { status: 403 });
  }
}
