import { renderToString } from "@solidjs/web";
import { JSDOM } from "jsdom";
import { describe, expect, it } from "vitest";
import App from "../src/app";
import Document from "../src/document";
import { ogAboutUrl, ogClassesUrl, ogCoverUrl, ogPricingUrl } from "../src/lib/assets";
import { createAppRouter } from "../src/router";

async function renderSsrDocument(routePath: string, origin: string): Promise<string> {
  const router = createAppRouter({ url: routePath });
  await router.load();
  const markup = renderToString(
    () => (
      <Document>
        <App router={router} origin={origin} />
      </Document>
    ),
    { noScripts: true },
  );
  return markup.startsWith("<!doctype") ? markup : `<!doctype html>${markup}`;
}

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
  it("resolves OG and Twitter image URLs to the workers.dev request origin on /", async () => {
    const workersOrigin = "https://bubblychinese-website.bubblychinese.workers.dev";
    const html = await renderSsrDocument("/", workersOrigin);
    const meta = readHeadAttributes(html);

    expect(ogCoverUrl.startsWith("data:")).toBe(false);
    expect(meta.ogImage).toBe(`${workersOrigin}${ogCoverUrl}`);
    expect(meta.ogImageSecureUrl).toBe(`${workersOrigin}${ogCoverUrl}`);
    expect(meta.twitterImage).toBe(`${workersOrigin}${ogCoverUrl}`);
    expect(meta.ogUrl).toBe(`${workersOrigin}/`);
    expect(meta.canonical).toBe(`${workersOrigin}/`);
    expect(meta.ogImage).not.toContain(`https://bubblychinese.academy${ogCoverUrl}`);
  });

  it("resolves OG and canonical URLs to the workers.dev request origin on /imprint", async () => {
    const workersOrigin = "https://bubblychinese-website.bubblychinese.workers.dev";
    const html = await renderSsrDocument("/imprint", workersOrigin);
    const meta = readHeadAttributes(html);

    expect(meta.ogImage).toBe(`${workersOrigin}${ogCoverUrl}`);
    expect(meta.ogImageSecureUrl).toBe(`${workersOrigin}${ogCoverUrl}`);
    expect(meta.twitterImage).toBe(`${workersOrigin}${ogCoverUrl}`);
    expect(meta.ogUrl).toBe(`${workersOrigin}/imprint`);
    expect(meta.canonical).toBe(`${workersOrigin}/imprint`);
  });

  it("resolves OG and canonical URLs to bubblychinese.academy when served on the custom domain", async () => {
    const prodOrigin = "https://bubblychinese.academy";
    const html = await renderSsrDocument("/", prodOrigin);
    const meta = readHeadAttributes(html);

    expect(meta.ogImage).toBe(`${prodOrigin}${ogCoverUrl}`);
    expect(meta.ogImageSecureUrl).toBe(`${prodOrigin}${ogCoverUrl}`);
    expect(meta.twitterImage).toBe(`${prodOrigin}${ogCoverUrl}`);
    expect(meta.ogUrl).toBe(`${prodOrigin}/`);
    expect(meta.canonical).toBe(`${prodOrigin}/`);
  });

  it("resolves route-specific OG images and canonical URLs for /classes, /pricing, and /about", async () => {
    const prodOrigin = "https://bubblychinese.academy";
    const routes = [
      ["/classes", ogClassesUrl],
      ["/pricing", ogPricingUrl],
      ["/about", ogAboutUrl],
    ] as const;

    const rendered = await Promise.all(
      routes.map(async ([routePath, expectedOgImage]) => ({
        routePath,
        expectedOgImage,
        html: await renderSsrDocument(routePath, prodOrigin),
      })),
    );

    for (const { routePath, expectedOgImage, html } of rendered) {
      const meta = readHeadAttributes(html);

      expect(expectedOgImage.startsWith("data:")).toBe(false);
      expect(meta.ogImage).toBe(`${prodOrigin}${expectedOgImage}`);
      expect(meta.ogImageSecureUrl).toBe(`${prodOrigin}${expectedOgImage}`);
      expect(meta.twitterImage).toBe(`${prodOrigin}${expectedOgImage}`);
      expect(meta.ogUrl).toBe(`${prodOrigin}${routePath}`);
      expect(meta.canonical).toBe(`${prodOrigin}${routePath}`);
    }
  });
});
