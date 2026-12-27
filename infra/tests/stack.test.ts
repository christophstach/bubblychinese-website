import * as ConfigProvider from "effect/ConfigProvider";
import * as Effect from "effect/Effect";
import { expect, test, vi } from "vitest";
import "../src/alchemy.run";

// Stands in for Alchemy and Cloudflare, and notes what the stack declares.
const { declared, stage } = vi.hoisted(() => {
  const values: {
    stack?: Effect.Effect<unknown>;
    website?: { env: { VITE_APP_URL: string }; domain?: string; workersDev?: boolean };
  } = {};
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
      Vite: (_id: string, props: NonNullable<typeof declared.website>) =>
        sync(() => {
          declared.website = props;
          return {};
        }),
    },
  };
});
vi.mock("../src/identity", async () => {
  const { succeed } = await import("effect/Effect");
  return { localPort: () => ({}), platform: () => succeed({ origins: {} }) };
});

async function website(name: string, values: Record<string, string>) {
  if (!declared.stack) throw new Error("No stack");
  stage.name = name;
  const config = ConfigProvider.fromUnknown(values);
  await Effect.runPromise(
    declared.stack.pipe(Effect.provideService(ConfigProvider.ConfigProvider, config)),
  );
  if (!declared.website) throw new Error("No website");
  return declared.website;
}

const appUrl = async (name: string, values: Record<string, string>) =>
  (await website(name, values)).env.VITE_APP_URL;

test.each(["production", "staging"])(
  "in %s, the learning app's address is never guessed from the domain",
  async (name) => {
    const CUSTOM_DOMAIN = "www.example.test";
    const VITE_APP_URL = "https://learn.example.test";
    expect(await appUrl(name, { CUSTOM_DOMAIN })).toBe("https://bubblychinese.academy");
    expect(await appUrl(name, { CUSTOM_DOMAIN, VITE_APP_URL })).toBe(VITE_APP_URL);
  },
);

// The forms work only on the site's own address, so a second address would mislead people.
test.each([
  ["production", "www.example.test", "www.example.test"],
  ["staging", "example.test", "staging.example.test"],
])(
  "with its own domain, the website in %s answers only there",
  async (name, CUSTOM_DOMAIN, domain) => {
    expect(await website(name, { CUSTOM_DOMAIN })).toMatchObject({ domain, workersDev: false });
  },
);

test.each(["staging", "dev_someone"])(
  "without a domain, the website in %s keeps its workers.dev address",
  async (name) => {
    const declaredWebsite = await website(name, {});
    expect(declaredWebsite.domain).toBeUndefined();
    expect(declaredWebsite.workersDev).toBe(true);
  },
);
