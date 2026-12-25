import type { Me, Portal, Site } from "@bubblychinese/contracts";
import { AcademyApi } from "@bubblychinese/contracts";
import { Context, Effect, Layer } from "effect";
import { HttpRouter, HttpServer, HttpServerResponse } from "effect/http";
import { HttpApiBuilder } from "effect/http-api";
import { Directory, memberId } from "./directory";
import { AdminLessons, adminLesson } from "./adminLessons";
import { AttendanceService } from "./attendance";
import { Attempts } from "./attempts";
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
import { CalendarConnection } from "./calendar/connection";
import { Failure, Unconfirmed } from "./failure";
import type { ApiEnv } from "./index";
import { GuestLessons, IntroductionsService } from "./guests";
import { Invitations } from "./invitations";
import { LessonChanges } from "./lessonChanges";
import { Lessons } from "./lessons";
import { Orders } from "./orders";
import { Packages } from "./packages";
import { createResetLink } from "./recovery";
import { Removal } from "./removal";
import { report } from "./report";
import { Resolutions } from "./resolutions";
import { Rules } from "./rules";
import { SeriesChanges } from "./seriesChanges";
import { fromPromise, noEnvironment } from "./runtime";
import { Identity, type Current } from "./session";
import { Settings } from "./settings";

interface CallerInfo {
  request: Request;
  env: ApiEnv;
  site: Site;
  cookies: string[];
}

// Supplied per request, so no layer ever holds a signed-in person.
class Caller extends Context.Service<Caller, CallerInfo>()("academy/Caller") {}

const build = <A>(layer: Layer.Layer<A>): Context.Context<A> =>
  Effect.runSync(Effect.scoped(Layer.build(layer)));

// Built once per environment. They hold its settings only, so requests can share them.
type Services =
  | Identity
  | Directory
  | Removal
  | Invitations
  | Attempts
  | Orders
  | Packages
  | Settings
  | AttendanceService
  | Rules
  | Lessons
  | AdminLessons
  | GuestLessons
  | IntroductionsService
  | LessonChanges
  | SeriesChanges
  | CalendarConnection
  | Resolutions;
const built = new WeakMap<ApiEnv, Context.Context<Services>>();
function servicesOf(env: ApiEnv): Context.Context<Services> {
  const services =
    built.get(env) ??
    build(
      Layer.mergeAll(
        Identity.layer(env),
        Directory.layer(env),
        Removal.layer(env),
        Invitations.layer(env),
        Attempts.layer(env),
        Orders.layer(env),
        Packages.layer(env),
        Settings.layer(env),
        AttendanceService.layer(env),
        Rules.layer(env),
        Lessons.layer(env),
        AdminLessons.layer(env),
        GuestLessons.layer(env),
        IntroductionsService.layer(env),
        LessonChanges.layer(env),
        SeriesChanges.layer(env),
        CalendarConnection.layer(env),
        Resolutions.layer(env),
      ),
    );
  built.set(env, services);
  return services;
}

const withServices = <A>(operation: (caller: CallerInfo) => Effect.Effect<A, Failure, Services>) =>
  Effect.flatMap(Caller, (caller) =>
    Effect.provideContext(operation(caller), servicesOf(caller.env)),
  );

const reported = (error: unknown, requestId?: string) =>
  Effect.map(Caller, ({ request }) => {
    report(new URL(request.url).pathname, error, requestId);
  });

// Runs an operation for this request. Unexpected errors stay private.
const answered = <A>(operation: (caller: CallerInfo) => Effect.Effect<A, Failure, Services>) =>
  withServices(operation).pipe(
    Effect.mapError((failure) => {
      const requestId = crypto.randomUUID();
      return failure instanceof Unconfirmed
        ? { _tag: "Conflict" as const, requestId, warnings: failure.warnings }
        : { _tag: failure.tag, requestId };
    }),
    Effect.catchDefect((error) => {
      const requestId = crypto.randomUUID();
      return Effect.andThen(
        reported(error, requestId),
        Effect.fail({ _tag: "TemporaryFailure" as const, requestId }),
      );
    }),
  );

// The website has no accounts. Its requests end here even if a route is opened by mistake.
const portalOf = ({ site }: CallerInfo): Effect.Effect<Portal, Failure> =>
  site === "public" ? Effect.fail(new Failure("Forbidden")) : Effect.succeed(site);

