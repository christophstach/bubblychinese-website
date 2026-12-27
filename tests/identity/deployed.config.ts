import { defineConfig, devices } from "@playwright/test";

// Checks a deployed stage. `playwright.config.ts` doesn't know these files, so CI runs none of them.
// The booking test has three minutes and its clean-up as long again, so the command ends after
// about six. Whoever starts it allows ten, because a killed run can't cancel its call.
export default defineConfig({
  testDir: "deployed",
  outputDir: "test-results/deployed",
  globalTeardown: "./deployed/teardown.ts",
  forbidOnly: true,
  workers: 1,
  retries: 0,
  repeatEach: 1,
  reporter: "list",
  // A trace, a screenshot or a video would keep the private link.
  use: { browserName: "chromium", trace: "off", screenshot: "off", video: "off" },
  projects: [
    { name: "pages", testMatch: "pages.ts" },
    {
      name: "booking",
      testMatch: "booking.ts",
      timeout: 180_000,
      // The free times come from Google.
      expect: { timeout: 30_000 },
      use: { ...devices["Pixel 7"], timezoneId: "UTC" },
    },
  ],
});
