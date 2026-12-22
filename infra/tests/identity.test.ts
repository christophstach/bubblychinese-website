import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { copyMigrations } from "../src/migrations";
import { platformLayout, stageOrigins } from "../src/stage";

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
  const names = (layout: typeof live) => [layout.database, layout.api.name, layout.members.name];
  expect(names(live).filter((name) => names(trial).includes(name))).toEqual([]);
  expect(names(live)).toEqual(["bubblychinese-db", "bubblychinese-api", "bubblychinese-members"]);
});

test("the API has no public address and the portal uses its own domain", () => {
  const { api, members } = platformLayout("production", production);
  expect(api.workersDev).toBe(false);
  expect("domain" in api).toBe(false);
  expect(members).toMatchObject({ domain: "members.bubblychinese.academy", workersDev: false });
  const trial = platformLayout("staging", {
    ...staging,
    members: "https://bubblychinese-members-staging.example.workers.dev",
  });
  expect(trial.members.workersDev).toBe(true);
  expect("domain" in trial.members).toBe(false);
});

test("Alchemy gets every migration without the Drizzle journal it rejects", async () => {
  const target = await mkdtemp(join(tmpdir(), "migrations-"));
  try {
    copyMigrations(target);
    const source = await readdir(new URL("../../apps/api/migrations", import.meta.url));
    expect(await readdir(target)).toEqual(source.filter((name) => name.endsWith(".sql")));
  } finally {
    await rm(target, { recursive: true });
  }
});
