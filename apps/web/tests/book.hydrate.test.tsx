import { MIN_FILL_MS } from "@bubblychinese/contracts/constants";
import { fireEvent } from "@solidjs/testing-library";
import { flush } from "solid-js";
import { expect, test } from "vitest";
import { startPage } from "./startPage";
import { BOOK, json, later, routes, TOKEN, TUESDAY, useVisits } from "./visits";

useVisits();

test("a visitor books a call and lands on a page that survives a reload", async () => {
  const { screen, complaints } = await startPage("/book/call");
  const press = async (role: "radio" | "button", name: string) => {
    fireEvent.click(await screen.findByRole(role, { name }));
    flush();
  };
  await press("radio", "Tuesday 12 January 2027");
  await press("radio", "10:00");
  fireEvent.input(screen.getByLabelText("Your name"), { target: { value: "Lena" } });
  fireEvent.input(screen.getByLabelText("Email"), { target: { value: "lena@example.test" } });
  routes.set(
    BOOK,
    json({
      link: "https://bubblychinese.academy/booking#" + TOKEN,
      startsAt: TUESDAY,
      state: "booked",
    }),
  );
  await press("button", "Book free call");
  await later(MIN_FILL_MS);
  expect(await screen.findByText(/^Booked: Tuesday 12 January/u)).toBeVisible();
  expect([window.location.pathname, window.location.hash]).toEqual(["/booking", "#" + TOKEN]);
  expect(document.querySelector("#main-content")).toHaveFocus();
  expect(document.title).toContain("Your booking");
  // Nothing else on the page picks up the link.
  const head = [...document.head.children].map((entry) => entry.outerHTML).join("");
  expect(head).not.toContain(TOKEN);
  expect(JSON.stringify(Object.values(sessionStorage))).not.toContain(TOKEN);
  expect(complaints()).toEqual([]);
});
