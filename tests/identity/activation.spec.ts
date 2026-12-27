import { ORIGINS } from "./academy";
import {
  activateWithPassword,
  addStudent,
  button,
  copyLink,
  expect,
  PHONE,
  signInAsInes,
  signInWithPassword,
  test,
} from "./fixtures";

const INES = { id: "ines" };
const TOM = { id: "tom" };
const EMAIL = "tom@example.test";

test("a student activates on a phone and returns on a computer", async ({ academy, open }) => {
  const ines = await open(INES, PHONE);
  await signInAsInes(ines);
  await addStudent(ines, "Tom Weber", EMAIL);
  const link = await copyLink(ines, "Send invitation");
  expect(link.startsWith(ORIGINS.members + "/activate#")).toBe(true);
  // These journeys have no email binding, so the email waits.
  await expect(ines.getByText("The email is on its way.")).toBeVisible();

  const phone = await open(TOM, PHONE);
  await activateWithPassword(phone, link);
  await expect(phone.getByText("Tom Weber")).toBeVisible();
  const overflows = await phone.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  expect(overflows).toBe(false);

  const computer = await open(TOM);
  await signInWithPassword(computer, "members", EMAIL, "not the password");
  await expect(computer.getByRole("alert")).toContainText("don’t match");
  await signInWithPassword(computer, "members", EMAIL);
  await expect(computer.getByText("Tom Weber")).toBeVisible();

  await computer.goto(link);
  await button(computer, "Open my invitation").click();
  await expect(computer.getByRole("alert")).toContainText("already used");

  const students = await academy.db.prepare("SELECT status FROM students").all();
  expect(students.results).toEqual([{ status: "active" }]);
  // Nothing but Google was contacted, so no message left the academy.
  expect(new Set(academy.contacted)).toEqual(new Set(["https://oauth2.googleapis.com/token"]));
});

test("the wrong Google account is refused and the right one still works", async ({ open }) => {
  const ines = await open(INES);
  await signInAsInes(ines);
  await addStudent(ines, "Tom Weber", EMAIL);
  const link = await copyLink(ines, "Send invitation");

  const eve = await open({ id: "eve" });
  await eve.goto(link);
  await button(eve, "Open my invitation").click();
  await button(eve, "Continue with Google").click();
  await expect(eve.getByRole("alert")).toContainText("different email address");

  const tom = await open(TOM);
  await tom.goto(link);
  await button(tom, "Open my invitation").click();
  await button(tom, "Continue with Google").click();
  await expect(tom.getByText("Tom Weber")).toBeVisible();

  // Tom signed in moments ago, so adding a password needs nothing else.
  await tom.getByRole("link", { name: "Settings" }).click();
  await tom.getByLabel("New password").fill("another long password");
  await button(tom, "Add password").click();
  await expect(tom.getByRole("status")).toContainText("Password saved");
  const second = await open(TOM);
  await signInWithPassword(second, "members", EMAIL, "another long password");
  await expect(second.getByText("Tom Weber")).toBeVisible();
});

test("a reset link from Ines works once and ends the old session", async ({ open }) => {
  const ines = await open(INES);
  await signInAsInes(ines);
  await addStudent(ines, "Tom Weber", EMAIL);
  const tom = await open(TOM);
  await activateWithPassword(tom, await copyLink(ines, "Send invitation"));
  await expect(tom.getByText("Tom Weber")).toBeVisible();

  await ines.reload();
  const link = await copyLink(ines, "Create reset link");
  const phone = await open(TOM, PHONE);
  const reset = async (from: string, password: string) => {
    await phone.goto(from);
    await phone.getByLabel("New password").fill(password);
    await button(phone, "Save new password").click();
  };
  await reset(link, "a brand new password");
  await expect(phone.getByText("Your new password is saved")).toBeVisible();
  await tom.reload();
  await tom.waitForURL("**/login");
  await signInWithPassword(tom, "members", EMAIL);
  await expect(tom.getByRole("alert")).toContainText("don’t match");
  await signInWithPassword(tom, "members", EMAIL, "a brand new password");
  await expect(tom.getByText("Tom Weber")).toBeVisible();

  await phone.goto(ORIGINS.members + "/login");
  await reset(link, "one more password");
  await expect(phone.getByRole("alert")).toContainText("already used");
  // Only the part after # changes here, and the browser doesn't load the page again by itself.
  await ines.reload();
  await reset(await copyLink(ines, "Create reset link"), "one more password");
  await expect(phone.getByText("Your new password is saved")).toBeVisible();
});

test("a visitor requests password recovery on a phone", async ({ academy, open }) => {
  const phone = await open(TOM, PHONE);
  await phone.goto(ORIGINS.members + "/recover");
  const overflows = await phone.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  expect(overflows).toBe(false);
  await phone.getByLabel("Email").fill("tom@example.test");
  await button(phone, "Email me a link").click();
  await expect(phone.getByRole("status")).toContainText("If tom@example.test has an account");
  const stored = await academy.db
    .prepare("SELECT count(*) AS n FROM verification WHERE identifier LIKE 'recover:members:%'")
    .first<number>("n");
  expect(stored).toBe(1);
});
