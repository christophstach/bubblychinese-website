import { FAILURE_STATUS, NavigationGroup, type Site } from "@bubblychinese/contracts";
import { privateResponse, readBody, refusal } from "@bubblychinese/site-api";
import { Effect } from "effect";
import { ensureBootstrap } from "./acceptance";
import { AUTH_ROUTES, finishGoogle, GOOGLE_RETURN } from "./authRoutes";
import { caller, InvalidCaller } from "./boundary";
import { finishConnection } from "./calendar/connection";
import { JOB_REQUESTS, runDueJobs } from "./calendar/jobs";
import { WATCH_REQUEST_BUDGET, watchCalendarIfDue } from "./calendar/watch";
import { Failure } from "./failure";
import { handler } from "./http";
import { isFlood } from "./limits";
import { prepareRecoveries } from "./recovery";
import { tagOf, LOGGING, report, reportNow, type OperationName } from "./report";
import { decodeBindings, type ApiBindings } from "./runtime";
import { cleanUp, deliverDue, mailer, type SendMail } from "./mail";

export interface ApiEnv extends ApiBindings {
  now: () => number;
}

function failureStatus(error: unknown) {
  if (error instanceof InvalidCaller) return 403;
  if (error instanceof Failure) return FAILURE_STATUS[error.tag];
  reportNow("Api.answer", tagOf(error));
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
    if (await isFlood(request, env)) return refusal(request, "Throttled");
    // The sites check this too, but the API doesn't rely on them.
    const body = await readBody(request, site);
    if (body === "too-large") return refusal(request, "Validation");
    const { url, method, headers } = request;
    const read = body === null ? request : new Request(url, { method, headers, body });
    return privateResponse(await answer(read, env, site));
  } catch (error) {
    return privateResponse(new Response(null, { status: failureStatus(error) }));
  }
}

export async function runSchedule(env: ApiEnv, send: SendMail | null): Promise<void> {
  // None of them may stop another. Calendar jobs come last, because they can take a minute.
  let watchSpent = 0;
  const steps: [OperationName, () => Promise<unknown>][] = [
    ["Schedule.bootstrap", () => ensureBootstrap(env)],
    ["Schedule.recoveries", () => prepareRecoveries(env)],
    ["Schedule.mail", () => (send ? deliverDue(env, send) : Promise.resolve())],
    ["Schedule.cleanUp", () => cleanUp(env)],
    [
      "Schedule.calendarWatch",
      async () => {
        watchSpent = WATCH_REQUEST_BUDGET;
        watchSpent = await watchCalendarIfDue(env);
      },
    ],
    ["Schedule.calendarJobs", () => runDueJobs(env, Math.max(0, JOB_REQUESTS - watchSpent))],
  ];
  // One after another, because later steps send what earlier ones prepare.
  const all = Effect.forEach(
    steps,
    ([name, step]) =>
      Effect.catchDefect(Effect.promise(step), (error) => report(name, tagOf(error))),
    { discard: true },
  );
  await Effect.runPromise(Effect.provideContext(all, LOGGING));
}

// Cloudflare hands every request of an instance the same object, so it is checked only once.
const environments = new WeakMap<object, ApiEnv>();
function environmentOf(bindings: object): ApiEnv {
  const env = environments.get(bindings) ?? { ...decodeBindings(bindings), now: Date.now };
  environments.set(bindings, env);
  return env;
}

export default {
  async fetch(request: Request, bindings: object): Promise<Response> {
    try {
      return await handle(request, environmentOf(bindings));
    } catch {
      reportNow("Api.readBindings", "Validation");
      return privateResponse(new Response(null, { status: 500 }));
    }
  },
  async scheduled(_event: unknown, bindings: object): Promise<void> {
    const env = environmentOf(bindings);
    await runSchedule(env, mailer(env));
  },
};
