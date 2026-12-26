import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { appDir, ORIGINS } from "./academy";
import {
  activateWithPassword,
  addStudent,
  button,
  copyLink,
  expect,
  signInAsInes,
  signInWithGoogle,
  signInWithPassword,
  test,
} from "./fixtures";

async function browserFiles(app: string) {
  const folder = join(appDir(app), "dist/client");
  const files = await readdir(folder, { recursive: true });
  const scripts = files.filter((file) => /\.(?:js|css|html)$/u.test(file));
  expect(scripts.length).toBeGreaterThan(0);
  return Promise.all(scripts.map((file) => readFile(join(folder, file), "utf8")));
}

test("Ines and her students stay apart", async ({ open }) => {
  const stranger = await open({ id: "eve" });
  await signInWithGoogle(stranger, "admin");
  await expect(stranger.getByRole("alert")).toContainText("doesn’t have access");

  const ines = await open({ id: "ines" });
  await signInAsInes(ines);
  const people = [
    { id: "tom", name: "Tom Weber" },
    { id: "ana", name: "Ana Silva" },
  ];
  const pages = [];
  for (const { id, name } of people) {
    const email = id + "@example.test";
    // Ines works in one window, so she invites one person at a time.
    /* oxlint-disable no-await-in-loop -- one person clicks one thing after the other */
    await addStudent(ines, name, email);
    const page = await open({ id });
    await activateWithPassword(page, await copyLink(ines, "Create invitation link"));
    await expect(page.getByText(name)).toBeVisible();
    pages.push(page);
    /* oxlint-enable no-await-in-loop */
  }
  const [tom, ana] = pages;
  if (!tom || !ana) throw new Error("Both students should be signed in");
  await expect(ana.getByText("Tom Weber")).toHaveCount(0);

  // Neither a student's password nor their cookies open the admin portal.
  const cookies = await tom.context().cookies(ORIGINS.members);
  expect(cookies.map(({ name }) => name)).toContain("__Host-members.session_token");
  const cookie = cookies.map(({ name, value }) => name + "=" + value).join("; ");
  const forged = cookie.replaceAll("__Host-members", "__Host-admin");
  const answers = await Promise.all(
    [cookie, forged].map((value) =>
      fetch(ORIGINS.admin + "/api/v1/admin/students", { headers: { cookie: value } }),
    ),
  );
  expect(answers.map((answer) => answer.status)).toEqual([401, 401]);
  const intruder = await open({ id: "tom" });
  await signInWithPassword(intruder, "admin", "tom@example.test");
  await expect(intruder.getByRole("alert")).toContainText("doesn’t have access");

  // Suspending Tom ends his session and leaves Ana's alone.
  await ines.goto(ORIGINS.admin + "/students");
  await ines.getByRole("link", { name: "Tom Weber" }).click();
  await button(ines, "Suspend access…").click();
  await ines.getByLabel("Reason, for your records").fill("Paused lessons");
  await button(ines, "Suspend access").click();
  await button(ines, "Restore access").waitFor();
  await tom.reload();
  await tom.waitForURL("**/login");
  await ana.reload();
  await expect(ana.getByText("Ana Silva")).toBeVisible();

  // Ines deletes Tom. Then his password is gone too.
  await button(ines, "Delete student…").click();
  await button(ines, "Delete for good").click();
  await ines.waitForURL("**/students");
  await expect(ines.getByRole("link", { name: "Ana Silva" })).toBeVisible();
  await expect(ines.getByRole("link", { name: "Tom Weber" })).toHaveCount(0);
  await signInWithPassword(tom, "members", "tom@example.test");
  await expect(tom.getByRole("alert")).toBeVisible();

  await button(ana, "Sign out").click();
  await ana.waitForURL("**/login");
  await ana.goBack();
  await ana.waitForURL("**/login");
  await expect(ana.getByText("Ana Silva")).toHaveCount(0);
});

