import type { Me, Portal, Site } from "@bubblychinese/contracts";
import { AcademyApi } from "@bubblychinese/contracts";
import { Context, Effect, Layer } from "effect";
import { HttpRouter, HttpServer, HttpServerResponse } from "effect/http";
import { HttpApiBuilder } from "effect/http-api";
import {
  changeStudent,
  createStudent,
  listStudents,
  memberId,
  memberProfile,
  readStudent,
  requireAdmin,
} from "./directory";
import {
  adminLesson,
  adminTimes,
  bookForStudent,
  lessonsBetween,
  planForStudent,
  today,
} from "./adminLessons";
import { markLesson, settleLesson, undoSettlement } from "./attendance";
import { exchange } from "./attempts";
import {
  enroll,
  enrollWithGoogle,
  finishRecovery,
  linkGoogle,
  readMethods,
  removeMethod,
  savePassword,
  signInWithGoogle,
  signInWithPassword,
  signOut,
  startRecovery,
  type AuthCall,
} from "./authRoutes";
import { calendarStatus, chooseCalendar, startConnection } from "./calendar/connection";
import { Failure, Unconfirmed } from "./failure";
import type { ApiEnv } from "./index";
import {
  bookVisit,
  cancelVisit,
  moveVisit,
  readIntroductions,
  readVisit,
  setIntroduction,
  visitMoveTimes,
  visitTerms,
  visitTimes,
} from "./guests";
import { invitationHistory, issue, revoke } from "./invitations";
import { cancelLesson, moveLesson } from "./lessonChanges";
import { bookLessons, myLessons, myTerms, myTimes, planLessons } from "./lessons";
import { cancelOrder, confirmOrder, listOrders, placeOrder, readOrder } from "./orders";
import {
  addPackage,
  changePackage,
  lessonsBeyond,
  myExpiring,
  myPackages,
  studentPackages,
} from "./packages";
import { createResetLink } from "./recovery";
import { deleteStudent } from "./removal";
import { report } from "./report";
import { resolveAttention } from "./resolutions";
import { readRules, saveRules } from "./rules";
import { changeRest, planRest } from "./seriesChanges";
import { principal } from "./session";
import { readSettings, saveSettings } from "./settings";

interface CallerInfo {
  request: Request;
  env: ApiEnv;
  site: Site;
  cookies: string[];
}

// Supplied per request, so no layer ever holds a signed-in person.
class Caller extends Context.Service<Caller, CallerInfo>()("academy/Caller") {}

// Runs an operation for this request. Unexpected errors stay private.
const attempt = <A>(operation: (caller: CallerInfo) => Promise<A>) =>
  Caller.pipe(
    Effect.flatMap((caller) =>
      Effect.tryPromise({
        try: () => operation(caller),
        catch: (error) => {
          const requestId = crypto.randomUUID();
          if (error instanceof Unconfirmed)
            return { _tag: "Conflict" as const, requestId, warnings: error.warnings };
          if (error instanceof Failure) return { _tag: error.tag, requestId };
          report(new URL(caller.request.url).pathname, error, requestId);
          return { _tag: "TemporaryFailure" as const, requestId };
        },
      }),
    ),
  );

// The website has no accounts. Its requests end here even if a route is opened by mistake.
function portalOf({ site }: CallerInfo): Portal {
  if (site === "public") throw new Failure("Forbidden");
  return site;
}

const signedIn = <A>(operation: (env: ApiEnv, me: Me) => Promise<A>) =>
  attempt(async (caller) =>
    operation(caller.env, await principal(caller.request, caller.env, portalOf(caller))),
  );

const identity = HttpApiBuilder.group(AcademyApi, "identity", (handlers) =>
  handlers.handle("me", () => signedIn((_, me) => Promise.resolve(me))),
);

// Signing in answers a failure with its status alone. These operations read the body by themselves,
// because some of them ask for the session first.
const signingIn = <A>(operation: (call: AuthCall) => Promise<A>) =>
  Caller.pipe(
    Effect.flatMap((caller) =>
      Effect.tryPromise({
        try: () => operation({ ...caller, portal: portalOf(caller) }),
        catch: (error) => {
          if (error instanceof Failure) return { _tag: error.tag };
          report(new URL(caller.request.url).pathname, error);
          return { _tag: "Unexpected" as const };
        },
      }).pipe(
        Effect.catchTag("Unexpected", () =>
          Effect.succeed(HttpServerResponse.empty({ status: 500 })),
        ),
      ),
    ),
  );

