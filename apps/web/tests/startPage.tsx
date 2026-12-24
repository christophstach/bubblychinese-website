import { within } from "@solidjs/testing-library";
import { hydrate } from "@solidjs/web";
import { vi } from "vitest";
import Document from "../src/document";
import { showServerPage } from "./serverPage";

// Starts the app on a page from the server, with the answers of useVisits for its own requests. Only
// once per file, because a page starts only once too.
export async function startPage(path: string) {
  const answers = globalThis.fetch;
  vi.unstubAllGlobals();
  await showServerPage(path);
  vi.stubGlobal("fetch", answers);
  vi.spyOn(globalThis, "scrollTo").mockReturnValue();
  const problems = vi.spyOn(console, "error");
  const warnings = vi.spyOn(console, "warn");
  const { default: App } = await import("../src/app");
  hydrate(
    () => (
      <Document>
        <App />
      </Document>
    ),
    document,
  );
  return {
    // `screen` still points at the body that the server page replaced.
    screen: within(document.body),
    complaints: () => [...problems.mock.calls, ...warnings.mock.calls],
  };
}
