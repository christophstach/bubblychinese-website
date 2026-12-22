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
import { exchange } from "./attempts";
import { Failure } from "./failure";
import type { ApiEnv } from "./index";
import { invitationHistory, issue, revoke } from "./invitations";
import { principal } from "./session";

interface CallerInfo {
  request: Request;
  env: ApiEnv;
  portal: Portal;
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
        catch: (error) => ({
          _tag: error instanceof Failure ? error.tag : ("TemporaryFailure" as const),
          requestId: crypto.randomUUID(),
        }),
      }),
    ),
  );

const signedIn = <A>(operation: (env: ApiEnv, me: Me) => Promise<A>) =>
  attempt(async ({ request, env, portal }) =>
    operation(env, await principal(request, env, portal)),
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

const invitations = HttpApiBuilder.group(AcademyApi, "invitations", (handlers) =>
  handlers
    .handle("invitationHistory", ({ params }) =>
      signedIn((env, me) => invitationHistory(env, me, params.id)),
    )
    .handle("invite", ({ params, payload, headers }) =>
      signedIn((env, me) => issue(env, me, params.id, payload, headers["idempotency-key"])),
    )
    .handle("revokeInvitation", ({ params, payload, headers }) =>
      signedIn((env, me) => revoke(env, me, params.id, payload.reason, headers["idempotency-key"])),
    )
    .handle("exchange", ({ payload }) =>
      attempt(async ({ request, env, portal, cookies }) => {
        const result = await exchange(env, request, portal, payload.token);
        cookies.push(result.cookie);
        return result.exchange;
      }),
    ),
);

const routes = HttpApiBuilder.layer(AcademyApi).pipe(
  Layer.provide([identity, directory, invitations]),
  Layer.provide(HttpServer.layerServices),
);
const { handler: effectHandler } = HttpRouter.toWebHandler(routes, { disableLogger: true });

export async function handler(request: Request, env: ApiEnv, portal: Portal): Promise<Response> {
  const cookies: string[] = [];
  const response = await effectHandler(
    request,
    Context.make(Caller, { request, env, portal, cookies }),
  );
  for (const cookie of cookies) response.headers.append("set-cookie", cookie);
  return response;
}
