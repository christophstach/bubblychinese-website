import { FAILURE_STATUS, type Site } from "@bubblychinese/contracts";
import { privateResponse } from "@bubblychinese/site-api";
import type { D1Database } from "@cloudflare/workers-types";
import { authRoute } from "./authRoutes";
import { caller, InvalidCaller } from "./boundary";
import { Failure } from "./failure";
import { handler } from "./http";

export interface ApiBindings {
  STAGE: string;
  ORIGINS: Record<Site, string>;
  DB: D1Database;
  MEMBERS_AUTH_SECRET: string;
  ADMIN_AUTH_SECRET: string;
  MAIL_SECRET: string;
  GOOGLE_CLIENT_ID: string;
  GOOGLE_CLIENT_SECRET: string;
}
export interface ApiEnv extends ApiBindings {
  now: () => number;
}

function failureStatus(error: unknown) {
  if (error instanceof InvalidCaller) return 403;
  return error instanceof Failure ? FAILURE_STATUS[error.tag] : 500;
}

export async function handle(request: Request, env: ApiEnv): Promise<Response> {
  try {
    const site = caller(request, env.ORIGINS);
    if (site === "public") return privateResponse(new Response(null, { status: 404 }));
    return privateResponse(
      new URL(request.url).pathname.startsWith("/api/auth/")
        ? await authRoute(request, env, site)
        : await handler(request, env, site),
    );
  } catch (error) {
    return privateResponse(new Response(null, { status: failureStatus(error) }));
  }
}
export default {
  fetch: (request: Request, env: ApiBindings) => handle(request, { ...env, now: Date.now }),
};
