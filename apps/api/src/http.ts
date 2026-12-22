import type { Portal } from "@bubblychinese/contracts";
import { AcademyApi } from "@bubblychinese/contracts";
import { Context, Effect, Layer } from "effect";
import { HttpRouter, HttpServer } from "effect/http";
import { HttpApiBuilder } from "effect/http-api";
import type { ApiEnv } from "./index";
import { principal, Unauthenticated } from "./session";

// Supplied per request, so no layer ever holds a signed-in person.
class Caller extends Context.Service<Caller, { request: Request; env: ApiEnv; portal: Portal }>()(
  "academy/Caller",
) {}

const currentPrincipal = Caller.pipe(
  Effect.flatMap(({ request, env, portal }) =>
    Effect.tryPromise({
      try: () => principal(request, env, portal),
      catch: (error) => ({
        _tag:
          error instanceof Unauthenticated
            ? ("Unauthenticated" as const)
            : ("TemporaryFailure" as const),
        requestId: crypto.randomUUID(),
      }),
    }),
  ),
);

const identity = HttpApiBuilder.group(AcademyApi, "identity", (handlers) =>
  handlers.handle("me", () => currentPrincipal),
);
const routes = HttpApiBuilder.layer(AcademyApi).pipe(
  Layer.provide(identity),
  Layer.provide(HttpServer.layerServices),
);
const { handler: effectHandler } = HttpRouter.toWebHandler(routes, { disableLogger: true });

export function handler(request: Request, env: ApiEnv, portal: Portal): Promise<Response> {
  return effectHandler(request, Context.make(Caller, { request, env, portal }));
}
