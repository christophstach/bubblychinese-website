import type { Me, Portal } from "@bubblychinese/contracts";
import { AcademyApi } from "@bubblychinese/contracts";
import { Context, Effect, Layer } from "effect";
import { HttpRouter, HttpServer } from "effect/http";
import { HttpApiBuilder } from "effect/http-api";
import { assign, unassign } from "./assignments";
import {
  changeStudent,
  createContact,
  createStudent,
  listStudents,
  memberProfile,
  readStudent,
  searchContacts,
} from "./directory";
import { Failure } from "./failure";
import type { ApiEnv } from "./index";
import { principal } from "./session";

// Supplied per request, so no layer ever holds a signed-in person.
class Caller extends Context.Service<Caller, { request: Request; env: ApiEnv; portal: Portal }>()(
  "academy/Caller",
) {}

// Runs an operation as the current person. Unexpected errors stay private.
const signedIn = <A>(operation: (env: ApiEnv, me: Me) => Promise<A>) =>
  Caller.pipe(
    Effect.flatMap(({ request, env, portal }) =>
      Effect.tryPromise({
        try: async () => operation(env, await principal(request, env, portal)),
        catch: (error) => ({
          _tag: error instanceof Failure ? error.tag : ("TemporaryFailure" as const),
          requestId: crypto.randomUUID(),
        }),
      }),
    ),
  );

const identity = HttpApiBuilder.group(AcademyApi, "identity", (handlers) =>
  handlers.handle("me", () => signedIn((_, me) => Promise.resolve(me))),
);

const directory = HttpApiBuilder.group(AcademyApi, "directory", (handlers) =>
  handlers
    .handle("profile", () => signedIn((env, me) => memberProfile(env.DB, me)))
    .handle("contacts", ({ query }) =>
      signedIn((env, me) => searchContacts(env.DB, me, query.search)),
    )
    .handle("createContact", ({ payload, headers }) =>
      signedIn((env, me) => createContact(env, me, payload, headers["idempotency-key"])),
    )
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
    .handle("assign", ({ params, headers }) =>
      signedIn((env, me) =>
        assign(env, me, params.id, params.teacherId, headers["idempotency-key"]),
      ),
    )
    .handle("unassign", ({ params, headers }) =>
      signedIn((env, me) =>
        unassign(env, me, params.id, params.teacherId, headers["idempotency-key"]),
      ),
    ),
);

const routes = HttpApiBuilder.layer(AcademyApi).pipe(
  Layer.provide([identity, directory]),
  Layer.provide(HttpServer.layerServices),
);
const { handler: effectHandler } = HttpRouter.toWebHandler(routes, { disableLogger: true });

export function handler(request: Request, env: ApiEnv, portal: Portal): Promise<Response> {
  return effectHandler(request, Context.make(Caller, { request, env, portal }));
}