const sessionOf = (caller: CallerInfo): Effect.Effect<Current, Failure, Identity> =>
  Effect.gen(function* () {
    const portal = yield* portalOf(caller);
    const identity = yield* Identity;
    return yield* identity.current(caller.request, portal);
  });

const asSignedIn = <A>(operation: (me: Me) => Effect.Effect<A, Failure, Services>) =>
  answered((caller) => Effect.flatMap(sessionOf(caller), ({ me }) => operation(me)));

const signedIn = <A>(operation: (env: ApiEnv, me: Me) => Promise<A>) =>
  answered((caller) =>
    Effect.flatMap(sessionOf(caller), ({ me }) => fromPromise(() => operation(caller.env, me))),
  );

const identity = HttpApiBuilder.group(AcademyApi, "identity", (handlers) =>
  handlers.handle("me", () => signedIn((_, me) => Promise.resolve(me))),
);

// Signing in answers a failure with its status alone. These operations read the body by themselves,
// because some of them ask for the session first.
const answeredByStatus = <A>(
  operation: (caller: CallerInfo) => Effect.Effect<A, Failure, Services>,
) =>
  withServices(operation).pipe(
    Effect.mapError(({ tag }) => ({ _tag: tag })),
    Effect.catchDefect((error) =>
      Effect.as(reported(error), HttpServerResponse.empty({ status: 500 })),
    ),
  );
const signingIn = <A>(operation: (call: AuthCall) => Promise<A>) =>
  answeredByStatus((caller) =>
    Effect.flatMap(portalOf(caller), (portal) =>
      fromPromise(() => operation({ ...caller, portal })),
    ),
  );
const withSession = <A>(operation: (call: AuthCall, current: Current) => Promise<A>) =>
  answeredByStatus((caller) =>
    Effect.flatMap(sessionOf(caller), (current) =>
      fromPromise(() => operation({ ...caller, portal: current.me.portal }, current)),
    ),
  );

const auth = HttpApiBuilder.group(AcademyApi, "auth", (handlers) =>
  handlers
    .handleRaw("methods", () => withSession(readMethods))
    .handleRaw("signInWithPassword", () => signingIn(signInWithPassword))
    .handleRaw("signInWithGoogle", () => signingIn(signInWithGoogle))
    .handleRaw("signOut", () => withSession(signOut))
    .handleRaw("enrollWithGoogle", () => signingIn(enrollWithGoogle))
    .handleRaw("enrollWithPassword", () => signingIn(enroll))
    .handleRaw("linkGoogle", () => withSession(linkGoogle))
    .handleRaw("setPassword", () => withSession(savePassword))
    .handleRaw("unlinkMethod", () => withSession(removeMethod))
    .handleRaw("requestRecovery", () => signingIn(startRecovery))
    .handleRaw("completeRecovery", () => signingIn(finishRecovery)),
);

const directory = HttpApiBuilder.group(AcademyApi, "directory", (handlers) =>
  handlers
    .handle("profile", () =>
      asSignedIn((me) => Effect.flatMap(Directory, (service) => service.profile(me))),
    )
    .handle("students", ({ query }) =>
      asSignedIn((me) =>
        Effect.flatMap(Directory, (service) => service.list(me, query.cursor ?? null)),
      ),
    )
    .handle("createStudent", ({ payload, headers }) =>
      asSignedIn((me) =>
        Effect.flatMap(Directory, (service) =>
          service.create(me, payload, headers["idempotency-key"]),
        ),
      ),
    )
    .handle("student", ({ params }) =>
      asSignedIn((me) => Effect.flatMap(Directory, (service) => service.read(me, params.id))),
    )
    .handle("changeStudent", ({ params, payload, headers }) =>
      asSignedIn((me) =>
        Effect.flatMap(Directory, (service) =>
          service.change(me, params.id, payload, headers["idempotency-key"]),
        ),
      ),
    )
    .handle("deleteStudent", ({ params, headers }) =>
      asSignedIn((me) =>
        Effect.flatMap(Removal, (service) =>
          service.remove(me, params.id, headers["idempotency-key"]),
        ),
      ),
    ),
);

