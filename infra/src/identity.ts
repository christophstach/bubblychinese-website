import * as Cloudflare from "@alchemy.run/cloudflare";
import { AlchemyContext } from "alchemy/AlchemyContext";
import * as RemovalPolicy from "alchemy/RemovalPolicy";
import * as Config from "effect/Config";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Redacted from "effect/Redacted";
import { copyMigrations } from "./migrations";
import { platformLayout, stageOrigins } from "./stage";
import { WORKER_FIRST } from "./worker-first";

const LOCAL = {
  public: "http://localhost:1337",
  members: "http://localhost:1338",
  admin: "http://localhost:1339",
};
const LOCAL_API_PORT = 1340;
const MIN_SECRET = 32;

const optional = (name: string) =>
  Config.NonEmptyString(name).pipe(
    Config.option,
    Config.map((value) => Option.getOrUndefined(value)),
  );
// Every value is required on a real stage. Local development works without any setup.
const required = (dev: boolean, name: string) =>
  dev ? Effect.succeed(`local-${name}`) : Config.NonEmptyString(name);
const secret = (dev: boolean, name: string) =>
  dev ? Effect.succeed(Redacted.make(`local-${name}`)) : Config.Redacted(name);
const strongSecret = (dev: boolean, name: string) =>
  dev
    ? Effect.succeed(Redacted.make(`local-${name}`.padEnd(MIN_SECRET, "-")))
    : Config.Redacted(name).pipe(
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

// Reads everything the platform needs before any resource is declared.
export const platformSettings = (
  dev: boolean,
  stage: string,
  publicUrl: string,
  domain: string | undefined,
) =>
  Effect.gen(function* () {
    const origins = dev
      ? LOCAL
      : stageOrigins(stage, {
          domain,
          public: publicUrl,
          members: yield* optional("MEMBERS_URL"),
          admin: yield* optional("ADMIN_URL"),
        });
    const previousPepper = Option.getOrUndefined(
      yield* Config.Redacted("PASSWORD_PEPPER_PREVIOUS").pipe(Config.option),
    );
    const env = {
      STAGE: stage,
      ORIGINS: origins,
      REQUEST_LIMIT: Cloudflare.RateLimit(
        "REQUEST_LIMIT",
        platformLayout(stage, origins).requestLimit,
      ),
      MEMBERS_AUTH_SECRET: yield* strongSecret(dev, "MEMBERS_AUTH_SECRET"),
      ADMIN_AUTH_SECRET: yield* strongSecret(dev, "ADMIN_AUTH_SECRET"),
      MAIL_SECRET: yield* strongSecret(dev, "MAIL_SECRET"),
      PASSWORD_PEPPER: yield* strongSecret(dev, "PASSWORD_PEPPER"),
      ...(previousPepper ? { PASSWORD_PEPPER_PREVIOUS: previousPepper } : {}),
      GOOGLE_CLIENT_ID: yield* required(dev, "GOOGLE_CLIENT_ID"),
      GOOGLE_CLIENT_SECRET: yield* secret(dev, "GOOGLE_CLIENT_SECRET"),
      CALENDAR_CLIENT_ID: yield* required(dev, "CALENDAR_CLIENT_ID"),
      CALENDAR_CLIENT_SECRET: yield* secret(dev, "CALENDAR_CLIENT_SECRET"),
      CALENDAR_SECRET: yield* strongSecret(dev, "CALENDAR_SECRET"),
      // Without the email binding the API queues messages and sends nothing.
      ...(dev
        ? {}
        : {
            EMAIL: yield* Cloudflare.Email.SendEmail("Email"),
            MAIL_FROM: yield* Config.NonEmptyString("MAIL_FROM"),
            ADMIN_EMAIL: yield* Config.NonEmptyString("ADMIN_EMAIL"),
          }),
      // Outside production every message goes to this inbox instead of to students.
      ...(dev || stage === "production"
        ? {}
        : { MAIL_REDIRECT: yield* Config.NonEmptyString("MAIL_REDIRECT") }),
    };
    return { origins, env };
  });

// The two portals, their private API and its database.
export const platform = (stage: string, publicUrl: string, domain: string | undefined) =>
  Effect.gen(function* () {
    const { dev } = yield* AlchemyContext;
    const { origins, env } = yield* platformSettings(dev, stage, publicUrl, domain);
    const layout = platformLayout(stage, origins);
    const live = stage === "production";

    const database = yield* Cloudflare.D1.Database("Database", {
      name: layout.database,
      migrations: copyMigrations(".alchemy/migrations"),
    }).pipe(live ? RemovalPolicy.protect() : RemovalPolicy.destroy());

    const api = yield* Cloudflare.Worker("Api", {
      ...layout.api,
      dev: { port: LOCAL_API_PORT },
      main: "../apps/api/src/worker.ts",
      compatibility: { flags: ["nodejs_compat"] },
      crons: ["* * * * *"],
      env: { ...env, DB: database },
    });

    const portal = (id: string, site: "members" | "admin") =>
      Cloudflare.Website.Vite(id, {
        ...layout[site],
        ...localPort(origins[site]),
        rootDir: `../apps/${site}`,
        memo: { include: ["**/*", "../../packages/*/src/**"], lockfile: true },
        assets: { runWorkerFirst: WORKER_FIRST.portal },
        compatibility: { flags: ["nodejs_compat"] },
        env: { SITE_URL: origins[site], VITE_SITE_URL: origins.public, API: api },
      });
    yield* portal("Members", "members");
    yield* portal("Admin", "admin");

    return { api, origins };
  });
