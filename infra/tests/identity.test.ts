import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as ConfigProvider from "effect/ConfigProvider";
import * as Effect from "effect/Effect";
import { expect, test } from "vitest";
import { platformSettings } from "../src/identity";
import { copyMigrations } from "../src/migrations";
import { OBSERVABILITY, platformLayout, stageOrigins } from "../src/stage";

const production = {
  public: "https://bubblychinese.academy",
  members: "https://members.bubblychinese.academy",
  admin: "https://admin.bubblychinese.academy",
};
const staging = {
  public: "https://staging.bubblychinese.academy",
  members: "https://staging-members.bubblychinese.academy",
  admin: "https://staging-admin.bubblychinese.academy",
};

test("a domain gives every stage its own three addresses", () => {
  const domain = "bubblychinese.academy";
  expect(stageOrigins("production", { domain })).toEqual(production);
  expect(stageOrigins("staging", { domain })).toEqual(staging);
});

test("configured addresses win and are never guessed", () => {
  const workersDev = {
    public: "https://bubblychinese-website-staging.example.workers.dev",
    members: "https://bubblychinese-members-staging.example.workers.dev",
    admin: "https://bubblychinese-admin-staging.example.workers.dev",
  };
  expect(stageOrigins("staging", workersDev)).toEqual(workersDev);
  expect(() => stageOrigins("staging", { ...workersDev, admin: undefined })).toThrow(/admin/u);
});

test("only local development may use localhost", () => {
  const local = {
    public: "http://localhost:4301",
    members: "http://localhost:4302",
    admin: "http://localhost:4303",
  };
  expect(stageOrigins("dev", local)).toEqual(local);
  expect(() => stageOrigins("dev", staging)).toThrow(/does not belong/u);
  expect(() => stageOrigins("staging", local)).toThrow();
});

test.each([
  ["production on a staging address", "production", { ...production, members: staging.members }],
  ["production on workers.dev", "production", { ...production, admin: "https://a.b.workers.dev" }],
  ["staging on a production address", "staging", { ...staging, admin: production.admin }],
  ["two sites on one address", "staging", { ...staging, admin: staging.members }],
  ["an address with a path", "staging", { ...staging, members: staging.members + "/login" }],
  ["an unencrypted address", "staging", { ...staging, members: "http://members.example.test" }],
])("rejects %s", (_name, stage, config) => {
  expect(() => stageOrigins(stage, config)).toThrow();
});

test("staging and production share no identity resources", () => {
  const live = platformLayout("production", production);
  const trial = platformLayout("staging", staging);
  const names = (layout: typeof live) => [
    layout.database,
    layout.api.name,
    layout.members.name,
    layout.admin.name,
    layout.requestLimit.namespaceId,
  ];
  expect(names(live).filter((name) => names(trial).includes(name))).toEqual([]);
  expect(names(live)).toEqual([
    "bubblychinese-db",
    "bubblychinese-api",
    "bubblychinese-members",
    "bubblychinese-admin",
    1001,
  ]);
});

test("the API has no public address and each portal uses its own domain", () => {
  const { api, members, admin } = platformLayout("production", production);
  expect(api.workersDev).toBe(false);
  expect("domain" in api).toBe(false);
  expect(members).toMatchObject({ domain: "members.bubblychinese.academy", workersDev: false });
  expect(admin).toMatchObject({ domain: "admin.bubblychinese.academy", workersDev: false });
  const trial = platformLayout("staging", {
    ...staging,
    members: "https://bubblychinese-members-staging.example.workers.dev",
  });
  expect(trial.members.workersDev).toBe(true);
  expect("domain" in trial.members).toBe(false);
});

test("Alchemy gets every migration as one flat SQL file without snapshots", async () => {
  const target = await mkdtemp(join(tmpdir(), "migrations-"));
  try {
    copyMigrations(target);
    const source = new URL("../../apps/api/migrations/", import.meta.url);
    const folders = (await readdir(source, { withFileTypes: true }))
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .toSorted();
    const copies = (await readdir(target, { withFileTypes: true })).toSorted((a, b) =>
      a.name.localeCompare(b.name),
    );
    expect(copies.filter((copy) => !copy.isFile() || !copy.name.endsWith(".sql"))).toEqual([]);
    expect(
      await Promise.all(copies.map((copy) => readFile(join(target, copy.name), "utf8"))),
    ).toEqual(
      await Promise.all(
        folders.map((folder) => readFile(new URL(`${folder}/migration.sql`, source), "utf8")),
      ),
    );
  } finally {
    await rm(target, { recursive: true });
  }
});

const COMPLETE = {
  MEMBERS_AUTH_SECRET: "m".repeat(32),
  ADMIN_AUTH_SECRET: "a".repeat(32),
  MAIL_SECRET: "s".repeat(32),
  PASSWORD_PEPPER: "p".repeat(32),
  GOOGLE_CLIENT_ID: "client",
  GOOGLE_CLIENT_SECRET: "secret",
  CALENDAR_CLIENT_ID: "calendar-client",
  CALENDAR_CLIENT_SECRET: "calendar-secret",
  CALENDAR_SECRET: "c".repeat(32),
  MAIL_FROM: "hello@example.test",
  ADMIN_EMAIL: "ines@example.test",
  MAIL_REDIRECT: "inbox@example.test",
};
const settings = (stage: string, values: Record<string, string>) =>
  Effect.runPromise(
    platformSettings(false, stage, staging.public, "bubblychinese.academy").pipe(
      Effect.provideService(ConfigProvider.ConfigProvider, ConfigProvider.fromUnknown(values)),
    ),
  );

test("staging needs every value and stops without one", async () => {
  expect((await settings("staging", COMPLETE)).env).toMatchObject({
    ADMIN_EMAIL: "ines@example.test",
    MAIL_REDIRECT: "inbox@example.test",
  });
  const complete: Record<string, string> = COMPLETE;
  await Promise.all(
    Object.keys(complete).map(async (name) => {
      const { [name]: _missing, ...rest } = complete;
      await expect(settings("staging", rest)).rejects.toThrow(name);
    }),
  );
  await Promise.all(
    ["PASSWORD_PEPPER", "CALENDAR_SECRET"].map((name) =>
      expect(settings("staging", { ...COMPLETE, [name]: "short" })).rejects.toThrow(/at least 32/u),
    ),
  );
});

test("the API gets a rate limit whose counters no other stage shares", async () => {
  const { env } = await settings("staging", COMPLETE);
  expect(env.REQUEST_LIMIT).toMatchObject({
    name: "REQUEST_LIMIT",
    namespaceId: "1002",
    simple: { limit: 240, period: 60 },
  });
});

test("request addresses stay out of the logs of every Worker", () => {
  const { api, members, admin } = platformLayout("production", production);
  for (const worker of [api, members, admin]) expect(worker.observability).toBe(OBSERVABILITY);
  expect(OBSERVABILITY).toEqual({ enabled: true, logs: { enabled: true, invocationLogs: false } });
});
