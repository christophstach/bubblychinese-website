import { OFFERS, totalCents } from "@bubblychinese/contracts/offers";
import { JSDOM } from "jsdom";
import { expect, test } from "vitest";
import { buildSitemapXmlResponse } from "../src/server/http";
import serverRenderSetup from "../src/server/render-setup";
import { renderSsrDocument } from "./renderSsrDocument";

const ORIGIN = "https://bubblychinese.academy";
const STUDENTS = "https://members.bubblychinese.academy/packages";
const read = async (path: string) =>
  new JSDOM(await renderSsrDocument(path, ORIGIN)).window.document;

test.each(OFFERS)("$id shows its own terms and stays out of search engines", async (offer) => {
  const page = await read("/buy/" + offer.id);
  expect(page.querySelector("h1")?.textContent).toBe(offer.lessons + " Classes");
  const terms = page.querySelector(".bc-summary")?.textContent;
  expect(terms).toContain("$" + totalCents(offer) / 100 + " USD");
  expect(terms).toContain(offer.weeks + " weeks");
  expect(page.querySelector("#buy-members")?.getAttribute("href")).toBe(STUDENTS);
  expect(page.querySelector('meta[name="robots"]')?.getAttribute("content")).toContain("noindex");
});

test.each(["pack-1", "trial", "constructor", "PACK-6"])("/buy/%s is not found", async (id) => {
  const page = await read("/buy/" + id);
  expect(page.querySelector("h1")?.textContent).toContain("couldn’t find");
  expect(page.querySelector("form")).toBeNull();
  const response = { status: 200, headers: new Headers() };
  const request = new Request(ORIGIN + "/buy/" + id);
  await serverRenderSetup({ request, response, locals: {} }, () => null);
  expect(response.status).toBe(404);
});

test("the price list leads to each package, call and trial", async () => {
  const page = await read("/pricing");
  const links = [...page.querySelectorAll(".bc-pricing__cta a")].map((link) =>
    link.getAttribute("href"),
  );
  expect(links.slice(2)).toEqual(OFFERS.map((offer) => "/buy/" + offer.id));
  expect(links.slice(0, 2)).toEqual(["/book/call", "/book/trial"]);
  expect(page.querySelector("#pricing-page-members")?.getAttribute("href")).toBe(STUDENTS);
  const sitemap = await buildSitemapXmlResponse(new URL(ORIGIN), {}).text();
  expect(sitemap).not.toContain("/buy");
});