test("the portal changes pages without loading anew and shows what it knows at once", async ({
  open,
}) => {
  const ines = await open({ id: "ines" });
  await signInAsInes(ines);
  await addStudent(ines, "Tom Weber", "tom@example.test");
  await ines.goto(ORIGINS.admin + "/students");
  const tom = ines.getByRole("link", { name: "Tom Weber" });
  await tom.waitFor();
  let loads = 0;
  ines.on("request", (request) => {
    if (request.isNavigationRequest()) loads += 1;
  });

  await ines.locator("#nav-link-orders").click();
  await expect(ines).toHaveURL(ORIGINS.admin + "/orders");
  await expect(ines).toHaveTitle(/^Orders/u);
  await expect(ines.locator("#nav-link-orders")).toHaveAttribute("aria-current", "page");
  await expect(ines.locator("#main-content")).toBeFocused();

  // The list is there although no answer arrives any more.
  await ines.route("**/api/v1/**", () => {});
  await ines.locator("#nav-link-students").click();
  await expect(tom).toBeVisible();
  await ines.unroute("**/api/v1/**");
  await tom.click();
  // The page before stays until the next one is ready.
  await expect(ines).toHaveTitle(/^Student \|/u);
  await expect(ines.getByLabel("Email", { exact: true })).toHaveValue("tom@example.test");
  await ines.goBack();
  await expect(tom).toBeVisible();
  await expect(ines).toHaveTitle(/^Students/u);
  expect(loads).toBe(0);

  // Signing out loads a new page, so nothing stays in memory.
  await button(ines, "Sign out").click();
  await ines.waitForURL("**/login");
  expect(loads).toBeGreaterThan(0);
  await ines.goBack();
  await ines.waitForURL("**/login?next=%2Fstudents");
  await expect(ines.getByText("Tom Weber")).toHaveCount(0);
});

test("a student returns to the portal page they opened after signing in", async ({
  academy,
  open,
}) => {
  const password = "return path password";
  const ines = await open({ id: "ines" });
  await signInAsInes(ines);
  await addStudent(ines, "Mei Chen", "mei@example.test");
  const invitation = await copyLink(ines, "Create invitation link");

  // Activate with Google and add a password so Mei can sign in both ways.
  const mei = await open({ id: "mei" });
  await mei.goto(invitation);
  await button(mei, "Open my invitation").click();
  await button(mei, "Continue with Google").click();
  await expect(mei.getByText("Mei Chen")).toBeVisible();
  await mei.getByRole("link", { name: "Settings" }).click();
  await mei.getByLabel("New password").fill(password);
  await button(mei, "Add password").click();
  await expect(mei.getByRole("status")).toContainText("Password saved");

  // Explicit sign-out lands on plain /login without ?next=.
  await button(mei, "Sign out").click();
  await mei.waitForURL("**/login");
  expect(new URL(mei.url()).search).toBe("");

  // Opening /packages while signed out returns there after password sign-in.
  await mei.goto(ORIGINS.members + "/packages");
  await mei.waitForURL("**/login?next=%2Fpackages");
  await mei.getByLabel("Email").fill("mei@example.test");
  await mei.getByLabel("Password", { exact: true }).fill(password);
  await button(mei, "Sign in").click();
  await mei.waitForURL("**/packages");
  await expect(mei.getByRole("heading", { name: "Buy a package" })).toBeVisible();

  // Explicit sign-out again lands on plain /login.
  await button(mei, "Sign out").click();
  await mei.waitForURL("**/login");
  expect(new URL(mei.url()).search).toBe("");

  // Opening /packages while signed out returns there after Google sign-in.
  await mei.goto(ORIGINS.members + "/packages");
  await mei.waitForURL("**/login?next=%2Fpackages");
  await button(mei, "Continue with Google").click();
  await mei.waitForURL("**/packages");
  await expect(mei.getByRole("heading", { name: "Buy a package" })).toBeVisible();

  // When a session ends on /settings, signing in again returns to /settings.
  await mei.goto(ORIGINS.members + "/settings");
  await expect(mei.getByRole("heading", { name: "Settings" })).toBeVisible();
  await expect(mei.getByRole("heading", { name: "Google" })).toBeVisible();
  await academy.db.prepare("DELETE FROM session").run();
  await mei.reload();
  await mei.waitForURL("**/login?next=%2Fsettings");
  await mei.getByLabel("Email").fill("mei@example.test");
  await mei.getByLabel("Password", { exact: true }).fill(password);
  await button(mei, "Sign in").click();
  await mei.waitForURL("**/settings");
  await expect(mei.getByRole("heading", { name: "Settings" })).toBeVisible();
  await expect(mei.getByRole("heading", { name: "Google" })).toBeVisible();
});

test("pages are private and carry no student data", async ({ open }) => {
  const ines = await open({ id: "ines" });
  await signInAsInes(ines);
  await addStudent(ines, "Tom Weber", "tom@example.test");
  const page = await ines.reload();
  expect(await page?.text()).not.toContain("Tom Weber");
  for (const [name, value] of [
    ["cache-control", "private, no-store"],
    ["x-robots-tag", "noindex, nofollow"],
  ])
    expect(page?.headers()[name ?? ""]).toBe(value);
});

test("browser files name neither the API nor any secret", async () => {
  const contents = await Promise.all(["members", "admin", "web"].map((app) => browserFiles(app)));
  for (const text of contents.flat())
    expect(text).not.toMatch(/bubblychinese-api|AUTH_SECRET|PASSWORD_PEPPER|CLIENT_SECRET/u);
});
