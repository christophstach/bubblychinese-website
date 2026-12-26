import { describe, expect, it } from "vitest";
import {
  applySecurityAndCacheHeaders,
  buildLegacyRouteRedirect,
  buildRobotsTxtResponse,
  buildSitemapXmlResponse,
  buildTrailingSlashRedirect,
  createCspNonce,
  isNonProductionRequest,
  readRuntimeEnv,
} from "../src/server/http";

describe("HTTP middleware helpers", () => {
  it("redirects legacy multi-page routes permanently with 308", () => {
    const legacyPaths = [
      ["/courses", "/classes"],
      ["/courses/", "/classes"],
      ["/book", "/pricing"],
      ["/book/", "/pricing"],
    ] as const;

    for (const [pathname, expectedLocation] of legacyPaths) {
      const redirect = buildLegacyRouteRedirect(
        new URL(`https://bubblychinese.academy${pathname}`),
      );
      expect(redirect?.status).toBe(308);
      expect(redirect?.headers.get("location")).toBe(expectedLocation);
    }

    expect(buildLegacyRouteRedirect(new URL("https://bubblychinese.academy/"))).toBeUndefined();
    expect(
      buildLegacyRouteRedirect(new URL("https://bubblychinese.academy/classes")),
    ).toBeUndefined();
    expect(
      buildLegacyRouteRedirect(new URL("https://bubblychinese.academy/pricing")),
    ).toBeUndefined();
    expect(
      buildLegacyRouteRedirect(new URL("https://bubblychinese.academy/about")),
    ).toBeUndefined();
    expect(
      buildLegacyRouteRedirect(new URL("https://bubblychinese.academy/privacy")),
    ).toBeUndefined();
  });

  it("redirects non-root trailing-slash paths with 308", () => {
    const redirect = buildTrailingSlashRedirect(
      new URL("https://bubblychinese.academy/privacy/?ref=nav"),
    );
    expect(redirect?.status).toBe(308);
    expect(redirect?.headers.get("location")).toBe("/privacy?ref=nav");

    expect(buildTrailingSlashRedirect(new URL("https://bubblychinese.academy/"))).toBeUndefined();
    expect(
      buildTrailingSlashRedirect(new URL("https://bubblychinese.academy/imprint")),
    ).toBeUndefined();
  });

  it("reads runtime STAGE and SITE_URL with override support", async () => {
    const runtimeEnv = await readRuntimeEnv({
      STAGE: "production",
      SITE_URL: "https://bubblychinese.academy",
    });
    expect(runtimeEnv.STAGE).toBe("production");
    expect(runtimeEnv.SITE_URL).toBe("https://bubblychinese.academy");
  });

  it("generates unique non-empty base64 CSP nonces", () => {
    const first = createCspNonce();
    const second = createCspNonce();
    expect(first).toMatch(/^[A-Za-z0-9+/]+=*$/u);
    expect(second).toMatch(/^[A-Za-z0-9+/]+=*$/u);
    expect(first).not.toBe(second);
  });

  it("blocks indexing on staging and workers.dev hosts in robots.txt", async () => {
    const stagingUrl = new URL("https://staging.bubblychinese.academy/robots.txt");
    const workersDevUrl = new URL(
      "https://bubblychinese-website.bubblychinese.workers.dev/robots.txt",
    );
    const prodUrl = new URL("https://bubblychinese.academy/robots.txt");

    expect(isNonProductionRequest(stagingUrl, {})).toBe(true);
    expect(isNonProductionRequest(workersDevUrl, {})).toBe(true);
    expect(isNonProductionRequest(prodUrl, { STAGE: "staging" })).toBe(true);
    expect(isNonProductionRequest(prodUrl, { STAGE: "dev_ubuntu" })).toBe(true);
    expect(isNonProductionRequest(prodUrl, { STAGE: "production" })).toBe(false);

    const stagingRobots = buildRobotsTxtResponse(stagingUrl, {
      STAGE: "staging",
      SITE_URL: "https://staging.bubblychinese.academy",
    });
    expect(stagingRobots.headers.get("x-robots-tag")).toBe("noindex, nofollow");
    expect(await stagingRobots.text()).toBe("User-agent: *\nDisallow: /\n");

    const prodRobots = buildRobotsTxtResponse(prodUrl, {
      STAGE: "production",
      SITE_URL: "https://bubblychinese.academy",
    });
    expect(prodRobots.headers.get("x-robots-tag")).toBeNull();
    const prodText = await prodRobots.text();
    expect(prodText).toContain("Allow: /");
    expect(prodText).not.toContain("Disallow: /api/");
    expect(prodText).toContain("Sitemap: https://bubblychinese.academy/sitemap.xml");
  });

  it("generates clean sitemap.xml with primary public pages and lastmod", async () => {
    const response = buildSitemapXmlResponse(new URL("https://bubblychinese.academy/sitemap.xml"), {
      STAGE: "production",
      SITE_URL: "https://bubblychinese.academy",
    });
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("application/xml; charset=utf-8");

    const xml = await response.text();
    expect(xml).toContain("<loc>https://bubblychinese.academy/</loc>");
    expect(xml).toContain("<loc>https://bubblychinese.academy/classes</loc>");
    expect(xml).toContain("<loc>https://bubblychinese.academy/pricing</loc>");
    expect(xml).toContain("<loc>https://bubblychinese.academy/about</loc>");
    expect(xml).toContain("<lastmod>2026-12-09</lastmod>");
    expect(xml).not.toContain("/courses");
    expect(xml).not.toContain("/book");
    expect(xml).not.toContain("/privacy");
    expect(xml).not.toContain("/imprint");
    expect(xml).not.toContain("<changefreq>");
  });

  it("applies security, HSTS, strict nonce CSP, noindex, and HTML caching headers appropriately", () => {
    const nonce = createCspNonce();
    const htmlOk = new Response("<html></html>", {
      status: 200,
      headers: { "content-type": "text/html; charset=utf-8" },
    });
    const prodOk = applySecurityAndCacheHeaders(
      htmlOk,
      "GET",
      new URL("https://bubblychinese.academy/"),
      { STAGE: "production" },
      nonce,
    );

    const csp = prodOk.headers.get("content-security-policy") ?? "";
    expect(prodOk.headers.get("x-content-type-options")).toBe("nosniff");
    expect(prodOk.headers.get("x-frame-options")).toBe("DENY");
    expect(prodOk.headers.get("referrer-policy")).toBe("strict-origin-when-cross-origin");
    expect(prodOk.headers.get("strict-transport-security")).toContain("max-age=31536000");
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain(`script-src 'self' 'nonce-${nonce}'`);
    expect(csp).not.toContain("script-src 'self' 'unsafe-inline'");
    expect(csp).toContain("base-uri 'none'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("youtube-nocookie.com");
    expect(prodOk.headers.get("cache-control")).toBe(
      "public, max-age=0, s-maxage=3600, stale-while-revalidate=86400",
    );
    expect(prodOk.headers.get("x-robots-tag")).toBeNull();

    const htmlNotFound = new Response("<html>not found</html>", {
      status: 404,
      headers: { "content-type": "text/html; charset=utf-8" },
    });
    const prod404 = applySecurityAndCacheHeaders(
      htmlNotFound,
      "GET",
      new URL("https://bubblychinese.academy/missing"),
      { STAGE: "production" },
    );
    expect(prod404.headers.get("cache-control")).toBe("no-store");
    expect(prod404.headers.get("x-robots-tag")).toBe("noindex, nofollow");

    const stagingOk = applySecurityAndCacheHeaders(
      htmlOk,
      "GET",
      new URL("https://bubblychinese-website-staging.bubblychinese.workers.dev/"),
      { STAGE: "staging" },
    );
    expect(stagingOk.headers.get("x-robots-tag")).toBe("noindex, nofollow");
  });
});

it("fails closed before SSR or slash redirects without a binding", async () => {
  const { default: middleware } = await import("../src/server/middleware");
  const response = await middleware(
    {
      request: new Request("https://public.invalid/api/v1/me/"),
      locals: {},
      response: { headers: new Headers() },
    },
    () => Promise.reject(new Error("unexpected SSR")),
  );
  expect(response.status).toBe(503);
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  expect(response.headers.get("x-frame-options")).toBe("DENY");
});
