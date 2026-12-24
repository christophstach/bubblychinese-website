import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import type { Page } from "@playwright/test";
import { ACCOUNT, LESSONS } from "../../apps/api/tests/calendarGoogle";
import { ORIGINS } from "./academy";
import {
  activateWithPassword,
  addStudent,
  button,
  copyLink,
  DESKTOP,
  expect,
  PHONE,
  signInAsInes,
  test,
} from "./fixtures";

const require = createRequire(new URL("../../apps/web/package.json", import.meta.url));
const ZOOM_URL = "https://zoom.example.test/j/123456";
const REDIRECT_EMAIL = "redirect@example.test";
const WEEKDAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"];
const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;

interface AxeNode {
  readonly target: readonly string[];
  readonly failureSummary?: string;
}
interface AxeViolation {
  readonly id: string;
  readonly impact?: string;
  readonly help: string;
  readonly nodes: readonly AxeNode[];
}
interface AxeResult {
  readonly violations: readonly AxeViolation[];
}
interface AxeApi {
  readonly run: (context: Document) => Promise<AxeResult>;
}

let axeScript: Promise<string> | undefined;

async function expectFits(page: Page, context: string) {
  const overflows = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  expect(overflows, `Horizontal overflow on ${context}`).toBe(false);
}

async function expectAccessible(page: Page, context: string) {
  axeScript ??= readFile(require.resolve("axe-core/axe.min.js"), "utf8");
  await page.evaluate(await axeScript);
  const violations = await page.evaluate(async () => {
    // Runs serialized inside the browser page, so this guard must stay inside page.evaluate.
    // oxlint-disable-next-line unicorn/consistent-function-scoping
    const isAxeApi = (value: unknown): value is AxeApi =>
      typeof value === "object" &&
      value !== null &&
      typeof Reflect.get(value, "run") === "function";
    const rawAxe: unknown = Reflect.get(globalThis, "axe");
    if (!isAxeApi(rawAxe)) throw new Error("Failed to initialize axe-core in page");
    const result = await rawAxe.run(document);
    return result.violations.map((violation) => {
      const nodes = violation.nodes
        .map((node) => `  - ${node.target.join(" ")}: ${node.failureSummary ?? ""}`)
        .join("\n");
      return `[${violation.impact ?? "unknown"}] ${violation.id}: ${violation.help}\n${nodes}`;
    });
  });
  expect(violations, `Accessibility violations on ${context}:\n${violations.join("\n\n")}`).toEqual(
    [],
  );
}

async function checkPage(page: Page, context: string) {
  await expectFits(page, context);
  await expectAccessible(page, context);
}

const dayString = (offsetDays: number) =>
  new Date(Date.now() + offsetDays * DAY_MS).toISOString().slice(0, 10);

const isoWeekday = (day: string) => new Date(day + "T00:00:00Z").getUTCDay() || 7;

async function setupAcademy(ines: Page, options: { checkHoursA11y?: boolean } = {}) {
  await signInAsInes(ines);
  await ines.goto(ORIGINS.admin + "/hours");
  await expect(ines.getByRole("heading", { name: "Google Calendar" })).toBeVisible();
  if (options.checkHoursA11y) await checkPage(ines, "admin /hours (disconnected)");

  // Connect Google Calendar through the simulated OAuth redirect.
  const calendarSection = ines.locator('section[aria-labelledby="calendar-title"]');
  await button(ines, "Connect Google Calendar").click();
  await expect(calendarSection.getByText(`Connected with ${ACCOUNT}.`)).toBeVisible();
  await ines.getByLabel("Lessons").check();
  await button(ines, "Use this calendar").click();
  await expect(calendarSection.getByText("Saved.")).toBeVisible();
  await expect(calendarSection.getByText("Lessons go into")).toContainText("Lessons");

  // Open all 7 weekdays from 00:00 until midnight (00:00 means 24:00) so tests pass any time.
  for (const day of WEEKDAYS) {
    /* oxlint-disable no-await-in-loop */
    await ines.locator(`#hours-${day}-add`).click();
    await ines.locator(`#hours-${day}-from-0`).fill("00:00");
    await ines.locator(`#hours-${day}-to-0`).fill("00:00");
    /* oxlint-enable no-await-in-loop */
  }
  await ines.getByLabel("Zoom link").fill(ZOOM_URL);
  const rulesSection = ines.locator('section[aria-labelledby="hours-rules"]');
  const savedHours = ines.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === "/api/v1/admin/hours" &&
      response.request().method() === "PATCH",
  );
  await button(ines, "Save").click();
  expect((await savedHours).status()).toBe(200);
  await expect(rulesSection.getByText("Saved.")).toBeVisible();
  if (options.checkHoursA11y) await checkPage(ines, "admin /hours (connected)");
}

