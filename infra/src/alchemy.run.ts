import * as Cloudflare from "@alchemy.run/cloudflare";
import * as Alchemy from "alchemy";
import * as Config from "effect/Config";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import { localPort, platform } from "./identity";

export const INFRA_APP_NAME = "bubblychinese-website";

const DEFAULT_SITE_URL = "https://bubblychinese.academy";
const DEFAULT_APP_URL = "https://app.bubblychinese.academy";

const customDomainConfig = Config.NonEmptyString("CUSTOM_DOMAIN").pipe(Config.option);
const siteUrlConfig = Config.NonEmptyString("SITE_URL").pipe(Config.option);
const appUrlConfig = Config.NonEmptyString("VITE_APP_URL").pipe(
  Config.withDefault(DEFAULT_APP_URL),
);
const calendlyUrlConfig = Config.NonEmptyString("VITE_CALENDLY_URL").pipe(Config.option);
const calendlyIntroUrlConfig = Config.NonEmptyString("VITE_CALENDLY_INTRO_URL").pipe(Config.option);
const calendlyClassUrlConfig = Config.NonEmptyString("VITE_CALENDLY_CLASS_URL").pipe(Config.option);

const inquiryToEmailConfig = Config.NonEmptyString("INQUIRY_TO_EMAIL").pipe(Config.option);
const inquiryFromEmailConfig = Config.NonEmptyString("INQUIRY_FROM_EMAIL").pipe(Config.option);
const inquiryWebhookUrlConfig = Config.Redacted("INQUIRY_WEBHOOK_URL").pipe(Config.option);
const turnstileSecretKeyConfig = Config.Redacted("TURNSTILE_SECRET_KEY").pipe(Config.option);

function extractBareEmailAddress(value: string): string {
  const angleMatch = /<([^<>\s]+@[^<>\s]+)>/u.exec(value.trim());
  return angleMatch?.[1]?.trim() ?? value.trim();
}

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
export const stack = Alchemy.Stack(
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
    const calendlyUrl = Option.getOrUndefined(yield* calendlyUrlConfig);
    const calendlyIntroUrl = Option.getOrUndefined(yield* calendlyIntroUrlConfig);
    const calendlyClassUrl = Option.getOrUndefined(yield* calendlyClassUrlConfig);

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

    // Attach Cloudflare Email Service (`send_email`) only when a verified destination
    // address is configured via INQUIRY_TO_EMAIL so deploys remain zero-config until
    // the zone and verified destination address are ready.
    const inquiryEmail = inquiryToEmail
      ? yield* Cloudflare.Email.SendEmail("InquiryEmail", {
          destinationAddress: extractBareEmailAddress(inquiryToEmail),
          ...(inquiryFromEmail
            ? { allowedSenderAddresses: [extractBareEmailAddress(inquiryFromEmail)] }
            : {}),
        })
      : undefined;

    const academy = yield* platform(stage, siteUrl, baseDomain);

    const web = yield* Cloudflare.Website.Vite("Web", {
      name: workerName,
      ...localPort(academy.origins.public),
      rootDir: "../apps/web",
      memo: {
        include: ["**/*", "../../packages/*/src/**"],
        lockfile: true,
      },
      assets: {
        runWorkerFirst: ["/api/*", "/robots.txt", "/sitemap.xml"],
      },
      compatibility: {
        flags: ["nodejs_compat"],
      },
      ...(stageDomain ? { domain: stageDomain } : {}),
      env: {
        STAGE: stage,
        SITE_URL: academy.origins.public,
        VITE_SITE_URL: academy.origins.public,
        VITE_APP_URL: appUrl,
        ...(calendlyUrl ? { VITE_CALENDLY_URL: calendlyUrl } : {}),
        ...(calendlyIntroUrl ? { VITE_CALENDLY_INTRO_URL: calendlyIntroUrl } : {}),
        ...(calendlyClassUrl ? { VITE_CALENDLY_CLASS_URL: calendlyClassUrl } : {}),
        ...(inquiryEmail ? { INQUIRY_EMAIL: inquiryEmail } : {}),
        ...(inquiryToEmail ? { INQUIRY_TO_EMAIL: inquiryToEmail } : {}),
        ...(inquiryFromEmail ? { INQUIRY_FROM_EMAIL: inquiryFromEmail } : {}),
        ...(inquiryWebhookUrl ? { INQUIRY_WEBHOOK_URL: inquiryWebhookUrl } : {}),
        ...(turnstileSecretKey ? { TURNSTILE_SECRET_KEY: turnstileSecretKey } : {}),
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
