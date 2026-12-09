import { getSiteOrigin } from "../lib/env";
import { isCloudflareSendEmailBinding, type InquiryRuntimeEnv } from "./inquiry";

export type RuntimeEnv = Record<string, unknown>;

const SITEMAP_PATHS = ["/", "/courses", "/about", "/pricing", "/book"] as const;
const SITEMAP_LASTMOD = "2026-12-09";

function readEnvString(env: RuntimeEnv, key: string): string | undefined {
  const value = env[key];
  if (typeof value !== "string") {
    return undefined;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function isRecord(value: unknown): value is RuntimeEnv {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function readRuntimeEnv(request: Request): RuntimeEnv {
  const cfEnv = (
    request as Request & {
      runtime?: { cloudflare?: { env?: RuntimeEnv } };
    }
  ).runtime?.cloudflare?.env;
  const rawGlobalEnv: unknown = Reflect.get(globalThis, "__env__");
  const globalEnv = isRecord(rawGlobalEnv) ? rawGlobalEnv : undefined;
  const nodeEnv = typeof process !== "undefined" ? process.env : undefined;

  const merged: RuntimeEnv = {
    ...nodeEnv,
    ...globalEnv,
    ...cfEnv,
  };

  const inquiryEmailBinding = cfEnv?.INQUIRY_EMAIL ?? globalEnv?.INQUIRY_EMAIL;
  if (inquiryEmailBinding !== undefined) {
    merged.INQUIRY_EMAIL = inquiryEmailBinding;
  }

  return merged;
}

export function toInquiryRuntimeEnv(env: RuntimeEnv): InquiryRuntimeEnv {
  const toEmail = readEnvString(env, "INQUIRY_TO_EMAIL");
  const fromEmail = readEnvString(env, "INQUIRY_FROM_EMAIL");
  const webhookUrl = readEnvString(env, "INQUIRY_WEBHOOK_URL");
  const turnstileSecretKey = readEnvString(env, "TURNSTILE_SECRET_KEY");

  return {
    ...(isCloudflareSendEmailBinding(env.INQUIRY_EMAIL)
      ? { INQUIRY_EMAIL: env.INQUIRY_EMAIL }
      : {}),
    ...(toEmail !== undefined ? { INQUIRY_TO_EMAIL: toEmail } : {}),
    ...(fromEmail !== undefined ? { INQUIRY_FROM_EMAIL: fromEmail } : {}),
    ...(webhookUrl !== undefined ? { INQUIRY_WEBHOOK_URL: webhookUrl } : {}),
    ...(turnstileSecretKey !== undefined ? { TURNSTILE_SECRET_KEY: turnstileSecretKey } : {}),
  };
}

export function isNonProductionRequest(url: URL, env: RuntimeEnv): boolean {
  const stage = readEnvString(env, "STAGE")?.toLowerCase();
  if (stage === "staging" || stage === "preview" || stage === "dev") {
    return true;
  }
  const hostname = url.hostname.toLowerCase();
  return hostname.startsWith("staging.") || hostname.endsWith(".workers.dev");
}

export function resolveConfiguredSiteOrigin(env: RuntimeEnv): string {
  const configured = readEnvString(env, "SITE_URL") ?? readEnvString(env, "VITE_SITE_URL");
  if (configured) {
    return configured.replace(/\/+$/u, "");
  }
  return getSiteOrigin();
}

export function buildTrailingSlashRedirect(url: URL): Response | undefined {
  if (url.pathname.length > 1 && url.pathname.endsWith("/")) {
    const normalizedPath = url.pathname.replace(/\/+$/u, "") || "/";
    const target = `${normalizedPath}${url.search}`;
    return new Response(null, {
      status: 308,
      headers: {
        location: target,
        "cache-control": "public, max-age=3600",
      },
    });
  }
  return undefined;
}

export function buildRobotsTxtResponse(url: URL, env: RuntimeEnv): Response {
  const nonProduction = isNonProductionRequest(url, env);
  const siteOrigin = resolveConfiguredSiteOrigin(env);
  const body = nonProduction
    ? "User-agent: *\nDisallow: /\n"
    : `User-agent: *\nAllow: /\nDisallow: /api/\n\nSitemap: ${siteOrigin}/sitemap.xml\n`;

  const headers = new Headers({
    "content-type": "text/plain; charset=utf-8",
    "cache-control": "public, max-age=3600",
  });
  if (nonProduction) {
    headers.set("x-robots-tag", "noindex, nofollow");
  }

  return new Response(body, { status: 200, headers });
}

function escapeXml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

export function buildSitemapXmlResponse(url: URL, env: RuntimeEnv): Response {
  const nonProduction = isNonProductionRequest(url, env);
  const siteOrigin = resolveConfiguredSiteOrigin(env);

  const entries = SITEMAP_PATHS.map((routePath) => {
    const loc = `${siteOrigin}${routePath}`;
    return [
      "  <url>",
      `    <loc>${escapeXml(loc)}</loc>`,
      `    <lastmod>${SITEMAP_LASTMOD}</lastmod>`,
      "  </url>",
    ].join("\n");
  }).join("\n");

  const body = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    entries,
    "</urlset>",
    "",
  ].join("\n");

  const headers = new Headers({
    "content-type": "application/xml; charset=utf-8",
    "cache-control": "public, max-age=3600",
  });
  if (nonProduction) {
    headers.set("x-robots-tag", "noindex, nofollow");
  }

  return new Response(body, { status: 200, headers });
}

export function applySecurityAndCacheHeaders(
  response: Response,
  requestMethod: string,
  url: URL,
  env: RuntimeEnv,
): Response {
  const headers = new Headers(response.headers);
  const nonProduction = isNonProductionRequest(url, env);
  const isHttps = url.protocol === "https:";
  const contentType = headers.get("content-type") ?? "";
  const isHtml = contentType.includes("text/html");
  const isReadMethod =
    requestMethod.toUpperCase() === "GET" || requestMethod.toUpperCase() === "HEAD";

  headers.set("x-content-type-options", "nosniff");
  headers.set("x-frame-options", "DENY");
  headers.set("referrer-policy", "strict-origin-when-cross-origin");
  headers.set("permissions-policy", "camera=(), microphone=(), geolocation=(), payment=(), usb=()");

  if (isHttps) {
    headers.set("strict-transport-security", "max-age=31536000; includeSubDomains");
  }

  if (isHtml) {
    const cspDirectives = [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline'",
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: https:",
      "font-src 'self'",
      "connect-src 'self'",
      "frame-src https://www.youtube-nocookie.com https://www.youtube.com",
      "frame-ancestors 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      "object-src 'none'",
    ];
    if (isHttps) {
      cspDirectives.push("upgrade-insecure-requests");
    }
    headers.set("content-security-policy", cspDirectives.join("; "));
  }

  if (nonProduction || (isHtml && response.status >= 400)) {
    headers.set("x-robots-tag", "noindex, nofollow");
  }

  if (isHtml && isReadMethod) {
    if (response.status >= 400) {
      headers.set("cache-control", "no-store");
    } else if (response.status === 200 && !headers.has("cache-control")) {
      headers.set(
        "cache-control",
        "public, max-age=0, s-maxage=3600, stale-while-revalidate=86400",
      );
    }
  }

  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}