async function addPackage(ines: Page, lessons: number) {
  await button(ines, "Add lessons without an order").click();
  await ines.getByLabel("Lessons left").fill(String(lessons));
  await ines.getByLabel("First day").fill(dayString(-1));
  await ines.getByLabel("Last valid day").fill(dayString(365));
  await ines.getByLabel("Reason, for your records").fill("Browser test package");
  await button(ines, "Save lessons").click();
  await expect(ines.getByText(`${lessons} lessons left`)).toBeVisible();
}

async function pickFreeTime(
  page: Page,
  prefix: string,
  options: { minDay: string; excludeStart?: string },
): Promise<{ day: string; start: string }> {
  const dayLocator = page.locator(`input[id^="${prefix}-day-"]`);
  await expect(dayLocator.first().or(page.getByText(/No free times in/u))).toBeVisible();

  const monthHeading = page.locator(`.bc-picker__month:has(#${prefix}-next) p[aria-live="polite"]`);
  let chosenDay: string | undefined;
  for (let monthStep = 0; monthStep < 3 && chosenDay === undefined; monthStep += 1) {
    /* oxlint-disable no-await-in-loop */
    const ids = await dayLocator.evaluateAll((elements) => elements.map((el) => el.id));
    const match = ids
      .map((id) => ({ id, day: id.slice(`${prefix}-day-`.length) }))
      .find(({ day }) => day >= options.minDay);
    if (match) {
      chosenDay = match.day;
      await page.locator(`label:has(#${match.id})`).click();
      break;
    }
    const previousMonth = (await monthHeading.innerText()).trim();
    await page.locator(`#${prefix}-next`).click();
    await expect(monthHeading).not.toHaveText(previousMonth);
    await expect(dayLocator.first().or(page.getByText(/No free times in/u))).toBeVisible();
    /* oxlint-enable no-await-in-loop */
  }
  if (chosenDay === undefined) throw new Error(`No free day >= ${options.minDay} for ${prefix}`);

  const hourLocator = page.locator(`input[id^="${prefix}-hour-"]`);
  await expect(hourLocator.first()).toBeVisible();
  const hourIds = await hourLocator.evaluateAll((elements) => elements.map((el) => el.id));
  const hourId = hourIds[0];
  if (!hourId) throw new Error(`No free hour on ${chosenDay} for ${prefix}`);

  const startLocator = page.locator(`input[id^="${prefix}-start-"]`);
  let chosenStart: string | undefined;
  for (const candidateHourId of hourIds) {
    /* oxlint-disable no-await-in-loop */
    await page.locator(`label:has(#${candidateHourId})`).click();
    await expect(startLocator.first()).toBeVisible();
    const startIds = await startLocator.evaluateAll((elements) => elements.map((el) => el.id));
    const candidate = startIds
      .map((id) => ({ id, start: id.slice(`${prefix}-start-`.length) }))
      .find(({ start }) => start !== options.excludeStart);
    if (candidate) {
      chosenStart = candidate.start;
      await page.locator(`label:has(#${candidate.id})`).click();
      break;
    }
    /* oxlint-enable no-await-in-loop */
  }
  if (chosenStart === undefined) throw new Error(`No free start on ${chosenDay} for ${prefix}`);
  return { day: chosenDay, start: chosenStart };
}

