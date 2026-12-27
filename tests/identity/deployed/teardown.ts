import { rm } from "node:fs/promises";

// What a failed run has written can describe a page with a private link.
export default async function removeOutput() {
  await rm(new URL("../test-results/deployed", import.meta.url), { recursive: true, force: true });
}
