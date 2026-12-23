import { FAILURE_STATUS, type Site } from "@bubblychinese/contracts";
import { privateResponse } from "@bubblychinese/site-api";
import type { D1Database } from "@cloudflare/workers-types";
import { ensureBootstrap } from "./acceptance";
import { authRoute } from "./authRoutes";
import { caller, InvalidCaller } from "./boundary";
import { Failure } from "./failure";
import { handler } from "./http";
import { prepareRecoveries } from "./recovery";
import { report } from "./report";
import { cleanUp, deliverDue, mailer, type MailBinding, type SendMail } from "./mail";

export interface ApiBindings {
  STAGE: string;
  ORIGINS: Record<Site, string>;
  DB: D1Database;
  MEMBERS_AUTH_SECRET: string;
  ADMIN_AUTH_SECRET: string;
  MAIL_SECRET: string;
  // Mixed into every password hash. Losing it makes all passwords unusable.
  PASSWORD_PEPPER: string;
  // Keep the old value here after a change until everyone has signed in again.
  PASSWORD_PEPPER_PREVIOUS?: string;
  // The administrator to invite while none exists.
  ADMIN_EMAIL?: string;
  // Required outside production. All mail goes here instead of to students.
  MAIL_REDIRECT?: string;
  MAIL_FROM?: string;
  // Cloudflare Email Service. The free plan only reaches verified addresses of the account.
  EMAIL?: MailBinding;
  GOOGLE_CLIENT_ID: string;
  GOOGLE_CLIENT_SECRET: string;
}
export interface ApiEnv extends ApiBindings {
  now: () => number;
}

function failureStatus(request: Request, error: unknown) {
  if (error instanceof InvalidCaller) return 403;
  if (error instanceof Failure) return FAILURE_STATUS[error.tag];
  report(new URL(request.url).pathname, error);
  return 500;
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
    return privateResponse(new Response(null, { status: failureStatus(request, error) }));
  }
}

export async function runSchedule(env: ApiEnv, send: SendMail | null): Promise<void> {
  await ensureBootstrap(env);
  await prepareRecoveries(env);
  if (send) await deliverDue(env, send);
  await cleanUp(env);
}

export default {
  fetch: (request: Request, env: ApiBindings) => handle(request, { ...env, now: Date.now }),
  scheduled: (_event: unknown, bindings: ApiBindings) => {
    const env = { ...bindings, now: Date.now };
    return runSchedule(env, mailer(env));
  },
};