const invitations = HttpApiBuilder.group(AcademyApi, "invitations", (handlers) =>
  handlers
    .handle("invitationHistory", ({ params }) =>
      asSignedIn((me) => Effect.flatMap(Invitations, (service) => service.history(me, params.id))),
    )
    .handle("invite", ({ params, payload, headers }) =>
      asSignedIn((me) =>
        Effect.flatMap(Invitations, (service) =>
          service.issue(me, params.id, payload, headers["idempotency-key"]),
        ),
      ),
    )
    .handle("resetLink", ({ params }) => signedIn((env, me) => createResetLink(env, me, params.id)))
    .handle("revokeInvitation", ({ params, payload, headers }) =>
      asSignedIn((me) =>
        Effect.flatMap(Invitations, (service) =>
          service.revoke(me, params.id, payload.reason, headers["idempotency-key"]),
        ),
      ),
    )
    .handle("exchange", ({ payload }) =>
      answered((caller) =>
        Effect.gen(function* () {
          const { request, cookies } = caller;
          const portal = yield* portalOf(caller);
          const attempts = yield* Attempts;
          const result = yield* attempts.exchange(request, portal, payload.token);
          cookies.push(result.cookie);
          return result.exchange;
        }),
      ),
    ),
);

const guest = HttpApiBuilder.group(AcademyApi, "guest", (handlers) =>
  handlers.handle("placeOrder", ({ payload: { form, ...input }, headers }) =>
    answered((caller) =>
      Effect.flatMap(Orders, (service) =>
        service.place(caller.request, input, form, headers["idempotency-key"]),
      ),
    ),
  ),
);

const guestLessons = HttpApiBuilder.group(AcademyApi, "guestLessons", (handlers) =>
  handlers
    .handle("guestTerms", () =>
      answered(({ request }) => Effect.flatMap(GuestLessons, (service) => service.terms(request))),
    )
    .handle("guestTimes", ({ query }) =>
      answered(({ request }) =>
        Effect.flatMap(GuestLessons, (service) => service.times(request, query)),
      ),
    )
    .handle("bookVisit", ({ payload: { form, ...visit }, headers }) =>
      answered(({ request }) =>
        Effect.flatMap(GuestLessons, (service) =>
          service.book(request, visit, form, headers["idempotency-key"]),
        ),
      ),
    )
    .handle("guestBooking", ({ payload }) =>
      answered(({ request }) =>
        Effect.flatMap(GuestLessons, (service) => service.read(request, payload.token)),
      ),
    )
    .handle("guestMoveTimes", ({ payload }) =>
      answered(({ request }) =>
        Effect.flatMap(GuestLessons, (service) =>
          service.moveTimes(request, payload.token, payload),
        ),
      ),
    )
    .handle("moveVisit", ({ payload, headers }) =>
      answered(({ request }) =>
        Effect.flatMap(GuestLessons, (service) =>
          service.move(request, payload, headers["idempotency-key"]),
        ),
      ),
    )
    .handle("cancelVisit", ({ payload, headers }) =>
      answered(({ request }) =>
        Effect.flatMap(GuestLessons, (service) =>
          service.cancel(request, payload, headers["idempotency-key"]),
        ),
      ),
    ),
);

const introductions = HttpApiBuilder.group(AcademyApi, "introductions", (handlers) =>
  handlers
    .handle("introductions", ({ payload }) =>
      asSignedIn((me) =>
        Effect.flatMap(IntroductionsService, (service) => service.read(me, payload.email)),
      ),
    )
    .handle("setIntroduction", ({ payload, headers }) =>
      asSignedIn((me) =>
        Effect.flatMap(IntroductionsService, (service) =>
          service.set(me, payload, headers["idempotency-key"]),
        ),
      ),
    ),
);

