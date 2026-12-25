import { SignedInPage } from "@bubblychinese/portal-ui";
import { go, visit } from "@bubblychinese/portal-ui/navigation";
import { fireEvent, render, screen, waitFor } from "@solidjs/testing-library";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { NewStudent } from "../src/components/NewStudent";
import { StudentDetail } from "../src/components/StudentDetail";
import { StudentList } from "../src/components/StudentList";

vi.mock("@bubblychinese/portal-ui/navigation", async (original) => ({
  ...(await original<object>()),
  go: vi.fn(),
  visit: vi.fn(),
}));

const routes = new Map<string, () => Response>();
const requests: { route: string; body: unknown; key: string | null }[] = [];
const json = (body: unknown) => () => Response.json(body);
const status = (code: number) => () => new Response(null, { status: code });
const sent = (route: string) => requests.filter((request) => request.route === route);
const type = (label: string, value: string) =>
  fireEvent.input(screen.getByLabelText(label), { target: { value } });
const press = async (name: string) => fireEvent.click(await screen.findByRole("button", { name }));

const STUDENT = "/api/v1/admin/students/s-tom";
const LINK = "https://members.example.test/activate#one-time-token";
const tom = {
  id: "s-tom",
  name: "Tom Li",
  email: "tom@example.test",
  status: "pending",
  enforceCredits: true,
};
const invitation = {
  id: "i-1",
  version: 1,
  email: "tom@example.test",
  expiresAt: Date.UTC(2027, 0, 5),
  state: "open",
  delivery: "queued",
  contactIds: [],
};
const me = { userId: "ines", portal: "admin", roles: ["admin"], studentId: null };

beforeEach(() => {
  routes.clear();
  requests.length = 0;
  vi.mocked(go).mockClear();
  vi.mocked(visit).mockClear();
  routes.set("GET /api/v1/me", json(me));
  routes.set("GET " + STUDENT, json(tom));
  routes.set("GET " + STUDENT + "/invitations", json([]));
  routes.set("GET " + STUDENT + "/packages", json([]));
  const free = { state: "free", lesson: null };
  routes.set("POST /api/v1/admin/introductions", json({ call: free, trial: free, matches: [] }));
  routes.set("GET /api/v1/admin/lessons", json({ items: [], more: false }));
  routes.set(
    "GET /api/v1/admin/academy",
    json({ timezone: "Asia/Taipei", wise: "", paypal: "", bank: "" }),
  );
  vi.stubGlobal("fetch", (path: string, init?: RequestInit) => {
    const route = (init?.method ?? "GET") + " " + path;
    requests.push({
      route,
      body: typeof init?.body === "string" ? JSON.parse(init.body) : undefined,
      key: new Headers(init?.headers).get("idempotency-key"),
    });
    const answer = routes.get(route) ?? routes.get(route.replace(/\?.*$/u, ""));
    return Promise.resolve(answer?.() ?? new Response(null, { status: 500 }));
  });
});
afterEach(() => vi.unstubAllGlobals());

function clipboard(writeText: (text: string) => Promise<void>) {
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
}
const Detail = () => (
  <SignedInPage portal="admin" title="Student" path="/students">
    {() => <StudentDetail id="s-tom" />}
  </SignedInPage>
);

test("the list shows every student and loads the next page", async () => {
  const page = { items: [{ id: "a", name: "Ana", status: "active" }], total: 2, next: "[1]" };
  routes.set("GET /api/v1/admin/students", json(page));
  routes.set(
    "GET /api/v1/admin/students?cursor=%5B1%5D",
    json({ items: [{ id: "b", name: "Bo", status: "suspended" }], total: 2, next: null }),
  );
  render(() => <StudentList />);
  expect(await screen.findByRole("link", { name: "Ana" })).toHaveAttribute("href", "/students/a");
  await press("Show more");
  expect(await screen.findByRole("link", { name: "Bo" })).toBeVisible();
  expect(screen.getByText("Suspended")).toBeVisible();
  expect(screen.queryByRole("button", { name: "Show more" })).toBeNull();
});

