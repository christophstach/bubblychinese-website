import * as Cloudflare from "@alchemy.run/cloudflare";
import * as Alchemy from "alchemy";
import * as Config from "effect/Config";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import { localPort, platform } from "./identity";
import { OBSERVABILITY } from "./stage";
import { WORKER_FIRST } from "./worker-first";

const INFRA_APP_NAME = "bubblychinese-website";

const DEFAULT_SITE_URL = "https://bubblychinese.academy";
const DEFAULT_APP_URL = "https://app.bubblychinese.academy";

const customDomainConfig = Config.NonEmptyString("CUSTOM_DOMAIN").pipe(Config.option);
const siteUrlConfig = Config.NonEmptyString("SITE_URL").pipe(Config.option);
const appUrlConfig = Config.NonEmptyString("VITE_APP_URL").pipe(
  Config.withDefault(DEFAULT_APP_URL),
);

const state = Layer.unwrap(
  Effect.gen(function* () {
    const context = yield* Alchemy.AlchemyContext;
    return context.dev ? Alchemy.localState() : Cloudflare.state();
  }),
);

/**
 * Alchemy v2 (Effect v4) infrastructure stack for Bubbly Chinese Academy.
 *
 * Targets Cloudflare Workers Free Tier:
 * - Workers: 100,000 requests/day included
 * - Static Assets: unlimited static asset requests included
 * - Email Service: free sending to verified account destination addresses
 */
const stack = Alchemy.Stack(
  INFRA_APP_NAME,
  {
    providers: Cloudflare.providers(),
    state,
  },
  Effect.gen(function* () {
    const stage = yield* Alchemy.Stage;
    const baseDomain = Option.getOrUndefined(yield* customDomainConfig);
    const configuredSiteUrl = Option.getOrUndefined(yield* siteUrlConfig);
    const configuredAppUrl = yield* appUrlConfig;

    // Keep all domains single-level (*.bubblychinese.academy) so Cloudflare's
    // Free Tier Universal SSL covers both production and staging automatically.
    const stageDomain = baseDomain
      ? stage === "production"
        ? baseDomain
        : `${stage}.${baseDomain}`
      : undefined;

    const stageAppDomain = baseDomain
      ? stage === "production"
        ? `app.${baseDomain}`
        : `${stage}-app.${baseDomain}`
      : undefined;

    const siteUrl =
      configuredSiteUrl ?? (stageDomain ? `https://${stageDomain}` : DEFAULT_SITE_URL);
    const appUrl =
      stage === "production"
        ? configuredAppUrl
        : stageAppDomain
          ? `https://${stageAppDomain}`
          : configuredAppUrl;

    const workerName = stage === "production" ? INFRA_APP_NAME : `${INFRA_APP_NAME}-${stage}`;

    const academy = yield* platform(stage, siteUrl, baseDomain);

    const web = yield* Cloudflare.Website.Vite("Web", {
      name: workerName,
      observability: OBSERVABILITY,
      ...localPort(academy.origins.public),
      rootDir: "../apps/web",
      memo: {
        include: ["**/*", "../../packages/*/src/**"],
        lockfile: true,
      },
      assets: {
        runWorkerFirst: WORKER_FIRST.public,
      },
      compatibility: {
        flags: ["nodejs_compat"],
      },
      ...(stageDomain ? { domain: stageDomain } : {}),
      env: {
        STAGE: stage,
        VITE_STAGE: stage,
        SITE_URL: academy.origins.public,
        VITE_SITE_URL: academy.origins.public,
        VITE_APP_URL: appUrl,
        VITE_MEMBERS_URL: academy.origins.members,
        API: academy.api,
      },
    });

    return {
      url: web.url,
      urls: web.urls,
      workerName: web.workerName,
      membersUrl: academy.origins.members,
      adminUrl: academy.origins.admin,
    };
  }),
);

export default stack;