const orders = HttpApiBuilder.group(AcademyApi, "orders", (handlers) =>
  handlers
    .handle("orders", () =>
      asSignedIn((me) => Effect.flatMap(Orders, (service) => service.list(me))),
    )
    .handle("order", ({ params }) =>
      asSignedIn((me) => Effect.flatMap(Orders, (service) => service.read(me, params.id))),
    )
    .handle("confirmOrder", ({ params, payload, headers }) =>
      asSignedIn((me) =>
        Effect.flatMap(Orders, (service) =>
          service.confirm(me, params.id, payload, headers["idempotency-key"]),
        ),
      ),
    )
    .handle("cancelOrder", ({ params, payload, headers }) =>
      asSignedIn((me) =>
        Effect.flatMap(Orders, (service) =>
          service.cancel(me, params.id, payload.reason, headers["idempotency-key"]),
        ),
      ),
    )
    .handle("myPackages", () =>
      asSignedIn((me) => Effect.flatMap(Packages, (service) => service.mine(me))),
    )
    .handle("packages", ({ params }) =>
      asSignedIn((me) => Effect.flatMap(Packages, (service) => service.forStudent(me, params.id))),
    )
    .handle("addPackage", ({ params, payload, headers }) =>
      asSignedIn((me) =>
        Effect.flatMap(Packages, (service) =>
          service.add(me, params.id, payload, headers["idempotency-key"]),
        ),
      ),
    )
    .handle("changePackage", ({ params, payload, headers }) =>
      asSignedIn((me) =>
        Effect.flatMap(Packages, (service) =>
          service.change(me, params.id, payload, headers["idempotency-key"]),
        ),
      ),
    )
    .handle("lessonsBeyond", ({ params, query }) =>
      asSignedIn((me) =>
        Effect.flatMap(Packages, (service) => service.beyond(me, params.id, query.lastDay)),
      ),
    )
    .handle("settings", () =>
      asSignedIn((me) => Effect.flatMap(Settings, (service) => service.read(me))),
    )
    .handle("saveSettings", ({ payload }) =>
      asSignedIn((me) => Effect.flatMap(Settings, (service) => service.save(me, payload))),
    ),
);

const rules = HttpApiBuilder.group(AcademyApi, "rules", (handlers) =>
  handlers
    .handle("hours", () => asSignedIn((me) => Effect.flatMap(Rules, (service) => service.read(me))))
    .handle("saveHours", ({ payload }) =>
      asSignedIn((me) => Effect.flatMap(Rules, (service) => service.save(me, payload))),
    ),
);

const calendar = HttpApiBuilder.group(AcademyApi, "calendar", (handlers) =>
  handlers
    .handle("calendar", () =>
      asSignedIn((me) => Effect.flatMap(CalendarConnection, (service) => service.status(me))),
    )
    .handle("connectCalendar", () =>
      answered(({ request, site }) => {
        // Only Ines's portal has a calendar.
        if (site !== "admin") return Effect.fail(new Failure("Forbidden"));
        return Effect.flatMap(CalendarConnection, (service) => service.start(request));
      }),
    )
    .handle("chooseCalendar", ({ payload }) =>
      asSignedIn((me) =>
        Effect.flatMap(CalendarConnection, (service) => service.choose(me, payload.calendarId)),
      ),
    ),
);

const lessons = HttpApiBuilder.group(AcademyApi, "lessons", (handlers) =>
  handlers
    .handle("myLessons", () =>
      asSignedIn((me) => Effect.flatMap(Lessons, (service) => service.mine(me))),
    )
    .handle("myExpiring", () =>
      asSignedIn((me) => Effect.flatMap(Packages, (service) => service.myExpiring(me))),
    )
    .handle("myTerms", () =>
      asSignedIn((me) => Effect.flatMap(Lessons, (service) => service.terms(me))),
    )
    .handle("times", ({ query }) =>
      asSignedIn((me) => Effect.flatMap(Lessons, (service) => service.times(me, query))),
    )
    .handle("bookLessons", ({ payload, headers }) =>
      asSignedIn((me) =>
        Effect.flatMap(Lessons, (service) =>
          service.book(me, memberId(me), payload, headers["idempotency-key"]),
        ),
      ),
    )
    .handle("planLessons", ({ payload }) =>
      asSignedIn((me) => Effect.flatMap(Lessons, (service) => service.plan(me, payload))),
    )
    .handle("moveLesson", ({ params, payload, headers }) =>
      asSignedIn((me) =>
        Effect.flatMap(LessonChanges, (service) =>
          service.move(
            { kind: "member", me },
            params.id,
            payload.startsAt,
            headers["idempotency-key"],
          ),
        ),
      ),
    )
    .handle("cancelLesson", ({ params, payload, headers }) =>
      asSignedIn((me) =>
        Effect.flatMap(LessonChanges, (service) =>
          service.cancel(
            { kind: "member", me, acceptLate: payload.acceptLate },
            params.id,
            headers["idempotency-key"],
          ),
        ),
      ),
    ),
);