test("a returning tab without a connection keeps Ines's page as it is", async () => {
  render(() => (
    <SignedInPage portal="admin" title="Add a student" path="/students/new">
      {() => <NewStudent />}
    </SignedInPage>
  ));
  const name = await screen.findByLabelText("Name");
  type("Name", "Tom Li");
  routes.set("GET /api/v1/me", status(503));
  fireEvent(window, new Event("focus"));
  await new Promise((resolve) => {
    setTimeout(resolve, 30);
  });
  expect(screen.getByLabelText("Name")).toBe(name);
  routes.set("GET /api/v1/me", status(401));
  fireEvent(window, new Event("focus"));
  await waitFor(() => {
    expect(screen.queryByLabelText("Name")).toBeNull();
  });
  expect(go).toHaveBeenCalledWith("/login");
});

test("an empty academy says what to do first", async () => {
  routes.set("GET /api/v1/admin/students", json({ items: [], total: 0, next: null }));
  render(() => <StudentList />);
  expect(await screen.findByText(/No students yet/u)).toBeVisible();
});

test("a repeated try adds a student once", async () => {
  routes.set("POST /api/v1/admin/students", status(503));
  render(() => <NewStudent />);
  type("Name", " Tom Li ");
  type("Email", "tom@example.test");
  await press("Add student");
  expect(await screen.findByRole("alert")).toBeVisible();
  routes.set("POST /api/v1/admin/students", json(tom));
  await press("Add student");
  await waitFor(() => {
    expect(visit).toHaveBeenCalledWith("/students/s-tom");
  });
  const [first, second] = sent("POST /api/v1/admin/students");
  expect(second?.body).toEqual({ name: "Tom Li", email: "tom@example.test" });
  expect(second?.key).toBe(first?.key);
});

test("Ines creates an invitation link, copies it, and keeps it after switching apps", async () => {
  const copied: string[] = [];
  clipboard((text) => {
    copied.push(text);
    return Promise.resolve();
  });
  routes.set("POST " + STUDENT + "/invitations", () => {
    routes.set("GET " + STUDENT + "/invitations", json([invitation]));
    return Response.json({ ...invitation, link: LINK });
  });
  render(() => <Detail />);
  expect(await screen.findByLabelText("Email for signing in")).toHaveValue("tom@example.test");
  await press("Create invitation link");
  expect(await screen.findByLabelText("Invitation link for tom@example.test")).toHaveValue(LINK);
  await press("Copy link");
  expect(await screen.findByText(/^Copied/u)).toBeVisible();
  expect(copied).toEqual([LINK]);
  const checks = sent("GET /api/v1/me").length;
  fireEvent(window, new Event("focus"));
  await waitFor(() => {
    expect(sent("GET /api/v1/me").length).toBeGreaterThan(checks);
  });
  expect(screen.getByLabelText("Invitation link for tom@example.test")).toHaveValue(LINK);
  routes.set("GET /api/v1/me", status(401));
  fireEvent(window, new Event("focus"));
  await waitFor(() => {
    expect(screen.queryByLabelText("Invitation link for tom@example.test")).toBeNull();
  });
});

test("a blocked clipboard still lets Ines copy by hand", async () => {
  clipboard(() => Promise.reject(new Error("blocked")));
  routes.set("GET " + STUDENT, json({ ...tom, status: "active" }));
  const link = "https://members.example.test/reset#one-time-token";
  routes.set("POST " + STUDENT + "/reset-link", json({ link, expiresAt: Date.UTC(2027, 0, 5) }));
  render(() => <Detail />);
  await press("Create reset link");
  expect(await screen.findByLabelText("Password reset link")).toHaveValue(link);
  await press("Copy link");
  expect(await screen.findByText(/blocked copying/u)).toBeVisible();
});

