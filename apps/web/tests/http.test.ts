import { describe, expect, it } from "vitest";
import * as httpModule from "../src/server/http";
import {
  applySecurityAndCacheHeaders,
  buildRobotsTxtResponse,
  buildSitemapXmlResponse,
  buildTrailingSlashRedirect,
  isNonProductionRequest,
  readRuntimeEnv,
} from "../src/server/http";

describe("HTTP middleware helpers", () => {
  it("does not expose pre-launch legacy route redirects", () => {
    expect("buildLegacyRouteRedirect" in httpModule).toBe(false);
  });

  it("redirects non-root trailing-slash paths with 308", () => {
    const redirect = buildTrailingSlashRedirect(
      new URL("https://bubblychinese.academy/courses/?ref=nav"),
    );
    expect(redirect?.status).toBe(308);
    expect(redirect?.headers.get("location")).toBe("/courses?ref=nav");

    expect(buildTrailingSlashRedirect(new URL("https://bubblychinese.academy/"))).toBeUndefined();
    expect(
      buildTrailingSlashRedirect(new URL("https://bubblychinese.academy/imprint")),
    ).toBeUndefined();
  });

  it("reads runtime STAGE and SITE_URL from Cloudflare runtime env", () => {
    const cfEnv: Record<string, unknown> = {
      STAGE: "production",
      SITE_URL: "https://bubblychinese.academy",
    };

    const request = Object.assign(new Request("https://bubblychinese.academy/"), {
      runtime: { cloudflare: { env: cfEnv } },
    });

    const runtimeEnv = readRuntimeEnv(request);
    expect(runtimeEnv.STAGE).toBe("production");
    expect(runtimeEnv.SITE_URL).toBe("https://bubblychinese.academy");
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
    expect(xml).toContain("<loc>https://bubblychinese.academy/courses</loc>");
    expect(xml).toContain("<loc>https://bubblychinese.academy/pricing</loc>");
    expect(xml).toContain("<loc>https://bubblychinese.academy/about</loc>");
    expect(xml).toContain("<lastmod>2026-12-10</lastmod>");
    expect(xml).not.toContain("/classes");
    expect(xml).not.toContain("/book");
    expect(xml).not.toContain("/privacy");
    expect(xml).not.toContain("/imprint");
    expect(xml).not.toContain("<changefreq>");
  });

  it("applies security, HSTS, CSP, noindex, and HTML caching headers appropriately", () => {
    const htmlOk = new Response("<html></html>", {
      status: 200,
      headers: { "content-type": "text/html; charset=utf-8" },
    });
    const prodOk = applySecurityAndCacheHeaders(
      htmlOk,
      "GET",
      new URL("https://bubblychinese.academy/"),
      { STAGE: "production" },
    );

    expect(prodOk.headers.get("x-content-type-options")).toBe("nosniff");
    expect(prodOk.headers.get("x-frame-options")).toBe("DENY");
    expect(prodOk.headers.get("referrer-policy")).toBe("strict-origin-when-cross-origin");
    expect(prodOk.headers.get("strict-transport-security")).toContain("max-age=31536000");
    expect(prodOk.headers.get("content-security-policy")).toContain("youtube-nocookie.com");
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
