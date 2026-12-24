import { test as base, expect, type Browser, type Page } from "@playwright/test";
import { CALENDAR_CLIENT } from "../../apps/api/tests/calendarGoogle";
import { callbackPath, type GooglePerson } from "../../apps/api/tests/googleAnswers";
import { ORIGINS, startAcademy, type Portal } from "./academy";

export const PHONE = { width: 390, height: 844 };
export const DESKTOP = { width: 1280, height: 860 };
export const PASSWORD = "correct horse battery";

const problems = new WeakMap<Page, string[]>();

// Opens a new browser for one person. Google always "chooses" that person.
async function openAs(
  browser: Browser,
  academy: Awaited<ReturnType<typeof startAcademy>>,
  person: GooglePerson,
  viewport: typeof PHONE,
) {
  const context = await browser.newContext({ viewport });
  await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: ORIGINS.admin });
  const page = await context.newPage();
  page.setDefaultTimeout(10_000);
  const found: string[] = [];
  problems.set(page, found);
  page.on("pageerror", (error) => found.push(String(error)));
  page.on("console", (message) => {
    // A refused request is part of several journeys. Anything else is a fault.
    if (
      ["error", "warning"].includes(message.type()) &&
      !/status of 40[1349]/u.test(message.text())
    )
      found.push(message.text());
  });
  await page.route("https://accounts.google.com/**", (route) => {
    const url = route.request().url();
    const parsed = new URL(url);
    if (parsed.searchParams.get("client_id") === CALENDAR_CLIENT.id) {
      return route.fulfill({ status: 302, headers: { location: academy.calendar.consent(url) } });
    }
    const back = new URL(parsed.searchParams.get("redirect_uri") ?? "").origin;
    return route.fulfill({ status: 302, headers: { location: back + callbackPath(url, person) } });
  });
  return page;
}

interface Fixtures {
  academy: Awaited<ReturnType<typeof startAcademy>>;
  open: (person: GooglePerson, viewport?: typeof PHONE) => Promise<Page>;
}

export const test = base.extend<Fixtures>({
  // Playwright reads the needed fixtures from this pattern, so it must be written like this.
  // oxlint-disable-next-line no-empty-pattern
  academy: async ({}, use) => {
    const academy = await startAcademy();
    await use(academy);
    await academy.stop();
  },
  open: async ({ browser, academy }, use) => {
    const pages: Page[] = [];
    await use(async (person, viewport = DESKTOP) => {
      const page = await openAs(browser, academy, person, viewport);
      pages.push(page);
      return page;
    });
    expect(pages.flatMap((page) => problems.get(page) ?? [])).toEqual([]);
    await Promise.all(pages.map((page) => page.context().close()));
  },
});
export { expect };

export const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

export async function signInWithGoogle(page: Page, portal: Portal) {
  await page.goto(ORIGINS[portal] + "/login");
  await button(page, "Continue with Google").click();
}

// The first person to sign in with the configured address becomes the administrator.
export async function signInAsInes(page: Page) {
  await signInWithGoogle(page, "admin");
  await expect(page.getByText("All times are in")).toBeVisible();
}

export async function signInWithPassword(
  page: Page,
  portal: Portal,
  email: string,
  password = PASSWORD,
) {
  await page.goto(ORIGINS[portal] + "/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await button(page, "Sign in").click();
}

export async function addStudent(ines: Page, name: string, email: string) {
  await ines.goto(ORIGINS.admin + "/students/new");
  await ines.getByLabel("Name").fill(name);
  await ines.getByLabel("Email").fill(email);
  await button(ines, "Add student").click();
  await button(ines, "Create invitation link").waitFor();
}

// Presses the button that makes a link, then copies it as Ines would.
export async function copyLink(ines: Page, create: string): Promise<string> {
  await button(ines, create).click();
  await button(ines, "Copy link").click();
  await ines.getByText("Copied.").waitFor();
  return ines.evaluate(() => navigator.clipboard.readText());
}

export async function activateWithPassword(page: Page, link: string) {
  await page.goto(link);
  await button(page, "Open my invitation").click();
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await button(page, "Create account").click();
}
