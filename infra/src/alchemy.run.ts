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

const resendApiKeyConfig = Config.Redacted("RESEND_API_KEY").pipe(Config.option);
const inquiryToEmailConfig = Config.NonEmptyString("INQUIRY_TO_EMAIL").pipe(Config.option);
const inquiryFromEmailConfig = Config.NonEmptyString("INQUIRY_FROM_EMAIL").pipe(Config.option);
const inquiryWebhookUrlConfig = Config.Redacted("INQUIRY_WEBHOOK_URL").pipe(Config.option);
const turnstileSecretKeyConfig = Config.Redacted("TURNSTILE_SECRET_KEY").pipe(Config.option);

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
    const baseDomain = Option.getOrUndefined(yield* customDomainConfig);
    const configuredSiteUrl = Option.getOrUndefined(yield* siteUrlConfig);
    const configuredAppUrl = yield* appUrlConfig;

    const resendApiKey = Option.getOrUndefined(yield* resendApiKeyConfig);
    const inquiryToEmail = Option.getOrUndefined(yield* inquiryToEmailConfig);
    const inquiryFromEmail = Option.getOrUndefined(yield* inquiryFromEmailConfig);
    const inquiryWebhookUrl = Option.getOrUndefined(yield* inquiryWebhookUrlConfig);
    const turnstileSecretKey = Option.getOrUndefined(yield* turnstileSecretKeyConfig);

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
        runWorkerFirst: ["/api/*", "/robots.txt", "/sitemap.xml"],
      },
      compatibility: {
        flags: ["nodejs_compat"],
      },
      ...(stageDomain ? { domain: stageDomain } : {}),
      env: {
        STAGE: stage,
        SITE_URL: siteUrl,
        VITE_APP_URL: appUrl,
        ...(resendApiKey ? { RESEND_API_KEY: resendApiKey } : {}),
        ...(inquiryToEmail ? { INQUIRY_TO_EMAIL: inquiryToEmail } : {}),
        ...(inquiryFromEmail ? { INQUIRY_FROM_EMAIL: inquiryFromEmail } : {}),
        ...(inquiryWebhookUrl ? { INQUIRY_WEBHOOK_URL: inquiryWebhookUrl } : {}),
        ...(turnstileSecretKey ? { TURNSTILE_SECRET_KEY: turnstileSecretKey } : {}),
        // Future D1 binding:
        // DB: db,
      },
    });

    // Future: Add the separate learning portal Worker for `app.bubblychinese.academy`
    // (production) and `staging-app.bubblychinese.academy` (staging):
    //
    // const app = yield* Cloudflare.Worker("App", {
    //   name: stage === "production" ? "bubblychinese-app" : `bubblychinese-app-${stage}`,
    //   main: "../apps/app/.output/server/index.mjs",
    //   assets: { directory: "../apps/app/.output/public" },
    //   compatibility: { flags: ["nodejs_compat"] },
    //   ...(stageAppDomain ? { domain: stageAppDomain } : {}),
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
