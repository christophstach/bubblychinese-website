import type { CalendarStatus } from "@bubblychinese/contracts";
import { go } from "@bubblychinese/portal-ui/navigation";
import { fireEvent, render, screen, waitFor } from "@solidjs/testing-library";
import { flush } from "solid-js";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { CalendarPanel } from "../src/components/CalendarPanel";

vi.mock("@bubblychinese/portal-ui/navigation", async (original) => ({
  ...(await original<object>()),
  go: vi.fn(),
}));

const NONE: CalendarStatus = {
  state: "none",
  account: null,
  calendarId: null,
  calendarName: null,
  calendars: null,
};
const CONNECTED: CalendarStatus = {
  ...NONE,
  state: "connected",
  account: "owner@example.test",
  calendars: [
    { id: "owner@example.test", name: "Private" },
    { id: "lessons", name: "Lessons" },
  ],
};
const CHOSEN: CalendarStatus = { ...CONNECTED, calendarId: "lessons", calendarName: "Lessons" };
const GOOGLE = "https://accounts.google.com/o/oauth2/v2/auth?state=x";

let status: CalendarStatus;
let answers: Record<string, () => Response>;
const sent: string[] = [];

beforeEach(() => {
  status = NONE;
  answers = {};
  sent.length = 0;
  vi.mocked(go).mockClear();
  history.replaceState(null, "", "/hours");
  vi.stubGlobal("fetch", (path: string, init?: RequestInit) => {
    const key = (init?.method ?? "GET") + " " + path;
    if (key === "GET /api/v1/admin/calendar") return Promise.resolve(Response.json(status));
    sent.push(key + " " + (typeof init?.body === "string" ? init.body : ""));
    return Promise.resolve(answers[key]?.() ?? new Response(null, { status: 503 }));
  });
});
afterEach(() => vi.unstubAllGlobals());

const press = (name: string) => {
  flush();
  fireEvent.click(screen.getByRole("button", { name }));
};

test("Ines goes to Google, and nowhere else, to connect", async () => {
  answers["POST /api/v1/admin/calendar/connect"] = () =>
    Response.json({ url: "https://elsewhere.example.test/" });
  render(() => <CalendarPanel />);
  await screen.findByRole("button", { name: "Connect Google Calendar" });
  press("Connect Google Calendar");
  expect(await screen.findByRole("alert")).toBeVisible();
  expect(go).not.toHaveBeenCalled();
  answers["POST /api/v1/admin/calendar/connect"] = () => Response.json({ url: GOOGLE });
  press("Connect Google Calendar");
  await waitFor(() => {
    expect(go).toHaveBeenCalledWith(GOOGLE);
  });
});

test("Ines chooses one of her calendars", async () => {
  status = CONNECTED;
  render(() => <CalendarPanel />);
  expect(await screen.findByText(/owner@example\.test/u)).toBeVisible();
  expect(screen.getByText(/Nobody can book/u)).toBeVisible();
  fireEvent.click(screen.getByRole("radio", { name: "Lessons" }));
  answers["PATCH /api/v1/admin/calendar"] = () => {
    status = CHOSEN;
    return Response.json(CHOSEN);
  };
  press("Use this calendar");
  expect(await screen.findByText("Saved.")).toBeVisible();
  expect(sent).toEqual(['PATCH /api/v1/admin/calendar {"calendarId":"lessons"}']);
  await waitFor(() => {
    expect(screen.queryByText(/Nobody can book/u)).toBeNull();
  });
  expect(screen.getByRole("radio", { name: "Lessons" })).toBeChecked();
  expect(screen.getByRole("button", { name: "Reconnect" })).toBeVisible();
});

test("the form asks for a choice and explains a refused change", async () => {
  status = CONNECTED;
  render(() => <CalendarPanel />);
  await screen.findByRole("radio", { name: "Private" });
  press("Use this calendar");
  expect(await screen.findByRole("alert")).toHaveTextContent("Choose a calendar first");
  expect(sent).toEqual([]);
  answers["PATCH /api/v1/admin/calendar"] = () => new Response(null, { status: 409 });
  fireEvent.click(screen.getByRole("radio", { name: "Private" }));
  press("Use this calendar");
  await waitFor(() => {
    expect(screen.getByRole("alert")).toHaveTextContent("lessons are coming up");
  });
});

test("a lost connection asks Ines to reconnect", async () => {
  status = { ...CHOSEN, state: "disconnected", calendars: null };
  answers["POST /api/v1/admin/calendar/connect"] = () => Response.json({ url: GOOGLE });
  render(() => <CalendarPanel />);
  expect(await screen.findByRole("alert")).toHaveTextContent("connection has ended");
  press("Reconnect");
  await waitFor(() => {
    expect(go).toHaveBeenCalledWith(GOOGLE);
  });
});

test("the calendar stays named while Google doesn't answer", async () => {
  status = { ...CHOSEN, calendars: null };
  render(() => <CalendarPanel />);
  expect(await screen.findByText("Lessons")).toBeVisible();
  expect(screen.getByText(/Google isn’t answering/u)).toBeVisible();
  expect(screen.queryByRole("radio")).toBeNull();
});

test.each([
  ["calendar_scopes", "every box"],
  ["calendar_in_use", "same Google account"],
  ["calendar_cancelled", "cancelled"],
  ["anything", "didn’t finish"],
])("coming back with %s is explained once", async (error, words) => {
  history.replaceState(null, "", "/hours?error=" + error);
  render(() => <CalendarPanel />);
  expect(await screen.findByRole("alert")).toHaveTextContent(words);
  expect(location.pathname + location.search).toBe("/hours");
});
