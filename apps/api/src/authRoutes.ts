import type { Portal } from "@bubblychinese/contracts";
import { authFor } from "./auth";
import { normalizeEmail } from "./db";
import type { ApiEnv } from "./index";
import { limit } from "./limits";
import { principal } from "./session";

const status = (code: number) => new Response(null, { status: code });

async function jsonBody(request: Request): Promise<Record<string, unknown> | null> {
  if (!request.headers.get("content-type")?.startsWith("application/json")) return null;
  const body: unknown = await request.json().catch(() => null);
  return typeof body === "object" && body !== null ? { ...body } : null;
}

// Rebuild the request so callers cannot pass Better Auth options we do not support.
function rebuilt(request: Request, body: Record<string, unknown>) {
  const headers = new Headers(request.headers);
  headers.set("content-type", "application/json");
  headers.delete("content-length");
  return new Request(request.url, { method: "POST", headers, body: JSON.stringify(body) });
}

// The library returns the session token in the body. The cookie is enough for a browser.
function withoutBody(response: Response) {
  if (!response.ok) return status(response.status);
  const headers = new Headers();
  for (const cookie of response.headers.getSetCookie()) headers.append("set-cookie", cookie);
  return new Response(null, { status: 204, headers });
}

export async function authRoute(request: Request, env: ApiEnv, portal: Portal): Promise<Response> {
  const auth = authFor(env, portal);
  const route = request.method + " " + new URL(request.url).pathname.slice("/api/auth".length);
  const throttle = (scope: string, key: string) => limit(env.DB, scope, key, env.now());
  const source = request.headers.get("x-academy-source") ?? "unknown";

  switch (route) {
    case "POST /sign-in/email": {
      const body = await jsonBody(request);
      if (typeof body?.email !== "string" || typeof body.password !== "string") return status(400);
      const email = normalizeEmail(body.email);
      await throttle("sign-in:source", source);
      await throttle("sign-in:target", email);
      return withoutBody(await auth.handler(rebuilt(request, { email, password: body.password })));
    }
    case "POST /sign-in/social": {
      const body = await jsonBody(request);
      if (body?.provider !== "google" || Object.keys(body).length !== 1) return status(403);
      await throttle("sign-in:source", source);
      const origin = env.ORIGINS[portal];
      return auth.handler(
        rebuilt(request, {
          provider: "google",
          callbackURL: origin + "/",
          errorCallbackURL: origin + "/login",
        }),
      );
    }
    case "GET /callback/google":
      return auth.handler(request);
    case "POST /sign-out":
      await principal(request, env, portal);
      return withoutBody(await auth.handler(rebuilt(request, {})));
    default:
      return status(403);
  }
}
