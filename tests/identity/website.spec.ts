import type { Page } from "@playwright/test";
import { ORIGINS } from "./academy";
import { DESKTOP, expect, PHONE, test } from "./fixtures";

const FINISHED = ["/", "/classes", "/pricing", "/about", "/imprint", "/privacy"];
const configuredMembersUrl = process.env.VITE_MEMBERS_URL?.trim();
const MEMBERS_URL =
  configuredMembersUrl && configuredMembersUrl.length > 0
    ? configuredMembersUrl
    : "https://members.bubblychinese.academy";

async function expectFits(page: Page, context: string) {
  const overflows = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  expect(overflows, `Horizontal overflow on ${context}`).toBe(false);
}

test("the public pages are files and work in the browser", async ({ open, request }) => {
  const visitor = await open({ id: "visitor" }, PHONE);
  for (const path of FINISHED) {
    // The Worker would send a nonce instead of the hashes.
    // oxlint-disable-next-line no-await-in-loop -- one browser opens one page after the other
    const answer = await visitor.goto(`${ORIGINS.public + path}?utm_source=test`);
    const headers = answer?.headers() ?? {};
    expect(answer?.status()).toBe(200);
    expect(headers["content-security-policy"]).toContain("'sha256-");
    expect(headers["content-security-policy"]).not.toContain("nonce");
    expect(headers["x-frame-options"]).toBe("DENY");
    /* oxlint-disable no-await-in-loop -- one visitor checks each prerendered page in sequence */
    await expectFits(visitor, `public ${path} (phone)`);
    await expect(visitor.locator("#header-link-signin")).toBeHidden();
    const footerSignIn = visitor.locator("#footer-link-signin");
    await expect(footerSignIn).toBeVisible();
    await expect(footerSignIn).toHaveText("Sign in");
    await expect(footerSignIn).toHaveAttribute("href", MEMBERS_URL);
    await expect(async () => {
      await visitor.locator("#mobile-menu-toggle").click();
      await expect(visitor.locator("#mobile-nav-drawer")).toBeVisible({ timeout: 500 });
    }).toPass();
    const drawerSignIn = visitor.locator("#mobile-nav-link-signin");
    await expect(drawerSignIn).toBeVisible();
    await expect(drawerSignIn).toHaveText("Sign in");
    await expect(drawerSignIn).toHaveAttribute("href", MEMBERS_URL);
    /* oxlint-enable no-await-in-loop */
  }
  await visitor.locator("#mobile-nav-link-pricing").click();
  await visitor.locator('a[href="/buy/pack-10"]').click();
  await expect(visitor.getByLabel("Your name")).toBeVisible();

  const desktop = await open({ id: "desktop-visitor" }, DESKTOP);
  for (const path of FINISHED) {
    /* oxlint-disable no-await-in-loop -- one visitor checks each prerendered page in sequence */
    const answer = await desktop.goto(`${ORIGINS.public + path}?utm_source=test`);
    expect(answer?.status()).toBe(200);
    await expectFits(desktop, `public ${path} (desktop)`);
    const headerSignIn = desktop.locator("#header-link-signin");
    await expect(headerSignIn).toBeVisible();
    await expect(headerSignIn).toHaveText("Sign in");
    await expect(headerSignIn).toHaveAttribute("href", MEMBERS_URL);
    const footerSignIn = desktop.locator("#footer-link-signin");
    await expect(footerSignIn).toBeVisible();
    await expect(footerSignIn).toHaveText("Sign in");
    await expect(footerSignIn).toHaveAttribute("href", MEMBERS_URL);
    /* oxlint-enable no-await-in-loop */
  }

  const plain = async (path: string) => {
    const answer = await request.get(ORIGINS.public + path, { maxRedirects: 0 });
    return [answer.status(), answer.headers().location];
  };
  expect(await plain("/classes/?a=1")).toEqual([308, "/classes?a=1"]);
  expect(await plain("/courses")).toEqual([308, "/classes"]);
  expect(await plain("/nothing-here")).toEqual([404, undefined]);
  const order = await request.get(ORIGINS.public + "/buy/pack-10");
  expect(order.headers()["content-security-policy"]).toContain("nonce-");
});