const auth = HttpApiBuilder.group(AcademyApi, "auth", (handlers) =>
  handlers
    .handleRaw("methods", () => signingIn(readMethods))
    .handleRaw("signInWithPassword", () => signingIn(signInWithPassword))
    .handleRaw("signInWithGoogle", () => signingIn(signInWithGoogle))
    .handleRaw("signOut", () => signingIn(signOut))
    .handleRaw("enrollWithGoogle", () => signingIn(enrollWithGoogle))
    .handleRaw("enrollWithPassword", () => signingIn(enroll))
    .handleRaw("linkGoogle", () => signingIn(linkGoogle))
    .handleRaw("setPassword", () => signingIn(savePassword))
    .handleRaw("unlinkMethod", () => signingIn(removeMethod))
    .handleRaw("requestRecovery", () => signingIn(startRecovery))
    .handleRaw("completeRecovery", () => signingIn(finishRecovery)),
);

const directory = HttpApiBuilder.group(AcademyApi, "directory", (handlers) =>
  handlers
    .handle("profile", () => signedIn((env, me) => memberProfile(env.DB, me)))
    .handle("students", ({ query }) =>
      signedIn((env, me) => listStudents(env.DB, me, query.cursor ?? null)),
    )
    .handle("createStudent", ({ payload, headers }) =>
      signedIn((env, me) => createStudent(env, me, payload, headers["idempotency-key"])),
    )
    .handle("student", ({ params }) => signedIn((env, me) => readStudent(env.DB, me, params.id)))
    .handle("changeStudent", ({ params, payload, headers }) =>
      signedIn((env, me) => changeStudent(env, me, params.id, payload, headers["idempotency-key"])),
    )
    .handle("deleteStudent", ({ params, headers }) =>
      signedIn((env, me) => deleteStudent(env, me, params.id, headers["idempotency-key"])),
    ),
);

const invitations = HttpApiBuilder.group(AcademyApi, "invitations", (handlers) =>
  handlers
    .handle("invitationHistory", ({ params }) =>
      signedIn((env, me) => invitationHistory(env, me, params.id)),
    )
    .handle("invite", ({ params, payload, headers }) =>
      signedIn((env, me) => issue(env, me, params.id, payload, headers["idempotency-key"])),
    )
    .handle("resetLink", ({ params }) => signedIn((env, me) => createResetLink(env, me, params.id)))
    .handle("revokeInvitation", ({ params, payload, headers }) =>
      signedIn((env, me) => revoke(env, me, params.id, payload.reason, headers["idempotency-key"])),
    )
    .handle("exchange", ({ payload }) =>
      attempt(async (caller) => {
        const { request, env, cookies } = caller;
        const result = await exchange(env, request, portalOf(caller), payload.token);
        cookies.push(result.cookie);
        return result.exchange;
      }),
    ),
);

const guest = HttpApiBuilder.group(AcademyApi, "guest", (handlers) =>
  handlers.handle("placeOrder", ({ payload, headers }) =>
    attempt(({ request, env }) => placeOrder(request, env, payload, headers["idempotency-key"])),
  ),
);

const guestLessons = HttpApiBuilder.group(AcademyApi, "guestLessons", (handlers) =>
  handlers
    .handle("guestTerms", () => attempt(({ request, env }) => visitTerms(request, env)))
    .handle("guestTimes", ({ query }) =>
      attempt(({ request, env }) => visitTimes(request, env, query)),
    )
    .handle("bookVisit", ({ payload, headers }) =>
      attempt(({ request, env }) => bookVisit(request, env, payload, headers["idempotency-key"])),
    )
    .handle("guestBooking", ({ payload }) =>
      attempt(({ request, env }) => readVisit(request, env, payload.token)),
    )
    .handle("guestMoveTimes", ({ payload }) =>
      attempt(({ request, env }) => visitMoveTimes(request, env, payload.token, payload)),
    )
    .handle("moveVisit", ({ payload, headers }) =>
      attempt(({ request, env }) => moveVisit(request, env, payload, headers["idempotency-key"])),
    )
    .handle("cancelVisit", ({ payload, headers }) =>
      attempt(({ request, env }) => cancelVisit(request, env, payload, headers["idempotency-key"])),
    ),
);

