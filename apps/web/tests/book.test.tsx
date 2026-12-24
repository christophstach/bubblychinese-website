import { TRIAL_CENTS } from "@bubblychinese/contracts/offers";
import { JSDOM } from "jsdom";
import { expect, test } from "vitest";
import { buildLegacyRouteRedirect, buildSitemapXmlResponse } from "../src/server/http";
import serverRenderSetup from "../src/server/render-setup";
import { createAppRouter } from "../src/router";
import { renderSsrDocument } from "./renderSsrDocument";

const ORIGIN = "https://bubblychinese.academy";
const read = async (path: string) =>
  new JSDOM(await renderSsrDocument(path, ORIGIN)).window.document;
const robots = (page: Document) =>
  page.querySelector('meta[name="robots"]')?.getAttribute("content");
const statusOf = async (path: string) => {
  const response = { status: 200, headers: new Headers() };
  const request = new Request(ORIGIN + path);
  await serverRenderSetup({ request, response, locals: {} }, () => null);
  return response.status;
};

test.each([
  ["/book/call", "Book a free call", "30 minutes", "Free"],
  ["/book/trial", "Book a trial lesson", "50 minutes", "$" + TRIAL_CENTS / 100 + " USD"],
])("%s says what it is before anything loads", async (path, title, length, price) => {
  const page = await read(path);
  expect(page.querySelector("h1")?.textContent).toBe(title);
  const main = page.querySelector("main");
  expect(main?.textContent).toContain(length);
  expect(main?.textContent).toContain(price);
  expect(robots(page)).toContain("noindex");
  expect(await statusOf(path)).toBe(200);
  // Students would book outside their account here.
  expect(main?.querySelector("#visit-members")?.getAttribute("href")).toBe(
    "https://members.bubblychinese.academy",
  );
  // The times depend on the visitor's device. Until they load, there is another way to Ines.
  expect(main?.querySelector("form,input,select")).toBeNull();
  expect(main?.querySelector('a[href="https://instagram.com/bubbly.chinese"]')).not.toBeNull();
});

test.each(["other", "lesson", "constructor", "CALL"])("/book/%s is not found", async (kind) => {
  const page = await read("/book/" + kind);
  expect(page.querySelector("h1")?.textContent).toContain("couldn’t find");
  expect(await statusOf("/book/" + kind)).toBe(404);
});

test("the page behind the private link holds nothing about a booking", async () => {
  const page = await read("/booking");
  expect(page.querySelector("h1")?.textContent).toBe("Your booking");
  expect(robots(page)).toContain("noindex");
  expect(page.querySelector("main button")).toBeNull();
  expect(page.querySelector('main a[href*="instagram.com"]')).not.toBeNull();
  expect(await statusOf("/booking")).toBe(200);
});

test("pages lead to the booking pages in the same tab, and search engines don't", async () => {
  const sitemap = await buildSitemapXmlResponse(new URL(ORIGIN), {}).text();
  expect(sitemap).not.toContain("/book");
  const pages = await Promise.all(
    ["/", "/classes", "/pricing", "/about"].map((path) => read(path)),
  );
  for (const page of pages) {
    const links = [...page.querySelectorAll('a[href^="/book"]')];
    expect(links.length).toBeGreaterThan(0);
    for (const link of links) {
      expect(["/book/call", "/book/trial"]).toContain(link.getAttribute("href"));
      expect(link.getAttribute("target")).toBeNull();
      expect(link.textContent).not.toContain("↗");
    }
    expect(page.documentElement.outerHTML).not.toContain("calendly.com");
  }
});

const redirect = (path: string) => buildLegacyRouteRedirect(new URL(ORIGIN + path));
test("/book still leads to the prices, and the new pages don't", () => {
  expect(redirect("/book")?.status).toBe(308);
  expect(redirect("/book/call")).toBeUndefined();
  expect(redirect("/booking")).toBeUndefined();
});

test("scroll positions are kept without the private link, also if it was pasted", async () => {
  const router = createAppRouter({ url: "/booking#private.code" });
  await router.load();
  const { location } = router.state;
  expect(location.href).toContain("private.code");
  const key = router.options.getScrollRestorationKey?.({ ...location, state: { __TSR_index: 0 } });
  expect(key).toBe("/booking");
});
