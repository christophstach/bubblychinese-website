import * as Cloudflare from "@alchemy.run/cloudflare";
import * as RemovalPolicy from "alchemy/RemovalPolicy";
import * as Config from "effect/Config";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Redacted from "effect/Redacted";
import { copyMigrations } from "./migrations";
import { platformLayout, stageOrigins } from "./stage";

const optional = (name: string) =>
  Config.NonEmptyString(name).pipe(
    Config.option,
    Config.map((value) => Option.getOrUndefined(value)),
  );
const secret = (name: string) => Config.Redacted(name);

const MIN_SECRET = 32;
const strongSecret = (name: string) =>
  secret(name).pipe(
    Effect.tap((value) =>
      Redacted.value(value).length < MIN_SECRET
        ? Effect.die(new Error(`${name} needs at least ${MIN_SECRET} characters`))
        : Effect.void,
    ),
  );

// Local sites must listen where the API expects them.
export const localPort = (origin: string) => {
  const { hostname, port } = new URL(origin);
  return hostname === "localhost" ? { dev: { port: Number(port), strictPort: true } } : {};
};

// The student portal, its private API and their database. Off until ACADEMY_PLATFORM
// is "on", so deploying the public website alone never creates them.
export const platform = (stage: string, publicUrl: string, domain: string | undefined) =>
  Effect.gen(function* () {
    if ((yield* optional("ACADEMY_PLATFORM")) !== "on") return null;

    const origins = stageOrigins(stage, {
      domain,
      public: publicUrl,
      members: yield* optional("MEMBERS_URL"),
      admin: yield* optional("ADMIN_URL"),
    });
    const layout = platformLayout(stage, origins);
    const live = stage === "production";
    const previousPepper = Option.getOrUndefined(
      yield* secret("PASSWORD_PEPPER_PREVIOUS").pipe(Config.option),
    );

    const database = yield* Cloudflare.D1.Database("Database", {
      name: layout.database,
      migrations: copyMigrations(".alchemy/migrations"),
    }).pipe(live ? RemovalPolicy.protect() : RemovalPolicy.destroy());

    const api = yield* Cloudflare.Worker("Api", {
      ...layout.api,
      main: "../apps/api/src/index.ts",
      compatibility: { flags: ["nodejs_compat"] },
      crons: ["* * * * *"],
      env: {
        STAGE: stage,
        ORIGINS: origins,
        DB: database,
        MEMBERS_AUTH_SECRET: yield* strongSecret("MEMBERS_AUTH_SECRET"),
        ADMIN_AUTH_SECRET: yield* strongSecret("ADMIN_AUTH_SECRET"),
        MAIL_SECRET: yield* strongSecret("MAIL_SECRET"),
        PASSWORD_PEPPER: yield* strongSecret("PASSWORD_PEPPER"),
        ...(previousPepper ? { PASSWORD_PEPPER_PREVIOUS: previousPepper } : {}),
        GOOGLE_CLIENT_ID: yield* Config.NonEmptyString("GOOGLE_CLIENT_ID"),
        GOOGLE_CLIENT_SECRET: yield* secret("GOOGLE_CLIENT_SECRET"),
        RESEND_API_KEY: yield* secret("RESEND_API_KEY"),
        MAIL_FROM: yield* Config.NonEmptyString("MAIL_FROM"),
        STAFF_EMAIL: yield* Config.NonEmptyString("STAFF_EMAIL"),
        // Outside production every message goes to this inbox instead of to students.
        ...(live ? {} : { MAIL_REDIRECT: yield* Config.NonEmptyString("MAIL_REDIRECT") }),
      },
    });

    yield* Cloudflare.Website.Vite("Members", {
      ...layout.members,
      ...localPort(origins.members),
      rootDir: "../apps/members",
      memo: { include: ["**/*", "../../packages/*/src/**"], lockfile: true },
      assets: { runWorkerFirst: ["/api/*", "/robots.txt"] },
      compatibility: { flags: ["nodejs_compat"] },
      env: { STAGE: stage, SITE_URL: origins.members, VITE_SITE_URL: origins.public, API: api },
    });

    return { api, origins };
  });
