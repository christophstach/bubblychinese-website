import { expect, test, vi } from "vitest";
import { renderSsrDocument } from "./renderSsrDocument";

vi.mock("@bubblychinese/contracts/offers", async (original) => ({
  ...(await original<object>()),
  TRIAL_CENTS: 2300,
}));

test.each(["/", "/pricing", "/book/trial"])("%s names the price that is charged", async (path) => {
  const page = await renderSsrDocument(path, "https://bubblychinese.academy");
  expect(page).toContain("$23");
  expect(page).not.toContain("$20");
});
