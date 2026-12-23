import { defineConfig } from "@playwright/test";

export default defineConfig({
  testMatch: "*.spec.ts",
  outputDir: "test-results",
  // Every test starts its own academy on the same two ports.
  workers: 1,
  timeout: 45_000,
  forbidOnly: Boolean(process.env.CI),
  use: { browserName: "chromium", trace: "retain-on-failure" },
});
