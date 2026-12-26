import { fileURLToPath } from "node:url";
import { AcademyApi, makeClient, MeSchema } from "@bubblychinese/contracts";
import { Effect, Schema } from "effect";
import { FetchHttpClient } from "effect/http";
import { build } from "vite";
import { expect, onTestFinished, test } from "vitest";
import { fixture } from "./fixture";
import { anyText } from "./matchers";

type Client = Effect.Success<ReturnType<typeof makeClient>>;

test("me requires a portal session", async () => {
  const f = await fixture();
  onTestFinished(f.dispose);
  const baseUrl = f.env.ORIGINS.members;
  const portal = (request: Request) => f.request(request.url);
  expect(AcademyApi.groups.identity.endpoints.me.path).toBe("/api/v1/me");
  const response = await portal(new Request(baseUrl + "/api/v1/me"));
  expect(response.status).toBe(401);
  const denial = await makeClient(baseUrl).pipe(
    Effect.flatMap((client) => client.identity.me()),
    Effect.flip,
    Effect.provide(FetchHttpClient.layer),
    Effect.provideService(FetchHttpClient.Fetch, (input, init) => portal(new Request(input, init))),
    Effect.runPromise,
  );
  expect(denial).toMatchObject({
    _tag: "Unauthenticated",
    requestId: anyText(),
  });
});

test("the typed client understands sign-in answers that have only a status", async () => {
  const f = await fixture();
  onTestFinished(f.dispose);
  const baseUrl = f.env.ORIGINS.members;
  const ask = <A, E>(call: (client: Client) => Effect.Effect<A, E>) =>
    makeClient(baseUrl).pipe(
      Effect.flatMap(call),
      Effect.provide(FetchHttpClient.layer),
      Effect.provideService(FetchHttpClient.Fetch, async (input, init) => {
        const { url, method, headers, body } = new Request(input, init);
        const text = body === null ? null : await new Response(body).text();
        return f.request(url, { method, headers, body: text });
      }),
      Effect.runPromise,
    );
  const email = "mei@example.test";
  const payload = { email, password: "correct horse battery" };
  const denial = await ask(({ auth }) => Effect.flip(auth.signInWithPassword({ payload })));
  expect(denial).toEqual({ _tag: "Unauthenticated" });
  // Fails if the answer isn't the declared one.
  await ask(({ auth }) =>
    auth.requestRecovery({ payload: { email, form: { website: "", filledMs: 2000 } } }),
  );
  const { url } = await ask(({ auth }) => auth.signInWithGoogle({ payload: {} }));
  expect(new URL(url).origin).toBe("https://accounts.google.com");
  const withNext = await ask(({ auth }) =>
    auth.signInWithGoogle({ payload: { next: "/packages" } }),
  );
  expect(new URL(withNext.url).origin).toBe("https://accounts.google.com");
});

test("errors are safe to display", async () => {
  const f = await fixture();
  onTestFinished(f.dispose);
  const baseUrl = f.env.ORIGINS.members;
  const portal = (request: Request) => f.request(request.url);
  const response = await portal(new Request(baseUrl + "/api/v1/me"));
  expect(await response.json()).toEqual({
    _tag: "Unauthenticated",
    requestId: anyText(),
  });
  const profile = {
    userId: "test",
    portal: "members",
    roles: ["member"],
    studentId: null,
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
