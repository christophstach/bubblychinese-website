import * as ConfigProvider from "effect/ConfigProvider";
import * as Effect from "effect/Effect";
import { expect, test, vi } from "vitest";
import "../src/alchemy.run";

// Stands in for Alchemy and Cloudflare, and notes what the stack declares.
const { declared, stage } = vi.hoisted(() => {
  const values: { stack?: Effect.Effect<unknown>; appUrl?: string } = {};
  return { declared: values, stage: { name: "" } };
});
vi.mock("alchemy", async () => {
  const { sync } = await import("effect/Effect");
  return {
    Stage: sync(() => stage.name),
    Stack: (_name: string, _options: object, stack: Effect.Effect<unknown>) => {
      declared.stack = stack;
    },
  };
});
vi.mock("@alchemy.run/cloudflare", async () => {
  const { sync } = await import("effect/Effect");
  return {
    providers: () => ({}),
    Website: {
      Vite: (_id: string, { env }: { env: { VITE_APP_URL: string } }) =>
        sync(() => {
          declared.appUrl = env.VITE_APP_URL;
          return {};
        }),
    },
  };
});
vi.mock("../src/identity", async () => {
  const { succeed } = await import("effect/Effect");
  return { localPort: () => ({}), platform: () => succeed({ origins: {} }) };
});

async function appUrl(name: string, values: Record<string, string>) {
  if (!declared.stack) throw new Error("No stack");
  stage.name = name;
  const config = ConfigProvider.fromUnknown(values);
  await Effect.runPromise(
    declared.stack.pipe(Effect.provideService(ConfigProvider.ConfigProvider, config)),
  );
  return declared.appUrl;
}

test.each(["production", "staging"])(
  "in %s, the learning app's address is never guessed from the domain",
  async (name) => {
    const CUSTOM_DOMAIN = "www.example.test";
    const VITE_APP_URL = "https://learn.example.test";
    expect(await appUrl(name, { CUSTOM_DOMAIN })).toBe("https://bubblychinese.academy");
    expect(await appUrl(name, { CUSTOM_DOMAIN, VITE_APP_URL })).toBe(VITE_APP_URL);
  },
);
