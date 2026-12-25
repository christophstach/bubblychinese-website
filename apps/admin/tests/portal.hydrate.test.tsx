import { fireEvent, waitFor } from "@solidjs/testing-library";
import { hydrate } from "@solidjs/web";
import { expect, test, vi } from "vitest";
import { showServerPage } from "../../web/tests/serverPage";
import Document from "../src/document";

test("the sign-in page hydrates its server markup and works", async () => {
  await showServerPage("/login");
  vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(null, { status: 401 }));
  vi.spyOn(globalThis, "scrollTo").mockReturnValue();
  const problems = vi.spyOn(console, "error");
  const warnings = vi.spyOn(console, "warn");
  const password = document.querySelector<HTMLInputElement>('input[name="password"]');
  const toggle = document.querySelector(".bc-field__toggle");
  const form = password?.form;
  if (!password || !toggle || !form) throw new Error("The page has no sign-in form");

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

  await waitFor(() => {
    if (password.type === "password") fireEvent.click(toggle);
    expect(password).toHaveAttribute("type", "text");
  });
  fireEvent.submit(form);
  await waitFor(() => {
    expect(document.querySelector('[role="alert"]')).toHaveTextContent(/don’t match/u);
  });
  // The warnings would name server elements that the app did not take over.
  expect(document.querySelector('input[name="password"]')).toBe(password);
  expect(globalThis.clientProbeId).toBe(serverId);
  expect(document.querySelector("[data-probe]")).toBe(probe);
  expect([...problems.mock.calls, ...warnings.mock.calls]).toEqual([]);
});
