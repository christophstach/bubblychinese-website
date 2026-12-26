import { fireEvent, waitFor } from "@solidjs/testing-library";
import { hydrate } from "@solidjs/web";
import { expect, test, vi } from "vitest";
import Document from "../src/document";
import { showServerPage } from "./serverPage";

test("the pricing page hydrates its server markup and works", async () => {
  await showServerPage("/pricing");
  vi.spyOn(globalThis, "scrollTo").mockReturnValue();
  const problems = vi.spyOn(console, "error");
  const warnings = vi.spyOn(console, "warn");
  const triggers = [...document.querySelectorAll<HTMLElement>(".bc-accordion__trigger")];
  const [first, second] = triggers;
  if (!first || !second) throw new Error("The page has no questions");

  const probe = document.querySelector<HTMLElement>("[data-probe]");
  const serverId = probe?.dataset.probe;
  expect(serverId).toBeTruthy();

  const { default: App } = await import("../src/app");
  hydrate(
    () => (
      <Document>
        <App />
      </Document>
    ),
    document,
  );

  // Moving focus looks elements up by an ID made in the browser, so it only
  // works when that ID equals the one in the server markup.
  await waitFor(() => {
    fireEvent.keyDown(first, { key: "ArrowDown" });
    expect(second).toHaveFocus();
  });
  fireEvent.click(second);
  await waitFor(() => {
    expect(second).toHaveAttribute("aria-expanded", "true");
  });
  expect([...document.querySelectorAll(".bc-accordion__trigger")]).toEqual(triggers);
  expect(document.querySelectorAll("h1")).toHaveLength(1);
  expect(globalThis.clientProbeId).toBe(serverId);
  expect(document.querySelector("[data-probe]")).toBe(probe);
  expect([...problems.mock.calls, ...warnings.mock.calls]).toEqual([]);
});