const adminLessons = HttpApiBuilder.group(AcademyApi, "adminLessons", (handlers) =>
  handlers
    .handle("today", () =>
      asSignedIn((me) => Effect.flatMap(AdminLessons, (service) => service.today(me))),
    )
    .handle("lessons", ({ query }) =>
      asSignedIn((me) => Effect.flatMap(AdminLessons, (service) => service.list(me, query))),
    )
    .handle("lesson", ({ params }) =>
      asSignedIn((me) => Effect.flatMap(AdminLessons, (service) => service.read(me, params.id))),
    )
    .handle("timesForAdmin", ({ query }) =>
      asSignedIn((me) => Effect.flatMap(AdminLessons, (service) => service.times(me, query))),
    )
    .handle("bookForStudent", ({ params, payload, headers }) =>
      asSignedIn((me) =>
        Effect.flatMap(AdminLessons, (service) =>
          service.book(me, params.id, payload, headers["idempotency-key"]),
        ),
      ),
    )
    .handle("planForStudent", ({ params, payload }) =>
      asSignedIn((me) =>
        Effect.flatMap(AdminLessons, (service) => service.plan(me, params.id, payload)),
      ),
    )
    .handle("planRest", ({ params, payload }) =>
      asSignedIn((me) =>
        Effect.flatMap(SeriesChanges, (service) => service.planRest(me, params.id, payload)),
      ),
    )
    .handle("changeRest", ({ params, payload, headers }) =>
      asSignedIn((me) =>
        Effect.flatMap(SeriesChanges, (service) =>
          service.changeRest(me, params.id, payload, headers["idempotency-key"]),
        ),
      ),
    )
    .handle("moveForStudent", ({ params, payload, headers }) =>
      answered((caller) =>
        Effect.gen(function* () {
          const { me } = yield* sessionOf(caller);
          const { startsAt, ...rest } = payload;
          const changes = yield* LessonChanges;
          const admin = yield* AdminLessons;
          yield* changes.move(
            { kind: "admin", me, ...rest },
            params.id,
            startsAt,
            headers["idempotency-key"],
          );
          return yield* admin.read(me, params.id);
        }),
      ),
    )
    .handle("cancelForStudent", ({ params, payload, headers }) =>
      answered((caller) =>
        Effect.gen(function* () {
          const { me } = yield* sessionOf(caller);
          const changes = yield* LessonChanges;
          const admin = yield* AdminLessons;
          yield* changes.cancel(
            { kind: "admin", me, ...payload },
            params.id,
            headers["idempotency-key"],
          );
          return yield* admin.read(me, params.id);
        }),
      ),
    )
    .handle("markLesson", ({ params, payload, headers }) =>
      answered((caller) =>
        Effect.gen(function* () {
          const { me } = yield* sessionOf(caller);
          const attendance = yield* AttendanceService;
          yield* attendance.mark(me, params.id, payload.outcome, headers["idempotency-key"]);
          return yield* fromPromise(() => adminLesson(caller.env, me, params.id));
        }),
      ),
    )
    .handle("settleLesson", ({ params, payload, headers }) =>
      answered((caller) =>
        Effect.gen(function* () {
          const { me } = yield* sessionOf(caller);
          const attendance = yield* AttendanceService;
          yield* attendance.settle(me, params.id, payload, headers["idempotency-key"]);
          return yield* fromPromise(() => adminLesson(caller.env, me, params.id));
        }),
      ),
    )
    .handle("undoSettlement", ({ params, payload, headers }) =>
      answered((caller) =>
        Effect.gen(function* () {
          const { me } = yield* sessionOf(caller);
          const attendance = yield* AttendanceService;
          yield* attendance.undo(me, params.id, payload.reason, headers["idempotency-key"]);
          return yield* fromPromise(() => adminLesson(caller.env, me, params.id));
        }),
      ),
    )
    .handle("resolveAttention", ({ params, payload, headers }) =>
      asSignedIn((me) =>
        Effect.flatMap(Resolutions, (service) =>
          service.resolve(me, params.id, payload, headers["idempotency-key"]),
        ),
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

// Much of the work is only done with the first request. This one lacks what its route asks for, so
// it gets its refusal before any operation runs. A test checks the status it returns.
export async function warmUpRoutes(): Promise<number> {
  const nobody: CallerInfo = {
    request: new Request("https://start.invalid/api/v1/member/times"),
    get env() {
      return noEnvironment();
    },
    site: "public",
    cookies: [],
  };
  const { status } = await effectHandler(nobody.request, build(Layer.succeed(Caller, nobody)));
  return status;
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
