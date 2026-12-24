import { expect, test } from "vitest";
import { startPage } from "./startPage";
import { booking, json, requests, routes, SHOW, TOKEN, useVisits } from "./visits";

useVisits();

test("the page behind the private link hydrates with the link in the address", async () => {
  routes.set(SHOW, json(booking({ kind: "trial" })));
  const { screen, complaints } = await startPage("/booking#" + TOKEN);
  expect(await screen.findByText(/^Booked/u)).toBeVisible();
  expect(requests.find(({ route }) => route === SHOW)?.body).toEqual({ token: TOKEN });
  expect(window.location.hash).toBe("#" + TOKEN);
  expect(complaints()).toEqual([]);
});
