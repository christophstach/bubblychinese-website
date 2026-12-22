import { fileURLToPath } from "node:url";
import { AcademyApi, makeClient, MeSchema } from "@bubblychinese/contracts";
import { Effect, Schema } from "effect";
import { FetchHttpClient } from "effect/http";
import { build } from "vite";
import { expect, test } from "vitest";
import { handle } from "../src/index";

test("me requires a portal session", async () => {
  const baseUrl = "https://api.invalid";
  expect(AcademyApi.groups.identity.endpoints.me.path).toBe("/api/v1/me");
  const response = await handle(new Request(baseUrl + "/api/v1/me"), { STAGE: "test" });
  expect(response.status).toBe(401);
  expect(await response.json()).toMatchObject({
    _tag: "Unauthenticated",
    requestId: expect.any(String) as unknown,
  });
  const denial = await makeClient(baseUrl).pipe(
    Effect.flatMap((client) => client.identity.me()),
    Effect.flip,
    Effect.provide(FetchHttpClient.layer),
    Effect.provideService(FetchHttpClient.Fetch, (input, init) =>
      handle(new Request(input, init), { STAGE: "test" }),
    ),
    Effect.runPromise,
  );
  expect(denial).toMatchObject({
    _tag: "Unauthenticated",
    requestId: expect.any(String) as unknown,
  });
});

test("errors are safe to display", async () => {
  const response = await handle(new Request("https://api.invalid/api/v1/me"), { STAGE: "test" });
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
