import { getSiteOrigin } from "../lib/env";
import { PUBLIC_PAGES } from "../lib/public-pages";

type RuntimeEnv = Record<string, unknown>;

const SITEMAP_LASTMOD = "2026-12-09";

const LEGACY_ROUTE_REDIRECTS: Readonly<Record<string, string>> = {
  "/courses": "/classes",
  "/book": "/pricing",
};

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

async function readCloudflareWorkersEnv(): Promise<RuntimeEnv> {
  try {
    const workersModule = await import("cloudflare:workers");
    return isRecord(workersModule.env) ? workersModule.env : {};
  } catch {
    return {};
  }
}

export async function readRuntimeEnv(overrides?: RuntimeEnv): Promise<RuntimeEnv> {
  const nodeEnv = typeof process !== "undefined" ? process.env : undefined;
  const cloudflareEnv = await readCloudflareWorkersEnv();

  return {
    // Finished pages are written while building, before the Worker has its settings.
    STAGE: import.meta.env.VITE_STAGE,
    ...nodeEnv,
    ...cloudflareEnv,
    ...overrides,
  };
}

export function createCspNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCodePoint(byte);
  }
  return btoa(binary);
}

export function isNonProductionRequest(url: URL, env: RuntimeEnv): boolean {
  const stage = readEnvString(env, "STAGE")?.toLowerCase();
  if (stage !== undefined && stage !== "production" && stage !== "prod") {
    return true;
  }
  const hostname = url.hostname.toLowerCase();
  return hostname.startsWith("staging.") || hostname.endsWith(".workers.dev");
}

function resolveConfiguredSiteOrigin(env: RuntimeEnv): string {
  const configured = readEnvString(env, "SITE_URL") ?? readEnvString(env, "VITE_SITE_URL");
  if (configured) {
    return configured.replace(/\/+$/u, "");
  }
  return getSiteOrigin();
}

export function buildLegacyRouteRedirect(url: URL): Response | undefined {
  const normalizedPath = url.pathname.replace(/\/+$/u, "") || "/";
  if (!Object.hasOwn(LEGACY_ROUTE_REDIRECTS, normalizedPath)) {
    return undefined;
  }
  const target = LEGACY_ROUTE_REDIRECTS[normalizedPath];
  if (!target) {
    return undefined;
  }
  return new Response(null, {
    status: 308,
    headers: {
      location: target,
      "cache-control": "public, max-age=3600",
    },
  });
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
    : `User-agent: *\nAllow: /\n\nSitemap: ${siteOrigin}/sitemap.xml\n`;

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

  const entries = PUBLIC_PAGES.filter(({ indexed }) => indexed)
    .map(({ path }) => {
      const loc = `${siteOrigin}${path}`;
      return [
        "  <url>",
        `    <loc>${escapeXml(loc)}</loc>`,
        `    <lastmod>${SITEMAP_LASTMOD}</lastmod>`,
        "  </url>",
      ].join("\n");
    })
    .join("\n");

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
  cspNonce?: string,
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
    const scriptSrc = cspNonce ? `script-src 'self' 'nonce-${cspNonce}'` : "script-src 'self'";
    const cspDirectives = [
      "default-src 'self'",
      scriptSrc,
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: https:",
      "font-src 'self'",
      "connect-src 'self'",
      "frame-src https://www.youtube-nocookie.com https://www.youtube.com",
      "frame-ancestors 'none'",
      "base-uri 'none'",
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
