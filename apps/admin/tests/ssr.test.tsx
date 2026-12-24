import axe from "axe-core";
import { JSDOM } from "jsdom";
import { runInContext } from "node:vm";
import { describe, expect, it, vi } from "vitest";
import { portalMiddleware } from "@bubblychinese/portal-ui/server";
import { renderPage } from "./render";

const PAGES = [
  "/",
  "/students",
  "/students/new",
  "/students/some-id",
  "/lessons",
  "/lessons/new?student=s-lena",
  "/lessons/some-id",
  "/login",
  "/activate",
  "/recover",
  "/reset",
  "/hours",
  "/settings",
  "/missing",
];
const ORIGIN = "https://admin.example.test";

describe("server-rendered pages", () => {
  it.each(PAGES)("%s is accessible, unindexed and holds nothing private", async (path) => {
    const fetch = vi.spyOn(globalThis, "fetch");
    const html = await renderPage(path);
    expect(fetch).not.toHaveBeenCalled();
    expect(html).toContain('content="noindex, nofollow"');
    expect(html).not.toContain("s-lena");
    const dom = new JSDOM(html, { url: ORIGIN + path, runScripts: "outside-only" });
    runInContext(axe.source, dom.getInternalVMContext());
    const report: unknown = await runInContext(
      `axe.run(document, { rules: { "color-contrast": { enabled: false } } })
        .then((result) => result.violations.map((violation) => violation.id))`,
      dom.getInternalVMContext(),
    );
    expect(report).toEqual([]);
    const { document } = dom.window;
    expect(document.querySelectorAll("h1")).toHaveLength(1);
    expect(document.title).toMatch(/ \| Bubbly Chinese Academy$/u);
    expect(document.querySelector('a[href="#main-content"]')).not.toBeNull();
    // The router's own inline scripts carry no nonce, so the browser would block them.
    expect(html).not.toContain("sessionStorage");
    // Before scripts load, a submitted form must not put a password into the address.
    for (const form of document.querySelectorAll("form"))
      expect(form.getAttribute("method")).toBe("post");
  });
});

const page = () =>
  Promise.resolve(new Response("<html></html>", { headers: { "content-type": "text/html" } }));

const run = (path: string, init?: RequestInit, env: Record<string, unknown> = {}) => {
  const event: { request: Request; nonce?: string } = {
    request: new Request(ORIGIN + path, init),
  };
  const respond = portalMiddleware("admin", () => Promise.resolve({ SITE_URL: ORIGIN, ...env }));
  return respond(event, page);
};

describe("portal middleware", () => {
  it("keeps pages private and allows only its own scripts", async () => {
    const response = await run("/");
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(response.headers.get("x-robots-tag")).toBe("noindex, nofollow");
    const policy = response.headers.get("content-security-policy") ?? "";
    expect(policy).toMatch(/script-src 'self' 'nonce-[^']+'/u);
    expect(policy).toContain("frame-ancestors 'none'");
    expect(policy).toContain("connect-src 'self'");
    const again = await run("/");
    expect(again.headers.get("content-security-policy")).not.toBe(policy);
  });

  it("answers robots, trailing slashes and early form posts", async () => {
    expect(await (await run("/robots.txt")).text()).toBe("User-agent: *\nDisallow: /\n");
    expect((await run("/login/")).headers.get("location")).toBe("/login");
    const posted = await run("/login", { method: "POST", body: "password=secret" });
    expect([posted.status, posted.headers.get("location")]).toEqual([303, "/login"]);
  });

  it("forwards API requests as the admin portal and fails closed", async () => {
    const seen: (string | null)[] = [];
    const API = {
      fetch: (request: Request) => {
        seen.push(request.headers.get("x-academy-site"));
        return Promise.resolve(Response.json({}));
      },
    };
    expect((await run("/api/v1/me", {}, { API })).status).toBe(200);
    expect(seen).toEqual(["admin"]);
    expect((await run("/api/v1/me")).status).toBe(503);
    expect((await run("/api/v1/member/profile", {}, { API })).status).toBe(403);
  });
});
