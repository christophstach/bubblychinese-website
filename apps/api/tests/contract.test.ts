import { fileURLToPath } from "node:url";
import { AcademyApi, makeClient, MeSchema } from "@bubblychinese/contracts";
import { Effect, Schema } from "effect";
import { FetchHttpClient } from "effect/http";
import { build } from "vite";
import { expect, onTestFinished, test } from "vitest";
import { fixture } from "./fixture";

test("me requires a portal session", async () => {
  const f = await fixture();
  onTestFinished(f.dispose);
  const baseUrl = f.env.ORIGINS.members;
  const portal = (request: Request) => f.request(request.url);
  expect(AcademyApi.groups.identity.endpoints.me.path).toBe("/api/v1/me");
  const response = await portal(new Request(baseUrl + "/api/v1/me"));
  expect(response.status).toBe(401);
  expect(await response.json()).toMatchObject({
    _tag: "Unauthenticated",
    requestId: expect.any(String) as unknown,
  });
  const denial = await makeClient(baseUrl).pipe(
    Effect.flatMap((client) => client.identity.me()),
    Effect.flip,
    Effect.provide(FetchHttpClient.layer),
    Effect.provideService(FetchHttpClient.Fetch, (input, init) => portal(new Request(input, init))),
    Effect.runPromise,
  );
  expect(denial).toMatchObject({
    _tag: "Unauthenticated",
    requestId: expect.any(String) as unknown,
  });
});

test("errors are safe to display", async () => {
  const f = await fixture();
  onTestFinished(f.dispose);
  const baseUrl = f.env.ORIGINS.members;
  const portal = (request: Request) => f.request(request.url);
  const response = await portal(new Request(baseUrl + "/api/v1/me"));
  expect(await response.json()).toEqual({
    _tag: "Unauthenticated",
    requestId: expect.any(String) as unknown,
  });
  const profile = {
    userId: "test",
    portal: "members",
    roles: ["member"],
    studentId: null,
    teacherId: null,
  };
  expect(Schema.decodeSync(MeSchema)(profile)).toEqual(profile);
  expect(() => Schema.decodeSync(MeSchema)({ ...profile, ownerId: "other" })).toThrow();
  const clientModuleNames: string[] = [];
  await build({
    configFile: false,
    logLevel: "silent",
    build: {
      write: false,
      lib: {
        entry: fileURLToPath(import.meta.resolve("@bubblychinese/contracts")),
        formats: ["es"],
      },
    },
    plugins: [
      {
        name: "inspect-client",
        buildEnd() {
          clientModuleNames.push(...this.getModuleIds());
        },
      },
    ],
  });
  expect(clientModuleNames.some((name) => name.endsWith("/contracts/src/client.ts"))).toBe(true);
  expect(clientModuleNames.some((name) => /drizzle|better-auth|apps\/api/u.test(name))).toBe(false);
});