test("an earlier link is not shown again but can be replaced or cancelled", async () => {
  routes.set(
    "GET " + STUDENT + "/invitations",
    json([
      { ...invitation, delivery: "failed" },
      { ...invitation, id: "i-0", state: "revoked", delivery: "cancelled" },
    ]),
  );
  routes.set("POST /api/v1/admin/invitations/i-1/revoke", () => {
    routes.set("GET " + STUDENT + "/invitations", json([]));
    return new Response(null, { status: 204 });
  });
  render(() => <Detail />);
  expect(await screen.findByText(/can’t be shown again/u)).toBeVisible();
  expect(screen.getByText(/couldn’t be delivered/u)).toBeVisible();
  expect(screen.queryByLabelText(/Invitation link/u)).toBeNull();
  await press("Cancel invitation");
  expect(await screen.findByRole("button", { name: "Create invitation link" })).toBeVisible();
});

test("a student who only uses Google has no password to reset", async () => {
  routes.set("GET " + STUDENT, json({ ...tom, status: "active" }));
  routes.set("POST " + STUDENT + "/reset-link", status(409));
  render(() => <Detail />);
  await press("Create reset link");
  expect(await screen.findByRole("alert")).toHaveTextContent(/signs in with Google/u);
  expect(screen.queryByRole("button", { name: "Create invitation link" })).toBeNull();
});

test("suspending needs a reason and can be undone", async () => {
  routes.set("PATCH " + STUDENT, () => {
    routes.set("GET " + STUDENT, json({ ...tom, status: "suspended" }));
    return Response.json({ ...tom, status: "suspended" });
  });
  render(() => <Detail />);
  await press("Suspend access…");
  await press("Suspend access");
  expect(await screen.findByText("Write a short reason.")).toBeVisible();
  expect(sent("PATCH " + STUDENT)).toEqual([]);
  type("Reason, for your records", "Paused lessons");
  await press("Suspend access");
  expect(await screen.findByRole("button", { name: "Restore access" })).toBeVisible();
  expect(sent("PATCH " + STUDENT)[0]?.body).toEqual({ suspended: true, reason: "Paused lessons" });
  expect(screen.queryByRole("button", { name: "Create invitation link" })).toBeNull();
});

test("corrected details are saved", async () => {
  routes.set("PATCH " + STUDENT, json(tom));
  render(() => <Detail />);
  await screen.findByRole("button", { name: "Save details" });
  type("Name", "Tom Lee");
  await press("Save details");
  expect(await screen.findByText("Saved.")).toBeVisible();
  expect(sent("PATCH " + STUDENT)[0]?.body).toMatchObject({
    name: "Tom Lee",
    email: "tom@example.test",
  });
});

test("a session without access shows nothing and opens the sign-in page", async () => {
  routes.set("GET /api/v1/me", status(401));
  render(() => <Detail />);
  await waitFor(() => {
    expect(go).toHaveBeenCalledWith("/login");
  });
  expect(sent("GET " + STUDENT)).toEqual([]);
  expect(screen.queryByText("Tom Li")).toBeNull();
});

test("deleting a student asks first and returns to the list", async () => {
  routes.set("POST " + STUDENT + "/delete", status(503));
  render(() => <Detail />);
  await press("Delete student…");
  expect(await screen.findByText(/This deletes Tom Li/u)).toHaveTextContent(
    /orders, payments, packages and lessons for good/u,
  );
  expect(sent("POST " + STUDENT + "/delete")).toEqual([]);
  await press("Delete for good");
  expect(await screen.findByRole("alert")).toHaveTextContent(/Google Calendar is connected/u);
  expect(visit).not.toHaveBeenCalled();
  routes.set("POST " + STUDENT + "/delete", status(204));
  await press("Delete for good");
  await waitFor(() => {
    expect(visit).toHaveBeenCalledWith("/students");
  });
  const [first, second] = sent("POST " + STUDENT + "/delete");
  expect(second?.key).toBe(first?.key);
});

test("a student whose calendar is still changing stays, and the page says why", async () => {
  routes.set("POST " + STUDENT + "/delete", status(409));
  render(() => <Detail />);
  await press("Delete student…");
  await press("Delete for good");
  expect(await screen.findByRole("alert")).toHaveTextContent(/still changing in Google/u);
  expect(visit).not.toHaveBeenCalled();
  await press("Keep student");
  expect(await screen.findByRole("button", { name: "Delete student…" })).toBeVisible();
  expect(screen.queryByRole("alert")).toBeNull();
});