const introductions = HttpApiBuilder.group(AcademyApi, "introductions", (handlers) =>
  handlers
    .handle("introductions", ({ payload }) =>
      signedIn((env, me) => readIntroductions(env, me, payload.email)),
    )
    .handle("setIntroduction", ({ payload, headers }) =>
      signedIn((env, me) => setIntroduction(env, me, payload, headers["idempotency-key"])),
    ),
);

const orders = HttpApiBuilder.group(AcademyApi, "orders", (handlers) =>
  handlers
    .handle("orders", () => signedIn((env, me) => listOrders(env, me)))
    .handle("order", ({ params }) => signedIn((env, me) => readOrder(env, me, params.id)))
    .handle("confirmOrder", ({ params, payload, headers }) =>
      signedIn((env, me) => confirmOrder(env, me, params.id, payload, headers["idempotency-key"])),
    )
    .handle("cancelOrder", ({ params, payload, headers }) =>
      signedIn((env, me) =>
        cancelOrder(env, me, params.id, payload.reason, headers["idempotency-key"]),
      ),
    )
    .handle("myPackages", () => signedIn((env, me) => myPackages(env, me)))
    .handle("packages", ({ params }) => signedIn((env, me) => studentPackages(env, me, params.id)))
    .handle("addPackage", ({ params, payload, headers }) =>
      signedIn((env, me) => addPackage(env, me, params.id, payload, headers["idempotency-key"])),
    )
    .handle("changePackage", ({ params, payload, headers }) =>
      signedIn((env, me) => changePackage(env, me, params.id, payload, headers["idempotency-key"])),
    )
    .handle("lessonsBeyond", ({ params, query }) =>
      signedIn((env, me) => lessonsBeyond(env, me, params.id, query.lastDay)),
    )
    .handle("settings", () =>
      signedIn((env, me) => {
        requireAdmin(me);
        return readSettings(env);
      }),
    )
    .handle("saveSettings", ({ payload }) => signedIn((env, me) => saveSettings(env, me, payload))),
);

const rules = HttpApiBuilder.group(AcademyApi, "rules", (handlers) =>
  handlers
    .handle("hours", () =>
      signedIn((env, me) => {
        requireAdmin(me);
        return readRules(env);
      }),
    )
    .handle("saveHours", ({ payload }) => signedIn((env, me) => saveRules(env, me, payload))),
);

const calendar = HttpApiBuilder.group(AcademyApi, "calendar", (handlers) =>
  handlers
    .handle("calendar", () => signedIn((env, me) => calendarStatus(env, me)))
    .handle("connectCalendar", () =>
      attempt((caller) => {
        // Only Ines's portal has a calendar.
        if (portalOf(caller) !== "admin") throw new Failure("Forbidden");
        return startConnection(caller.request, caller.env);
      }),
    )
    .handle("chooseCalendar", ({ payload }) =>
      signedIn((env, me) => chooseCalendar(env, me, payload.calendarId)),
    ),
);

const lessons = HttpApiBuilder.group(AcademyApi, "lessons", (handlers) =>
  handlers
    .handle("myLessons", () => signedIn((env, me) => myLessons(env, me)))
    .handle("myExpiring", () => signedIn((env, me) => myExpiring(env, me)))
    .handle("myTerms", () => signedIn((env, me) => myTerms(env, me)))
    .handle("times", ({ query }) => signedIn((env, me) => myTimes(env, me, query)))
    .handle("bookLessons", ({ payload, headers }) =>
      signedIn((env, me) =>
        bookLessons(env, me, memberId(me), payload, headers["idempotency-key"]),
      ),
    )
    .handle("planLessons", ({ payload }) => signedIn((env, me) => planLessons(env, me, payload)))
    .handle("moveLesson", ({ params, payload, headers }) =>
      signedIn((env, me) =>
        moveLesson(
          env,
          { kind: "member", me },
          params.id,
          payload.startsAt,
          headers["idempotency-key"],
        ),
      ),
    )
    .handle("cancelLesson", ({ params, payload, headers }) =>
      signedIn((env, me) =>
        cancelLesson(
          env,
          { kind: "member", me, acceptLate: payload.acceptLate },
          params.id,
          headers["idempotency-key"],
        ),
      ),
    ),
);

