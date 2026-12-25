import type { MyExpiring } from "@bubblychinese/contracts";
import { forgetAnswers } from "@bubblychinese/portal-ui";
import { render, screen, waitFor } from "@solidjs/testing-library";
import axe from "axe-core";
import { afterEach, expect, test, vi } from "vitest";
import { ExpiryNotice } from "../src/components/ExpiryNotice";

const LATE = "It’s too late to book online, so ask Ines for a time.";
const fetched = vi.fn<(path: string) => void>();
const show = (answer: MyExpiring[] | undefined) => {
  vi.stubGlobal("fetch", (path: string) => {
    fetched(path);
    return Promise.resolve(
      answer === undefined ? new Response(null, { status: 503 }) : Response.json(answer),
    );
  });
  return render(() => <ExpiryNotice />);
};
afterEach(() => {
  forgetAnswers();
  fetched.mockClear();
  vi.unstubAllGlobals();
});

test("lessons that expire soon are announced in their order, with one way to book", async () => {
  const { container } = show([
    { lessons: 1, lastDay: "2027-01-10", late: false },
    { lessons: 6, lastDay: "2027-01-15", late: false },
  ]);
  expect(await screen.findByRole("link", { name: "Find a time" })).toHaveAttribute("href", "/book");
  const texts = screen.getAllByText(/expires? on/u).map(({ textContent }) => textContent);
  expect(texts).toEqual([
    "1 lesson expires on 10 January 2027.",
    "6 lessons expire on 15 January 2027.",
  ]);
  const { violations } = await axe.run(container, {
    rules: { "color-contrast": { enabled: false }, region: { enabled: false } },
  });
  expect(violations.map(({ id }) => id)).toEqual([]);
});

test("whoever can no longer book in time is sent to Ines instead of the calendar", async () => {
  show([{ lessons: 1, lastDay: "2027-01-04", late: true }]);
  expect(await screen.findByText("1 lesson expires on 4 January 2027. " + LATE)).toBeVisible();
  expect(screen.queryByRole("link")).toBeNull();
});

test("lessons that can still be booked keep the way to the calendar", async () => {
  show([
    { lessons: 1, lastDay: "2027-01-04", late: true },
    { lessons: 3, lastDay: "2027-01-06", late: false },
  ]);
  expect(await screen.findByText("1 lesson expires on 4 January 2027. " + LATE)).toBeVisible();
  expect(screen.getByText("3 lessons expire on 6 January 2027.")).toBeVisible();
  expect(screen.getByRole("link", { name: "Find a time" })).toBeVisible();
});

test.each([
  ["nothing expires", []],
  ["the answer fails", undefined],
])("nothing is shown when %s", async (_, answer) => {
  const { container } = show(answer);
  await waitFor(() => {
    expect(fetched).toHaveBeenCalledWith("/api/v1/member/expiring");
  });
  await new Promise((resolve) => {
    setTimeout(resolve, 50);
  });
  expect(container).toHaveTextContent(/^$/u);
});
