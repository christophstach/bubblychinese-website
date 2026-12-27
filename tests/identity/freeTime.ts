import { expect, type Page } from "@playwright/test";

// Chooses a day and a start in the time picker whose IDs begin with the prefix.
export async function pickFreeTime(
  page: Page,
  prefix: string,
  options: { minDay: string; excludeStart?: string },
): Promise<{ day: string; start: string }> {
  const dayLocator = page.locator(`input[id^="${prefix}-day-"]`);
  await expect(dayLocator.first().or(page.getByText(/No free times in/u))).toBeVisible();

  const monthHeading = page.locator(`.bc-picker__month:has(#${prefix}-next) p[aria-live="polite"]`);
  let chosenDay: string | undefined;
  for (let monthStep = 0; monthStep < 3 && chosenDay === undefined; monthStep += 1) {
    /* oxlint-disable no-await-in-loop -- one person clicks one thing after the other */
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

  const startLocator = page.locator(`input[id^="${prefix}-start-"]`);
  await expect(startLocator.first()).toBeVisible();
  const startIds = await startLocator.evaluateAll((elements) => elements.map((el) => el.id));
  const chosenStart = startIds
    .map((id) => id.slice(`${prefix}-start-`.length))
    .find((start) => start !== options.excludeStart);
  if (chosenStart === undefined) throw new Error(`No free start on ${chosenDay} for ${prefix}`);
  await page.locator(`label:has(#${prefix}-start-${chosenStart})`).click();
  return { day: chosenDay, start: chosenStart };
}