const adminLessons = HttpApiBuilder.group(AcademyApi, "adminLessons", (handlers) =>
  handlers
    .handle("today", () => signedIn((env, me) => today(env, me)))
    .handle("lessons", ({ query }) => signedIn((env, me) => lessonsBetween(env, me, query)))
    .handle("lesson", ({ params }) => signedIn((env, me) => adminLesson(env, me, params.id)))
    .handle("timesForAdmin", ({ query }) => signedIn((env, me) => adminTimes(env, me, query)))
    .handle("bookForStudent", ({ params, payload, headers }) =>
      signedIn((env, me) =>
        bookForStudent(env, me, params.id, payload, headers["idempotency-key"]),
      ),
    )
    .handle("planForStudent", ({ params, payload }) =>
      signedIn((env, me) => planForStudent(env, me, params.id, payload)),
    )
    .handle("planRest", ({ params, payload }) =>
      signedIn((env, me) => planRest(env, me, params.id, payload)),
    )
    .handle("changeRest", ({ params, payload, headers }) =>
      signedIn((env, me) => changeRest(env, me, params.id, payload, headers["idempotency-key"])),
    )
    .handle("moveForStudent", ({ params, payload, headers }) =>
      signedIn(async (env, me) => {
        const { startsAt, ...rest } = payload;
        const by = { kind: "admin", me, ...rest } as const;
        await moveLesson(env, by, params.id, startsAt, headers["idempotency-key"]);
        return adminLesson(env, me, params.id);
      }),
    )
    .handle("cancelForStudent", ({ params, payload, headers }) =>
      signedIn(async (env, me) => {
        const by = { kind: "admin", me, ...payload } as const;
        await cancelLesson(env, by, params.id, headers["idempotency-key"]);
        return adminLesson(env, me, params.id);
      }),
    )
    .handle("markLesson", ({ params, payload, headers }) =>
      signedIn(async (env, me) => {
        await markLesson(env, me, params.id, payload.outcome, headers["idempotency-key"]);
        return adminLesson(env, me, params.id);
      }),
    )
    .handle("settleLesson", ({ params, payload, headers }) =>
      signedIn(async (env, me) => {
        await settleLesson(env, me, params.id, payload, headers["idempotency-key"]);
        return adminLesson(env, me, params.id);
      }),
    )
    .handle("undoSettlement", ({ params, payload, headers }) =>
      signedIn(async (env, me) => {
        await undoSettlement(env, me, params.id, payload.reason, headers["idempotency-key"]);
        return adminLesson(env, me, params.id);
      }),
    )
    .handle("resolveAttention", ({ params, payload, headers }) =>
      signedIn((env, me) =>
        resolveAttention(env, me, params.id, payload, headers["idempotency-key"]),
      ),
    ),
);

const routes = HttpApiBuilder.layer(AcademyApi).pipe(
  Layer.provide([
    identity,
    auth,
    directory,
    invitations,
    guest,
    orders,
    rules,
    calendar,
    lessons,
    adminLessons,
    guestLessons,
    introductions,
  ]),
  Layer.provide(HttpServer.layerServices),
);
const { handler: effectHandler } = HttpRouter.toWebHandler(routes, { disableLogger: true });

// The library builds the routes with the first request. This one matches none of them.
export async function warmUpRoutes(): Promise<void> {
  const nobody: CallerInfo = {
    request: new Request("https://start.invalid/"),
    // Never read, because no operation runs.
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion
    env: {} as ApiEnv,
    site: "public",
    cookies: [],
  };
  await effectHandler(nobody.request, Context.make(Caller, nobody));
}

export async function handler(request: Request, env: ApiEnv, site: Site): Promise<Response> {
  const cookies: string[] = [];
  const response = await effectHandler(
    request,
    Context.make(Caller, { request, env, site, cookies }),
  );
  for (const cookie of cookies) response.headers.append("set-cookie", cookie);
  return response;
}
