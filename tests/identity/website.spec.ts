import { ORIGINS } from "./academy";
import { expect, PHONE, test } from "./fixtures";

const FINISHED = ["/", "/classes", "/pricing", "/about", "/imprint", "/privacy"];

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
    // The menu only opens once the page's scripts run.
    // oxlint-disable-next-line no-await-in-loop
    await expect(async () => {
      await visitor.locator("#mobile-menu-toggle").click();
      await expect(visitor.locator("#mobile-nav-drawer")).toBeVisible({ timeout: 500 });
    }).toPass();
  }
  await visitor.locator("#mobile-nav-link-pricing").click();
  await visitor.locator('a[href="/buy/pack-10"]').click();
  await expect(visitor.getByLabel("Your name")).toBeVisible();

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
