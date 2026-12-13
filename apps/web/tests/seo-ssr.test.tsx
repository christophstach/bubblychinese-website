import { JSDOM } from "jsdom";
import { describe, expect, it } from "vitest";
import { ogAboutUrl, ogClassesUrl, ogCoverUrl, ogPricingUrl } from "../src/lib/assets";
import { renderSsrDocument } from "./renderSsrDocument";
function readHeadAttributes(html: string) {
  const dom = new JSDOM(html);
  try {
    const doc = dom.window.document;
    const getMeta = (selector: string) =>
      doc.querySelector(selector)?.getAttribute("content") ?? null;

    return {
      ogImage: getMeta('meta[property="og:image"]'),
      ogImageSecureUrl: getMeta('meta[property="og:image:secure_url"]'),
      twitterImage: getMeta('meta[name="twitter:image"]'),
      ogUrl: getMeta('meta[property="og:url"]'),
      canonical: doc.querySelector('link[rel="canonical"]')?.getAttribute("href") ?? null,
    };
  } finally {
    dom.window.close();
  }
}

describe("SSR dynamic origin SEO tags", () => {
  const workers = "https://bubblychinese-website.bubblychinese.workers.dev";
  const production = "https://bubblychinese.academy";
  it.each([
    [workers, "/", ogCoverUrl],
    [workers, "/imprint", ogCoverUrl],
    [production, "/", ogCoverUrl],
    [production, "/classes", ogClassesUrl],
    [production, "/pricing", ogPricingUrl],
    [production, "/about", ogAboutUrl],
  ] as const)("resolves social images and canonical URL for %s%s", async (origin, route, image) => {
    const meta = readHeadAttributes(await renderSsrDocument(route, origin));
    expect(image.startsWith("/")).toBe(true);
    expect(meta.ogImage).toBe(origin + image);
    expect(meta.ogImageSecureUrl).toBe(origin + image);
    expect(meta.twitterImage).toBe(origin + image);
    expect(meta.ogUrl).toBe(origin + route);
    expect(meta.canonical).toBe(origin + route);
  });
});
