import { FAILURE_STATUS, NavigationGroup, type Site } from "@bubblychinese/contracts";
import { privateResponse } from "@bubblychinese/site-api";
import type { D1Database } from "@cloudflare/workers-types";
import { ensureBootstrap } from "./acceptance";
import { AUTH_ROUTES, finishGoogle, GOOGLE_RETURN } from "./authRoutes";
import { caller, InvalidCaller } from "./boundary";
import { finishConnection } from "./calendar/connection";
import { JOB_REQUESTS, runDueJobs } from "./calendar/jobs";
import { WATCH_REQUEST_BUDGET, watchCalendarIfDue } from "./calendar/watch";
import { Failure } from "./failure";
import { handler } from "./http";
import { prepareRecoveries } from "./recovery";
import { report } from "./report";
import { cleanUp, deliverDue, mailer, type MailBinding, type SendMail } from "./mail";

interface ApiBindings {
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
  // A Google project of its own, so its warning and limits never touch sign-in.
  CALENDAR_CLIENT_ID: string;
  CALENDAR_CLIENT_SECRET: string;
  // Seals the calendar's refresh token and signs visitors' links. After a change Ines has to
  // connect again, and links sent before stop working.
  CALENDAR_SECRET: string;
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

function answer(request: Request, env: ApiEnv, site: Site): Promise<Response> {
  const { pathname } = new URL(request.url);
  if (site !== "public" && pathname.startsWith("/api/auth/")) {
    const route = request.method + " " + pathname;
    if (!AUTH_ROUTES.has(route)) return Promise.resolve(new Response(null, { status: 403 }));
    if (route === GOOGLE_RETURN) return finishGoogle(request, env, site);
  }
  // Answers with a redirect, like the way back from a Google sign-in.
  const { method, path } = NavigationGroup.endpoints.calendarReturn;
  if (site === "admin" && request.method === method && pathname === path)
    return finishConnection(request, env);
  return handler(request, env, site);
}

export async function handle(request: Request, env: ApiEnv): Promise<Response> {
  try {
    const site = caller(request, env.ORIGINS);
    return privateResponse(await answer(request, env, site));
  } catch (error) {
    return privateResponse(new Response(null, { status: failureStatus(request, error) }));
  }
}

export async function runSchedule(env: ApiEnv, send: SendMail | null): Promise<void> {
  // None of them may stop another. Calendar jobs come last, because they can take a minute.
  let watchSpent = 0;
  const steps: [string, () => Promise<unknown>][] = [
    ["bootstrap", () => ensureBootstrap(env)],
    ["recoveries", () => prepareRecoveries(env)],
    ["mail", () => (send ? deliverDue(env, send) : Promise.resolve())],
    ["cleanup", () => cleanUp(env)],
    [
      "calendar watch",
      async () => {
        watchSpent = WATCH_REQUEST_BUDGET;
        watchSpent = await watchCalendarIfDue(env);
      },
    ],
    ["calendar jobs", () => runDueJobs(env, Math.max(0, JOB_REQUESTS - watchSpent))],
  ];
  for (const [name, step] of steps) {
    try {
      // Later steps send what earlier ones prepare.
      // oxlint-disable-next-line no-await-in-loop
      await step();
    } catch (error) {
      report("schedule: " + name, error);
    }
  }
}

export default {
  fetch: (request: Request, env: ApiBindings) => handle(request, { ...env, now: Date.now }),
  scheduled: (_event: unknown, bindings: ApiBindings) => {
    const env = { ...bindings, now: Date.now };
    return runSchedule(env, mailer(env));
  },
};
