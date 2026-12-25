import { fireEvent, waitFor } from "@solidjs/testing-library";
import { hydrate } from "@solidjs/web";
import { expect, test, vi } from "vitest";
import { showServerPage } from "../../web/tests/serverPage";
import Document from "../src/document";

const DAY = 86_400_000;
const soon = Math.ceil(Date.now() / DAY) * DAY + 40 * DAY;
const ANSWERS: Record<string, unknown> = {
  "/api/v1/me": { userId: "u", portal: "members", roles: ["member"], studentId: "s" },
  "/api/v1/member/packages": [
    {
      id: "p",
      reference: null,
      granted: 5,
      available: 5,
      startsOn: "2020-01-01",
      lastDay: "2099-01-01",
      expired: false,
    },
  ],
  "/api/v1/member/terms": { timezone: "UTC", lastStart: soon + 60 * DAY },
  "/api/v1/member/lessons": [],
  "/api/v1/member/times": [{ from: soon, to: soon }],
};

test("the booking page hydrates its neutral server markup and then shows the times", async () => {
  await showServerPage("/book");
  expect(document.querySelector("form")).toBeNull();
  vi.spyOn(globalThis, "fetch").mockImplementation((input) => {
    const path = new URL(typeof input === "string" ? input : "/", "https://members.example.test");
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
    expect(document.querySelector("#book-change-timezone")).not.toBeNull();
  });
  const next = document.querySelector("#book-next");
  if (!next) throw new Error("The picker has no next month");
  fireEvent.click(next);
  await waitFor(() => {
    expect(document.querySelector(".bc-picker__month p")?.textContent).not.toBe("");
  });
  expect(document.querySelector("h1")).toBe(title);
  expect(document.querySelector("#nav-link-lessons")).not.toBeNull();
  expect([...problems.mock.calls, ...warnings.mock.calls]).toEqual([]);
});
