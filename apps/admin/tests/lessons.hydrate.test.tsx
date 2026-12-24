import { waitFor } from "@solidjs/testing-library";
import { hydrate } from "@solidjs/web";
import { expect, test, vi } from "vitest";
import { showServerPage } from "../../web/tests/serverPage";
import Document from "../src/document";

const ADMIN = "/api/v1/admin/";
const ANSWERS: Record<string, unknown> = {
  "/api/v1/me": { userId: "ines", portal: "admin", roles: ["admin"], studentId: null },
  [ADMIN + "students"]: {
    items: [{ id: "s-lena", name: "Lena Vogt", status: "active" }],
    total: 1,
    next: null,
  },
  [ADMIN + "academy"]: { timezone: "Asia/Taipei", wise: "", paypal: "", bank: "" },
  [ADMIN + "lessons"]: { items: [], more: false },
  [ADMIN + "times"]: [],
};

test("the booking page hydrates its neutral server markup and reads the student from the address", async () => {
  await showServerPage("/lessons/new?student=s-lena");
  expect(document.querySelector("form")).toBeNull();
  vi.spyOn(globalThis, "fetch").mockImplementation((input) => {
    const path = new URL(typeof input === "string" ? input : "/", "https://admin.example.test");
    return Promise.resolve(Response.json(ANSWERS[path.pathname] ?? null));
  });
  vi.spyOn(globalThis, "scrollTo").mockReturnValue();
  const problems = vi.spyOn(console, "error");
  const warnings = vi.spyOn(console, "warn");
  const title = document.querySelector("h1");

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
    expect(document.querySelector("#book-student")).toHaveValue("s-lena");
  });
  await waitFor(() => {
    expect(document.querySelector("#book-timezone")).toHaveValue("Asia/Taipei");
  });
  expect(document.querySelector("h1")).toBe(title);
  expect([...problems.mock.calls, ...warnings.mock.calls]).toEqual([]);
});
