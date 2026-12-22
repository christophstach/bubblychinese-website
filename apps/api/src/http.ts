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
export const { handler } = HttpRouter.toWebHandler(routes, { disableLogger: true });
