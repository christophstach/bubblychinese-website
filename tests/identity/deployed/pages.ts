import { expect, test, type ConsoleMessage } from "@playwright/test";
import { PUBLIC_PAGES } from "../../../apps/web/src/lib/public-pages";
import { ORIGINS, STAGE } from "./stage";

// Only reads. It books nothing and signs nobody in.

// The one thing that differs: only production may be listed by search engines.
const PRODUCTION = STAGE === "production";
const SITE = ORIGINS.public;
const PORTALS = ["members", "admin"] as const;
const ROBOTS = PRODUCTION
  ? `User-agent: *\nAllow: /\n\nSitemap: ${SITE}/sitemap.xml\n`
  : "User-agent: *\nDisallow: /\n";

for (const { path, indexed } of PUBLIC_PAGES)
  test(`${path} is a finished page`, async ({ request }) => {
    const answer = await request.get(SITE + path, { maxRedirects: 0 });
    expect(answer.status()).toBe(200);
    const headers = answer.headers();
    // A finished file names its scripts by hash, because it can't have a new nonce every time.
    expect(headers["content-security-policy"]).toContain("'sha256-");
    expect(headers["content-security-policy"]).not.toContain("nonce");
    expect(headers["strict-transport-security"]).toContain("max-age=");
    expect(headers["x-frame-options"]).toBe("DENY");
    expect(headers["x-content-type-options"]).toBe("nosniff");
    const html = await answer.text();
    expect(html).toContain(`<link rel="canonical" href="${SITE + path}"`);
    // Search engines are asked to stay away by a header or by the page.
    const keptOut =
      (headers["x-robots-tag"]?.includes("noindex") ?? false) ||
      /<meta name="robots" content="noindex/u.test(html);
    if (!PRODUCTION) expect(keptOut).toBe(true);
    else if (indexed) expect(keptOut).toBe(false);
  });

test("the order and booking pages get a nonce, and unknown addresses are not found", async ({
  request,
}) => {
  for (const path of ["/buy/pack-10", "/book/call"]) {
    // oxlint-disable-next-line no-await-in-loop -- one request after the other
    const answer = await request.get(SITE + path, { maxRedirects: 0 });
    expect(answer.status(), path).toBe(200);
    expect(answer.headers()["content-security-policy"], path).toContain("'nonce-");
  }
  const missing = await request.get(SITE + "/nothing-here", { maxRedirects: 0 });
  expect(missing.status()).toBe(404);
});

test("old and unusual addresses redirect", async ({ request }) => {
  for (const [from, to] of [
    ["/courses", "/classes"],
    ["/book", "/pricing"],
    ["/classes/?a=1", "/classes?a=1"],
  ] as const) {
    // oxlint-disable-next-line no-await-in-loop -- one request after the other
    const answer = await request.get(SITE + from, { maxRedirects: 0 });
    expect([answer.status(), answer.headers().location], from).toEqual([308, to]);
  }
});

test("robots.txt and the sitemap belong to the stage and name the website", async ({ request }) => {
  const robots = await request.get(SITE + "/robots.txt");
  expect(await robots.text()).toBe(ROBOTS);
  const sitemap = await request.get(SITE + "/sitemap.xml");
  const listed = Array.from(
    (await sitemap.text()).matchAll(/<loc>(?<address>[^<]*)<\/loc>/gu),
    (match) => match.groups?.address,
  );
  expect(listed).toEqual(
    PUBLIC_PAGES.filter((page) => page.indexed).map(({ path }) => SITE + path),
  );
});

test("only the admin portal serves the list of students", async ({ request }) => {
  for (const [site, status] of [
    ["public", 403],
    ["members", 403],
    // It asks to sign in.
    ["admin", 401],
  ] as const) {
    // oxlint-disable-next-line no-await-in-loop -- one request after the other
    const answer = await request.get(ORIGINS[site] + "/api/v1/admin/students");
    expect(answer.status(), site).toBe(status);
  }
});

const hasAddress = (value: unknown): value is { url: string } =>
  typeof value === "object" && value !== null && "url" in value && typeof value.url === "string";

for (const portal of PORTALS) {
  const origin = ORIGINS[portal];

  test(`the ${portal} portal keeps its sign-in page and data private`, async ({ request }) => {
    const login = await request.get(origin + "/login", { maxRedirects: 0 });
    expect(login.status()).toBe(200);
    expect(login.headers()["cache-control"]).toBe("private, no-store");
    expect(login.headers()["x-robots-tag"]).toContain("noindex");
    const me = await request.get(origin + "/api/v1/me");
    expect(me.status()).toBe(401);
  });

  // The messages name only parts of Google's address, which carries a one-time value.
  test(`Google knows the return address of the ${portal} portal`, async ({ request }) => {
    const started = await request.post(origin + "/api/auth/sign-in/google", {
      data: {},
      headers: { origin },
    });
    expect(started.status()).toBe(200);
    const body: unknown = await started.json();
    const google = hasAddress(body) ? URL.parse(body.url) : null;
    if (google?.hostname !== "accounts.google.com")
      throw new Error("Signing in doesn't lead to Google");
    expect(google.searchParams.get("redirect_uri")).toBe(origin + "/api/auth/callback/google");
    const answer = await request.get(google.href);
    const end = new URL(answer.url());
    // For an unknown return address, Google shows its error page instead of the sign-in page.
    expect([answer.status(), end.hostname]).toEqual([200, "accounts.google.com"]);
    expect(end.pathname).not.toContain("/oauth/error");
  });
}

// Nobody is signed in, so the portals' question who is there is refused.
const isExpected = (message: ConsoleMessage) =>
  message.text().includes("status of 401") && message.location().url.endsWith("/api/v1/me");

test("the start page and both sign-in pages work in the browser", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error" && !isExpected(message)) errors.push(message.text());
  });

  await page.goto(SITE + "/");
  await expect(page.locator("#footer-link-signin")).toHaveAttribute("href", ORIGINS.members);
  await page.waitForLoadState("networkidle");
  expect(errors, "start page").toEqual([]);

  for (const portal of PORTALS) {
    /* oxlint-disable no-await-in-loop -- one browser opens one page after the other */
    await page.goto(ORIGINS[portal] + "/login");
    await expect(page.getByRole("button", { name: "Continue with Google" })).toBeVisible();
    await page.waitForLoadState("networkidle");
    /* oxlint-enable no-await-in-loop */
    expect(errors, `${portal} sign-in page`).toEqual([]);
  }
});
