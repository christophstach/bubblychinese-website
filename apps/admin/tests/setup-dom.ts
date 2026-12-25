import "@testing-library/jest-dom/vitest";
import { cleanup } from "@solidjs/testing-library";
import { afterEach } from "vitest";

afterEach(async () => {
  cleanup();
  // Loaded here, so that a test can replace modules first.
  const { forgetAnswers } = await import("@bubblychinese/portal-ui");
  forgetAnswers();
});
