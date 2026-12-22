import type { ApiEnv } from "./index";
import { caller } from "./boundary";
import { AcademyApi } from "@bubblychinese/contracts";
import { Effect, Layer } from "effect";
import { HttpRouter, HttpServer } from "effect/http";
import { HttpApiBuilder } from "effect/http-api";

const identity = HttpApiBuilder.group(AcademyApi, "identity", (handlers) =>
  handlers.handle("me", () =>
    Effect.fail({ _tag: "Unauthenticated" as const, requestId: crypto.randomUUID() }),
  ),
);
const routes = HttpApiBuilder.layer(AcademyApi).pipe(
  Layer.provide(identity),
  Layer.provide(HttpServer.layerServices),
);
const { handler: effectHandler } = HttpRouter.toWebHandler(routes, { disableLogger: true });

export function handler(request: Request, env: ApiEnv): Promise<Response> {
  caller(request, env.ORIGINS);
  return effectHandler(request);
}
