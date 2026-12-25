import { fireEvent, within } from "@solidjs/testing-library";
import { hydrate } from "@solidjs/web";
import { expect, test, vi } from "vitest";
import Document from "../src/document";
import { showServerPage } from "./serverPage";

test("the buy page hydrates its server markup and sends an order", async () => {
  await showServerPage("/buy/pack-10");
  // `screen` still points at the body that the server page replaced.
  const screen = within(document.body);
  vi.spyOn(globalThis, "scrollTo").mockReturnValue();
  const problems = vi.spyOn(console, "error");
  const warnings = vi.spyOn(console, "warn");
  const name = screen.getByLabelText("Your name");
  const { default: App } = await import("../src/app");
  hydrate(
    () => (
      <Document>
        <App />
      </Document>
    ),
    document,
  );
  const order = vi.fn(() => Promise.resolve(Response.json({ reference: "BCA-7K4M9Q" })));
  vi.stubGlobal("fetch", order);
  fireEvent.input(name, { target: { value: "Lena" } });
  fireEvent.input(screen.getByLabelText("Email"), { target: { value: "lena@example.test" } });
  fireEvent.click(screen.getByRole("button", { name: "Order 10 classes" }));
  await vi.waitFor(
    () => {
      expect(order).toHaveBeenCalled();
    },
    { timeout: 4000 },
  );
  expect(await screen.findByRole("status")).toHaveTextContent("BCA-7K4M9Q");
  expect([...problems.mock.calls, ...warnings.mock.calls]).toEqual([]);
});
