import * as Cloudflare from "@alchemy.run/cloudflare";
import * as Alchemy from "alchemy";
import * as Config from "effect/Config";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";

export const INFRA_APP_NAME = "bubblychinese-website";

const DEFAULT_SITE_URL = "https://bubblychinese.academy";
const DEFAULT_APP_URL = "https://app.bubblychinese.academy";

const customDomainConfig = Config.NonEmptyString("CUSTOM_DOMAIN").pipe(Config.option);
const siteUrlConfig = Config.NonEmptyString("SITE_URL").pipe(Config.option);
const appUrlConfig = Config.NonEmptyString("VITE_APP_URL").pipe(
  Config.withDefault(DEFAULT_APP_URL),
);

/**
 * Alchemy v2 (Effect v4) infrastructure stack for Bubbly Chinese Academy.
 *
 * Targets Cloudflare Workers Free Tier:
 * - Workers: 100,000 requests/day included
 * - Static Assets: unlimited static asset requests included
 */
export const stack = Alchemy.Stack(
  INFRA_APP_NAME,
  {
    providers: Cloudflare.providers(),
    state: Alchemy.localState(),
  },
  Effect.gen(function* () {
    const stage = yield* Alchemy.Stage;
    const customDomain = Option.getOrUndefined(yield* customDomainConfig);
    const configuredSiteUrl = Option.getOrUndefined(yield* siteUrlConfig);
    const appUrl = yield* appUrlConfig;

    const siteUrl =
      configuredSiteUrl ?? (customDomain ? `https://${customDomain}` : DEFAULT_SITE_URL);

    const workerName = stage === "production" ? INFRA_APP_NAME : `${INFRA_APP_NAME}-${stage}`;

    // Future: Add Cloudflare D1 database + Drizzle ORM bindings here when
    // dynamic data / student accounts are introduced:
    //
    // const db = yield* Cloudflare.D1.Database("Database", {
    //   name: stage === "production" ? "bubblychinese-db" : `bubblychinese-db-${stage}`,
    // });

    const web = yield* Cloudflare.Worker("Web", {
      name: workerName,
      main: "../apps/web/.output/server/index.mjs",
      assets: {
        directory: "../apps/web/.output/public",
      },
      compatibility: {
        flags: ["nodejs_compat"],
      },
      ...(customDomain ? { domain: customDomain } : {}),
      env: {
        SITE_URL: siteUrl,
        VITE_APP_URL: appUrl,
        // Future D1 binding:
        // DB: db,
      },
    });

    // Future: Add the separate learning portal Worker for `app.bubblychinese.academy`:
    //
    // const app = yield* Cloudflare.Worker("App", {
    //   name: stage === "production" ? "bubblychinese-app" : `bubblychinese-app-${stage}`,
    //   main: "../apps/app/.output/server/index.mjs",
    //   assets: { directory: "../apps/app/.output/public" },
    //   compatibility: { flags: ["nodejs_compat"] },
    //   domain: stage === "production" ? "app.bubblychinese.academy" : undefined,
    //   env: {
    //     DB: db,
    //     SITE_URL: siteUrl,
    //   },
    // });

    return {
      url: web.url,
      urls: web.urls,
      workerName: web.workerName,
    };
  }),
);

export default stack;
