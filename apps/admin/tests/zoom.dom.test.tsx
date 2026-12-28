import type { ZoomLinkProblem, ZoomStatus } from "@bubblychinese/contracts";
import { render, screen, waitFor } from "@solidjs/testing-library";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { ZoomPanel } from "../src/components/ZoomPanel";
import {
  closeOffice,
  expectAccessible,
  json,
  openOffice,
  pick,
  press,
  requests,
  routes,
  sent,
  sentTo,
  status,
  type,
} from "./office";

vi.mock("@bubblychinese/portal/navigation", async (original) => ({
  ...(await original<object>()),
  go: vi.fn(),
}));

const ZOOM = "GET /api/v1/admin/zoom";
const LINK = "POST /api/v1/admin/zoom/link";
const UNLINK = "POST /api/v1/admin/zoom/unlink";
const CHOOSE = "PATCH /api/v1/admin/zoom";
const NONE: ZoomStatus = { state: "none", accountId: null, rooms: "shared" };
const LINKED: ZoomStatus = { state: "connected", accountId: "acc-1", rooms: "shared" };
const OWN: ZoomStatus = { ...LINKED, rooms: "own" };
const SHARED_CHOICE = /One shared link/u;
const OWN_CHOICE = /Own room for each booking/u;
const SAVE = "Use this kind of link";

beforeEach(openOffice);
afterEach(closeOffice);

const show = (zoom: ZoomStatus) => {
  routes.set(ZOOM, json(zoom));
  return render(() => <ZoomPanel />);
};
const fillIn = async () => {
  await screen.findByLabelText("Account ID");
  type("Account ID", " acc-1 ");
  type("Client ID", "client-1");
  type("Client secret", "secret-1");
};

test("Ines links her account and the shared link stays chosen", async () => {
  const { container } = show(NONE);
  expect(await screen.findByText(/All bookings use the shared link/u)).toBeVisible();
  expect(screen.queryByRole("radio")).toBeNull();
  expect(screen.getByLabelText("Client secret")).toHaveAttribute("type", "password");
  await expectAccessible(container);
  await press("Link Zoom");
  expect(await screen.findByRole("alert")).toHaveTextContent("Enter all three values");
  expect(sentTo(LINK)).toHaveLength(0);

  await fillIn();
  routes.set(LINK, json({ problem: null, zoom: LINKED }));
  await press("Link Zoom");
  expect(await screen.findByText("Zoom is linked.")).toBeVisible();
  expect(sent(LINK).body).toEqual({
    accountId: "acc-1",
    clientId: "client-1",
    clientSecret: "secret-1",
  });
  expect(screen.getByText("Linked with Zoom account acc-1.")).toBeVisible();
  expect(screen.queryByLabelText("Client secret")).toBeNull();
  expect(screen.getByRole("radio", { name: SHARED_CHOICE })).toBeChecked();
  expect(screen.getByRole("heading", { name: "Zoom" })).toHaveFocus();
  await expectAccessible(container);
});

test.each<[ZoomLinkProblem, string]>([
  ["credentials", "Zoom refused these values"],
  ["create-permission", "meeting:write:meeting:admin"],
  ["delete-permission", "meeting:delete:meeting:admin"],
  ["passcode", "Embed passcode in invite link for one-click join"],
  ["room", "didn’t accept the test room"],
])("the problem %s is explained and the entries stay", async (problem, words) => {
  show(NONE);
  await fillIn();
  routes.set(LINK, json({ problem, zoom: NONE }));
  await press("Link Zoom");
  expect(await screen.findByRole("alert")).toHaveTextContent(words);
  expect(screen.getByLabelText("Client secret")).toHaveValue("secret-1");
});

test("own rooms are only chosen after Ines has read who gets a new invitation", async () => {
  const { container } = show(LINKED);
  await pick(OWN_CHOICE);
  await press(SAVE);
  const box = await screen.findByRole("group", { name: "Give every booking its own room?" });
  expect(box).toHaveTextContent("Google sends an updated invitation");
  expect(box).toHaveFocus();
  expect(sentTo(CHOOSE)).toHaveLength(0);
  await expectAccessible(container);

  await press("Go back");
  expect(screen.getByRole("button", { name: SAVE })).toHaveFocus();
  await press(SAVE);
  // Another choice takes the question away.
  await pick(SHARED_CHOICE);
  expect(screen.queryByRole("button", { name: "Use own rooms" })).toBeNull();
  await pick(OWN_CHOICE);
  await press(SAVE);
  routes.set(CHOOSE, json(OWN));
  await press("Use own rooms");
  expect(await screen.findByText(/Bookings ahead get their own rooms/u)).toBeVisible();
  expect(sentTo(CHOOSE).map(({ body }) => body)).toEqual([{ rooms: "own" }]);
  expect(screen.getByRole("radio", { name: OWN_CHOICE })).toBeChecked();
});

test("going back to the shared link needs no question", async () => {
  show(OWN);
  await pick(SHARED_CHOICE);
  routes.set(CHOOSE, json(LINKED));
  await press(SAVE);
  expect(await screen.findByText("Saved. New bookings use the shared link.")).toBeVisible();
  expect(sent(CHOOSE).body).toEqual({ rooms: "shared" });
});

test("own rooms are refused without a working account", async () => {
  show(LINKED);
  await pick(OWN_CHOICE);
  await press(SAVE);
  routes.set(CHOOSE, status(409));
  routes.set(ZOOM, json({ ...LINKED, state: "disconnected" }));
  await press("Use own rooms");
  expect(await screen.findByText(/Link Zoom first/u)).toBeVisible();
  expect(await screen.findByLabelText("Client secret")).toBeVisible();
});

test("Ines unlinks Zoom after a question", async () => {
  const { container } = show(OWN);
  await press("Unlink Zoom");
  const box = await screen.findByRole("group", { name: "Unlink Zoom?" });
  expect(box).toHaveTextContent("Bookings with a room of their own keep it");
  expect(box).toHaveFocus();
  await expectAccessible(container);
  await press("Go back");
  expect(screen.getByRole("button", { name: "Unlink Zoom" })).toHaveFocus();
  expect(sentTo(UNLINK)).toHaveLength(0);
  await press("Unlink Zoom");
  routes.set(UNLINK, json(NONE));
  await press("Unlink");
  expect(await screen.findByText(/Zoom is unlinked/u)).toBeVisible();
  expect(sentTo(UNLINK)).toHaveLength(1);
  expect(screen.getByLabelText("Account ID")).toBeVisible();
});

test("a broken link says whether bookings stop, and offers both ways out", async () => {
  const { container } = show({ ...OWN, state: "disconnected" });
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Zoom has refused the access to account acc-1. Link it again. Until then, or until you choose the shared link, nobody can book.",
  );
  await expectAccessible(container);
  await pick(SHARED_CHOICE);
  routes.set(CHOOSE, json({ ...LINKED, state: "disconnected" }));
  await press(SAVE);
  await waitFor(() => {
    expect(screen.getByRole("alert")).not.toHaveTextContent("nobody can book");
  });
  await fillIn();
  routes.set(LINK, json({ problem: null, zoom: LINKED }));
  await press("Link Zoom");
  expect(await screen.findByText("Linked with Zoom account acc-1.")).toBeVisible();
  expect(screen.queryByRole("alert")).toBeNull();
});

test("the panel offers to try again when it can't load", async () => {
  routes.set(ZOOM, status(503));
  render(() => <ZoomPanel />);
  expect(await screen.findByRole("alert")).toHaveTextContent(/couldn’t load/u);
  expect(requests).toHaveLength(1);
});
