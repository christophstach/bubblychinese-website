import type { BookingRules } from "@bubblychinese/contracts";
import { fireEvent, render, screen, waitFor, within } from "@solidjs/testing-library";
import { flush } from "solid-js";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { HoursForm } from "../src/components/HoursForm";

const rules: BookingRules = {
  weekly: [[], [], [], [], [], [{ from: "20:00", to: "24:00" }], []],
  exceptions: [],
  noticeHours: 24,
  weeksAhead: 16,
  cutoffHours: 24,
  zoomUrl: "",
};
const saved: unknown[] = [];
let answer: () => Response;

beforeEach(() => {
  saved.length = 0;
  answer = () => new Response(null, { status: 503 });
  vi.stubGlobal("fetch", (path: string, init?: RequestInit) => {
    if (path !== "/api/v1/admin/hours") return Promise.resolve(new Response(null, { status: 404 }));
    if (init?.method !== "PATCH") return Promise.resolve(Response.json(rules));
    saved.push(JSON.parse(typeof init.body === "string" ? init.body : ""));
    return Promise.resolve(answer());
  });
});
afterEach(() => vi.unstubAllGlobals());

const group = (name: string) => within(screen.getByRole("group", { name }));
const fill = (input: HTMLElement | undefined, value: string) => {
  if (!input) throw new Error("No such input");
  fireEvent.input(input, { target: { value } });
  // A browser applies each change before the next event. Here that takes a push.
  flush();
};
// Solid shows new rows a moment after the click.
const rows = (label: string, count: number) =>
  waitFor(() => {
    const found = group("Monday").getAllByLabelText(label);
    expect(found).toHaveLength(count);
    return found;
  });
const save = () => {
  flush();
  fireEvent.click(screen.getByRole("button", { name: "Save hours and rules" }));
};

test("Ines sets two ranges and a day off, and a failed save keeps them", async () => {
  render(() => <HoursForm />);
  const monday = await screen.findByRole("group", { name: "Monday" });
  const add = within(monday).getByRole("button", { name: /Add hours/u });
  fireEvent.click(add);
  fireEvent.click(add);
  const from = await rows("From", 2);
  const to = await rows("Until", 2);
  fill(from[0], "10:00");
  fill(to[0], "12:00");
  fill(from[1], "18:00");
  fill(to[1], "00:00");
  fireEvent.click(screen.getByRole("button", { name: "Add a day" }));
  fill(await screen.findByLabelText("Date"), "2027-02-08");
  fill(screen.getByLabelText("Zoom link"), "https://zoom.example.test/j/1");
  fill(screen.getByLabelText("Hours of notice"), "12");
  save();
  expect(await screen.findByRole("alert")).toBeVisible();

  expect(group("Monday").getAllByLabelText("Until")[1]).toHaveValue("00:00");
  expect(screen.getByLabelText("Date")).toHaveValue("2027-02-08");
  expect(screen.getByLabelText("Hours of notice")).toHaveValue("12");
  answer = () => Response.json(rules);
  save();
  expect(await screen.findByText("Saved.")).toBeVisible();
  const [first, second] = saved;
  expect(second).toEqual(first);
  expect(first).toEqual({
    ...rules,
    weekly: [
      [
        { from: "10:00", to: "12:00" },
        { from: "18:00", to: "24:00" },
      ],
      [],
      [],
      [],
      [],
      [{ from: "20:00", to: "24:00" }],
      [],
    ],
    exceptions: [{ day: "2027-02-08", hours: [] }],
    noticeHours: 12,
    zoomUrl: "https://zoom.example.test/j/1",
  });
});

test("removing hours and special days takes the right ones", async () => {
  answer = () => Response.json(rules);
  render(() => <HoursForm />);
  const monday = await screen.findByRole("group", { name: "Monday" });
  const add = within(monday).getByRole("button", { name: /Add hours/u });
  fireEvent.click(add);
  fireEvent.click(add);
  fill((await rows("From", 2))[1], "14:00");
  fill((await rows("Until", 2))[1], "15:00");
  fireEvent.click(within(monday).getByRole("button", { name: "Remove Monday hours 1" }));
  fireEvent.click(screen.getByRole("button", { name: "Add a day" }));
  fireEvent.click(screen.getByRole("button", { name: "Add a day" }));
  await waitFor(() => {
    expect(screen.getAllByLabelText("Date")).toHaveLength(2);
  });
  fill(screen.getAllByLabelText("Date")[1], "2027-03-01");
  fireEvent.click(screen.getByRole("button", { name: "Remove special day 1" }));
  save();
  expect(await screen.findByText("Saved.")).toBeVisible();
  expect(saved[0]).toMatchObject({
    weekly: [
      [{ from: "14:00", to: "15:00" }],
      [],
      [],
      [],
      [],
      [{ from: "20:00", to: "24:00" }],
      [],
    ],
    exceptions: [{ day: "2027-03-01", hours: [] }],
  });
});

const remove = (name: string | RegExp) => {
  const button = screen.getByRole("button", { name });
  button.focus();
  fireEvent.click(button);
  flush();
};
test("removing hours or a special day moves the focus to what is next", async () => {
  render(() => <HoursForm />);
  const monday = await screen.findByRole("group", { name: "Monday" });
  const add = within(monday).getByRole("button", { name: /Add hours/u });
  fireEvent.click(add);
  fireEvent.click(add);
  await rows("From", 2);
  remove("Remove Monday hours 1");
  expect(group("Monday").getByLabelText("From")).toHaveFocus();
  remove("Remove Monday hours 1");
  expect(add).toHaveFocus();
  const addDay = screen.getByRole("button", { name: "Add a day" });
  fireEvent.click(addDay);
  fireEvent.click(addDay);
  flush();
  remove("Remove special day 2");
  expect(screen.getByLabelText("Date")).toHaveFocus();
  remove("Remove special day 1");
  expect(addDay).toHaveFocus();
});

test("what was typed stays with its row when another one is removed", async () => {
  render(() => <HoursForm />);
  const monday = await screen.findByRole("group", { name: "Monday" });
  const add = within(monday).getByRole("button", { name: /Add hours/u });
  fireEvent.click(add);
  fireEvent.click(add);
  await rows("From", 2);
  const second = within(monday).getAllByLabelText("From")[1];
  if (!second) throw new Error("There is no second row");
  fireEvent.input(second, { target: { value: "15:00" } });
  flush();
  remove("Remove Monday hours 1");
  expect(within(monday).getAllByLabelText("From")).toHaveLength(1);
  expect(within(monday).getByLabelText("From")).toHaveValue("15:00");
});
