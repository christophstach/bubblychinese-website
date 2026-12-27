import type { Page } from "@playwright/test";
import { ORIGINS } from "./academy";
import {
  activateWithPassword,
  button,
  copyLink,
  expect,
  PHONE,
  signInAsInes,
  test,
} from "./fixtures";

const EMAIL = "lena@example.test";
const PAY = "Wise tag: @ines-test";

async function expectFits(page: Page) {
  const overflows = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  expect(overflows).toBe(false);
}

test("a visitor orders on a phone, pays and finds the lessons in the portal", async ({
  academy,
  open,
}) => {
  const phone = await open({ id: "lena" }, PHONE);
  await phone.goto(ORIGINS.public + "/pricing");
  await phone.locator('a[href="/buy/pack-10"]').click();
  await phone.getByLabel("Your name").fill("Lena Vogt");
  await phone.getByLabel("Email").fill(EMAIL);
  await expectFits(phone);
  await button(phone, "Order 10 classes").click();
  const thanks = phone.getByRole("status");
  await expect(thanks).toContainText(EMAIL);
  // The page gets shorter now, and the header stays at the top of the screen.
  const top = (selector: string, edge: "top" | "bottom") =>
    phone
      .locator(selector)
      .evaluate((element, side) => element.getBoundingClientRect()[side], edge);
  expect(await top("#buy-done", "top")).toBeGreaterThanOrEqual(await top(".bc-header", "bottom"));
  const reference = /BCA-\w+/u.exec(await thanks.innerText())?.[0] ?? "missing";

  const ines = await open({ id: "ines" }, PHONE);
  await signInAsInes(ines);
  await ines.getByRole("link", { name: "1 order is waiting for payment" }).click();
  await ines.getByRole("link", { name: /Lena Vogt/u }).click();
  await expectFits(ines);
  await ines.getByRole("link", { name: "Enter your payment details" }).click();
  // The order stays until the next page is ready, and it has a field of this name too.
  await ines.getByRole("textbox", { name: "Wise" }).fill(PAY);
  await expectFits(ines);
  await button(ines, "Save").click();
  await ines.getByText("Saved.").waitFor();
  await ines.getByRole("link", { name: "Orders", exact: true }).click();
  await ines.getByRole("link", { name: /Lena Vogt/u }).click();
  await button(ines, "Copy payment message").click();
  await ines.getByText("Copied.").waitFor();
  const message = await ines.evaluate(() => navigator.clipboard.readText());
  for (const part of [reference, PAY, "US$400"]) expect(message).toContain(part);

  await button(ines, "Confirm payment and add 10 lessons").dblclick();
  await expect(ines.getByText("10 lessons left")).toBeVisible();
  await expectFits(ines);
  await activateWithPassword(phone, await copyLink(ines, "Send invitation"));
  await expect(phone.locator("#nav-link-home")).toHaveAttribute("aria-current", "page");
  await expect(phone.getByRole("heading", { level: 1, name: "Home" })).toBeVisible();
  await expect(phone.getByText("No upcoming lesson booked.")).toBeVisible();
  await expect(phone.locator("#home-next-book")).toBeVisible();
  await expect(phone.getByText("10 lessons left")).toBeVisible();
  await expect(phone.getByText(/Valid from /u)).toBeVisible();
  await expect(phone.getByText("order " + reference)).toBeVisible();
  await expect(phone.locator("#profile-book-link")).toHaveAttribute("href", "/book");
  await expect(phone.locator("#profile-packages-link")).toHaveAttribute("href", "/packages");
  await expectFits(phone);

  // The next package is bought in the portal, without typing any details again.
  await phone.getByRole("link", { name: "Buy a package" }).click();
  await phone.getByRole("radio", { name: /^6 classes/u }).check();
  await expect(phone.getByText("$270 USD", { exact: true })).toBeVisible();
  await expectFits(phone);
  await button(phone, "Order this package").dblclick();
  await expect(phone.getByRole("status")).toContainText("Your order has arrived");
  await expect(phone.getByText(PAY)).toBeVisible();
  await expectFits(phone);
  await phone.getByRole("link", { name: "Back to home" }).click();
  await expect(phone.locator("#nav-link-home")).toHaveAttribute("aria-current", "page");
  await expect(phone.getByRole("heading", { level: 1, name: "Home" })).toBeVisible();
  await expect(phone.getByRole("heading", { name: "Waiting for your payment" })).toBeVisible();
  await expect(phone.getByText("$270 USD", { exact: true })).toBeVisible();
  await expect(phone.getByText(PAY)).toBeVisible();
  await expectFits(phone);
  await ines.goto(ORIGINS.admin + "/orders");
  await ines.getByRole("link", { name: /Lena Vogt 6 classes/u }).click();
  await expect(ines.getByText("who ordered in the student portal")).toBeVisible();
  await button(ines, "Confirm payment and add 6 lessons").click();
  await expect(ines.getByText("6 lessons left", { exact: true })).toBeVisible();
  await phone.reload();
  await expect(phone.getByText("6 lessons left", { exact: true })).toBeVisible();
  await expect(phone.getByRole("heading", { name: "Waiting for your payment" })).toBeHidden();

  await ines.goto(ORIGINS.admin + "/orders");
  await expect(ines.getByText("Paid", { exact: true })).toHaveCount(2);
  const credits = await academy.db.prepare("SELECT kind,lessons FROM credit_entries").all();
  expect(credits.results).toEqual([
    { kind: "grant", lessons: 10 },
    { kind: "grant", lessons: 6 },
  ]);
});