test("a visitor books a trial on a phone, opens the private link, moves and cancels", async ({
  academy,
  open,
}) => {
  const ines = await open({ id: "ines" }, DESKTOP);
  await setupAcademy(ines, { checkHoursA11y: true });

  const visitor = await open({ id: "maya" }, PHONE);
  await visitor.goto(ORIGINS.public + "/book/trial");
  await expect(visitor.locator('input[id^="visit-day-"]').first()).toBeVisible();
  await checkPage(visitor, "public /book/trial (phone)");

  const first = await pickFreeTime(visitor, "visit", { minDay: dayString(3) });
  await visitor.getByLabel("Your name").fill("Maya Lin");
  await visitor.getByLabel("Email").fill("maya@example.test");
  await visitor.getByLabel("What would you like to learn? (optional)").fill("<b>Conversation</b>");
  await visitor.getByLabel("Wise").check();
  await button(visitor, "Book trial lesson").click();

  await visitor.waitForURL(/\/booking#.+/u);
  await expect(visitor.getByText(/Booked:/u)).toBeVisible();
  await expect(visitor.getByText("Trial lesson", { exact: true })).toBeVisible();
  await checkPage(visitor, "public /booking#<token> (phone)");

  // Non-production guests go only to MAIL_REDIRECT and visitor text stays out of Google.
  const createdEvents = academy.calendar.all();
  expect(createdEvents).toHaveLength(1);
  const [trialEvent] = createdEvents;
  expect(trialEvent?.attendees).toEqual([{ email: REDIRECT_EMAIL }]);
  expect(trialEvent?.summary).toBe("Trial lesson");
  expect(trialEvent?.description).not.toContain("Maya");
  expect(trialEvent?.description).not.toContain("Conversation");

  // Reloading the private link changes nothing.
  const writesBeforeReload = academy.calendar.requests.filter(
    (request) =>
      ["POST", "PATCH", "DELETE"].includes(request.method) && !request.url.includes("freeBusy"),
  ).length;
  await visitor.reload();
  await expect(visitor.getByText(/Booked:/u)).toBeVisible();
  const writesAfterReload = academy.calendar.requests.filter(
    (request) =>
      ["POST", "PATCH", "DELETE"].includes(request.method) && !request.url.includes("freeBusy"),
  ).length;
  expect(writesAfterReload).toBe(writesBeforeReload);

  // Move the trial to another time.
  await button(visitor, "Move").click();
  await expect(visitor.getByRole("heading", { name: "Choose a new time" })).toBeVisible();
  await pickFreeTime(visitor, "move", { minDay: dayString(3), excludeStart: first.start });
  await checkPage(visitor, "public /booking#<token> move form (phone)");
  await button(visitor, "Move trial lesson").click();
  await expect(visitor.getByText(/Moved to/u)).toBeVisible();

  const movedEvent = trialEvent ? academy.calendar.read(trialEvent.id, LESSONS) : undefined;
  const movedStartText = movedEvent?.start?.dateTime;
  expect(movedStartText).toBeDefined();
  const movedStart = Date.parse(movedStartText ?? "");
  expect(Number.isFinite(movedStart)).toBe(true);
  expect(movedStart).not.toBe(Number(first.start));

  // Cancel the trial.
  await button(visitor, "Cancel").click();
  await expect(visitor.getByRole("heading", { name: "Cancel this trial lesson?" })).toBeVisible();
  await button(visitor, "Cancel trial lesson").click();
  await expect(visitor.getByText(/is cancelled\./u)).toBeVisible();
  await checkPage(visitor, "public /booking#<token> cancelled (phone)");

  const cancelledEvent = trialEvent ? academy.calendar.read(trialEvent.id, LESSONS) : undefined;
  expect(cancelledEvent?.status).toBe("cancelled");
});

test("Ines sets hours and calendar, a member books a series of four with one skipped, moves and cancels, and Ines marks one attended", async ({
  academy,
  open,
}) => {
  const ines = await open({ id: "ines" }, DESKTOP);
  await setupAcademy(ines);

  await addStudent(ines, "Tom Weber", "tom@example.test");
  await addPackage(ines, 10);
  const invitation = await copyLink(ines, "Create invitation link");

  const tom = await open({ id: "tom" }, DESKTOP);
  await activateWithPassword(tom, invitation);
  await expect(tom.getByText("Tom Weber")).toBeVisible();

  await tom.goto(ORIGINS.members + "/book");
  await tom.getByLabel("Every week").check();
  const firstDay = dayString(4);
  const targetWeekday = isoWeekday(firstDay);
  for (let day = 1; day <= 7; day += 1) {
    /* oxlint-disable no-await-in-loop */
    const box = tom.locator(`#book-series-weekday-${day}`);
    const checked = await box.isChecked();
    if (day === targetWeekday && !checked) await box.check();
    else if (day !== targetWeekday && checked) await box.uncheck();
    /* oxlint-enable no-await-in-loop */
  }
  await tom.locator("#book-series-first-day").fill(firstDay);
  await tom.locator("#book-series-time").fill("10:00");
  await tom.locator("#book-series-count").fill("4");

  const rows = tom.locator('li[id^="book-series-row-"]');
  await expect(rows).toHaveCount(4);
  await expect(tom.getByText("Free", { exact: true })).toHaveCount(4);
  await checkPage(tom, "members /book series planner (desktop)");

  // Skip the second date -> three lessons left to book.
  const secondRowId = await rows.nth(1).getAttribute("id");
  const skippedDay = secondRowId?.slice("book-series-row-".length) ?? "";
  expect(skippedDay).not.toBe("");
  await tom.locator(`#book-series-skip-${skippedDay}`).click();
  await expect(tom.getByText("Skipped", { exact: true })).toHaveCount(1);
  await button(tom, "Book 3 lessons").click();

  await expect(tom.getByText(/Booked 3 lessons\./u)).toBeVisible();
  const events = academy.calendar.all();
  expect(events).toHaveLength(1);
  expect(events[0]?.recurrence?.some((line) => line.startsWith("RRULE:"))).toBe(true);
  expect(events[0]?.recurrence?.some((line) => line.startsWith("EXDATE"))).toBe(true);
  expect(events[0]?.attendees).toEqual([{ email: REDIRECT_EMAIL }]);

  await tom.getByRole("link", { name: "See your lessons" }).click();
  await tom.waitForURL("**/lessons");
  await expect(tom.locator('button[id^="lesson-move-"]')).toHaveCount(3);
  await checkPage(tom, "members /lessons (desktop)");

  // Move the first lesson.
  const firstMoveBtn = tom.locator('button[id^="lesson-move-"]').first();
  const movedLessonId = (await firstMoveBtn.getAttribute("id"))?.slice("lesson-move-".length) ?? "";
  await firstMoveBtn.click();
  await pickFreeTime(tom, "move", { minDay: dayString(3) });
  await button(tom, "Move lesson").click();
  await expect(tom.getByText(/Moved to/u)).toBeVisible();

  // Cancel the last lesson.
  const lastCancelBtn = tom.locator('button[id^="lesson-cancel-"]').last();
  const cancelledLessonId =
    (await lastCancelBtn.getAttribute("id"))?.slice("lesson-cancel-".length) ?? "";
  await lastCancelBtn.click();
  await button(tom, "Cancel lesson").click();
  await expect(tom.getByRole("status")).toContainText("Lesson cancelled.");

  const stored = await academy.db
    .prepare("SELECT id,state FROM lessons ORDER BY starts_at")
    .all<{ id: string; state: string }>();
  expect(stored.results.filter(({ state }) => state === "booked")).toHaveLength(2);
  expect(stored.results.find(({ id }) => id === cancelledLessonId)?.state).toBe("cancelled");

  // Move the untouched booked lesson into the past so Ines can mark it attended.
  const toMark = stored.results.find(({ id, state }) => state === "booked" && id !== movedLessonId);
  if (!toMark) throw new Error("Expected a second booked lesson to mark");
  const pastStart = Date.now() - 2 * HOUR_MS;
  const pastEnd = pastStart + 50 * 60_000;
  await academy.db.batch([
    academy.db.prepare("DELETE FROM slots WHERE lesson_id=?").bind(toMark.id),
    academy.db
      .prepare("UPDATE lessons SET starts_at=?,ends_at=? WHERE id=?")
      .bind(pastStart, pastEnd, toMark.id),
    academy.db
      .prepare("INSERT INTO slots (lesson_id,starts_at,ends_at) VALUES (?,?,?)")
      .bind(toMark.id, pastStart, pastEnd),
  ]);

  await ines.goto(ORIGINS.admin + "/lessons");
  await expect(ines.locator(`a[href="/lessons/${toMark.id}"]`)).toBeVisible();
  await checkPage(ines, "admin /lessons (desktop)");

  await ines.goto(ORIGINS.admin + "/lessons/" + toMark.id);
  await expect(ines.getByText("Not marked yet")).toBeVisible();
  await checkPage(ines, "admin /lessons/:id (desktop)");

  await ines.goto(ORIGINS.admin + "/");
  await expect(ines.getByRole("heading", { name: "Lessons to mark" })).toBeVisible();
  await checkPage(ines, "admin today / (desktop)");

  const attendedButton = ines.locator(`#lesson-attended-${toMark.id}`);
  await attendedButton.click();
  await expect(attendedButton).toHaveAttribute("aria-pressed", "true");
  const outcome = await academy.db
    .prepare("SELECT outcome FROM lessons WHERE id=?")
    .bind(toMark.id)
    .first<string>("outcome");
  expect(outcome).toBe("attended");
});

test("a booking shows Being confirmed when Google fails and updates by itself after recovery", async ({
  academy,
  open,
}) => {
  const ines = await open({ id: "ines" }, DESKTOP);
  await setupAcademy(ines);

  await addStudent(ines, "Ana Silva", "ana@example.test");
  await addPackage(ines, 5);
  const invitation = await copyLink(ines, "Create invitation link");

  const ana = await open({ id: "ana" }, PHONE);
  await activateWithPassword(ana, invitation);
  await expect(ana.getByText("Ana Silva")).toBeVisible();

  await ana.goto(ORIGINS.members + "/book");
  await expect(ana.locator('input[id^="book-day-"]').first()).toBeVisible();
  await checkPage(ana, "members /book single lesson (phone)");

  await pickFreeTime(ana, "book", { minDay: dayString(3) });

  // Let the availability check succeed, then fail the event creation.
  academy.calendar.failNext("none");
  academy.calendar.failNext({ status: 503 });
  await button(ana, "Book lesson").click();

  await expect(ana.getByText(/Being confirmed:/u)).toBeVisible();
  await checkPage(ana, "members /book being confirmed (phone)");
  expect(await academy.db.prepare("SELECT state FROM lessons").first<string>("state")).toBe(
    "holding",
  );

  // Make the retry due immediately and run the Worker schedule; the page polls and updates itself.
  await academy.db
    .prepare("UPDATE calendar_jobs SET next_attempt=0 WHERE state IN ('queued','unclear')")
    .run();
  await academy.runSchedule();

  await expect(ana.getByText(/Booked:/u)).toBeVisible({ timeout: 20_000 });
  expect(await academy.db.prepare("SELECT state FROM lessons").first<string>("state")).toBe(
    "booked",
  );
  expect(academy.calendar.all()).toHaveLength(1);

  await ana.getByRole("link", { name: "See your lessons" }).click();
  await ana.waitForURL("**/lessons");
  await expect(ana.locator('button[id^="lesson-move-"]')).toHaveCount(1);
  await checkPage(ana, "members /lessons (phone)");
});
