import { SignedInPage } from "@bubblychinese/ui/portal";
import { go, visit } from "@bubblychinese/portal/navigation";
import { fireEvent, render, screen, waitFor } from "@solidjs/testing-library";
import { flush } from "solid-js";
import { afterEach, beforeEach, expect, onTestFinished, test, vi } from "vitest";
import { NewStudent } from "../src/components/NewStudent";
import { StudentDetail } from "../src/components/StudentDetail";
import { StudentList } from "../src/components/StudentList";

vi.mock("@bubblychinese/portal/navigation", async (original) => ({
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
};
const invitation = {
  id: "i-1",
  version: 1,
  email: "tom@example.test",
  expiresAt: Date.UTC(2027, 0, 5),
  state: "open",
  delivery: "queued",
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

// Answers a sent invitation with its link, and the history with what became of the email.
function inviting(delivery: string) {
  routes.set("POST " + STUDENT + "/invitations", () => {
    routes.set("GET " + STUDENT + "/invitations", json([{ ...invitation, delivery }]));
    return Response.json({ ...invitation, link: LINK });
  });
}
const linkField = () => screen.findByLabelText("Invitation link for tom@example.test");
const HINT = "If the email doesn’t arrive, copy this link and send it to the student.";

test("Ines sends an invitation, sees that the email is on its way, and can still copy the link", async () => {
  const copied: string[] = [];
  clipboard((text) => {
    copied.push(text);
    return Promise.resolve();
  });
  inviting("queued");
  render(() => <Detail />);
  expect(await screen.findByLabelText("Email for signing in")).toHaveValue("tom@example.test");
  expect(screen.getByText("We email the student a link to set up their account.")).toBeVisible();
  await press("Send invitation");
  const field = await linkField();
  expect(field).toHaveValue(LINK);
  const state = screen.getByText("The email is on its way.");
  expect(state).toBeVisible();
  expect(state).toHaveAttribute("aria-live", "polite");
  expect(state.compareDocumentPosition(field)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  expect(screen.getByText(HINT)).toBeVisible();
  expect(document.body).not.toHaveTextContent(/WhatsApp|send it yourself/u);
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

test("a sent email is reported, and the link stays as a fallback", async () => {
  inviting("sent");
  render(() => <Detail />);
  await press("Send invitation");
  expect(await screen.findByText("The email was sent.")).toBeVisible();
  expect(await linkField()).toHaveValue(LINK);
  expect(screen.getByText(HINT)).toBeVisible();
});

test("a failed email points to the link below", async () => {
  inviting("failed");
  render(() => <Detail />);
  await press("Send invitation");
  const state = await screen.findByText(
    "The email couldn’t be sent. Copy this link and send it to the student.",
  );
  expect(state.compareDocumentPosition(await linkField())).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  expect(screen.queryByText(HINT)).toBeNull();
});

const HISTORY = "GET " + STUDENT + "/invitations";
const reads = () => sent(HISTORY).length;
const nowSent = () => {
  routes.set(HISTORY, json([{ ...invitation, delivery: "sent" }]));
};
// Ten seconds at a time, so that each answer arrives before the next look is due.
const passes = async (seconds: number) => {
  for (let passed = 0; passed < seconds; passed += 10) {
    // oxlint-disable-next-line no-await-in-loop -- the clock moves between looks
    await vi.advanceTimersByTimeAsync(10_000);
    flush();
  }
};
// Sends an invitation whose email then waits, with a clock that the test can move on.
async function waitingForEmail() {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  onTestFinished(() => {
    vi.useRealTimers();
  });
  inviting("queued");
  const page = render(() => <Detail />);
  await press("Send invitation");
  await linkField();
  return page;
}

test("the status changes to sent by itself, and then the page stops asking", async () => {
  await waitingForEmail();
  const before = reads();
  nowSent();
  await passes(10);
  expect(await screen.findByText("The email was sent.")).toBeVisible();
  expect(screen.queryByText("The email is on its way.")).toBeNull();
  expect(await linkField()).toHaveValue(LINK);
  expect(reads()).toBe(before + 1);
  await passes(60);
  expect(reads()).toBe(before + 1);
});

test("an email that stays on its way is asked about for three minutes", async () => {
  await waitingForEmail();
  const before = reads();
  await passes(170);
  expect(reads() - before).toBeGreaterThanOrEqual(15);
  await passes(30);
  const last = reads();
  expect(last - before).toBeLessThanOrEqual(18);
  await passes(60);
  expect(reads()).toBe(last);
  expect(screen.getByText("The email is on its way.")).toBeVisible();
});

test("a look that fails changes nothing, and the next one still comes", async () => {
  await waitingForEmail();
  const before = reads();
  routes.set(HISTORY, status(503));
  await passes(10);
  expect(reads()).toBe(before + 1);
  expect(screen.getByText("The email is on its way.")).toBeVisible();
  expect(await linkField()).toHaveValue(LINK);
  expect(screen.queryByRole("alert")).toBeNull();
  nowSent();
  await passes(10);
  expect(await screen.findByText("The email was sent.")).toBeVisible();
});

test("a returning tab asks again about an email that still waits", async () => {
  await waitingForEmail();
  await passes(200);
  routes.set(HISTORY, json([{ ...invitation, delivery: "failed" }]));
  fireEvent(window, new Event("focus"));
  expect(await screen.findByText(/^The email couldn’t be sent\./u)).toBeVisible();
  expect(screen.queryByText("The email is on its way.")).toBeNull();
  const last = reads();
  fireEvent(window, new Event("focus"));
  await passes(20);
  expect(reads()).toBe(last);
});

test("once the student has activated, the page offers no new invitation", async () => {
  await waitingForEmail();
  routes.set(HISTORY, json([{ ...invitation, state: "accepted" }]));
  // The first look at the student fails, so the page still shows the old status.
  routes.set("GET " + STUDENT, status(503));
  await passes(10);
  expect(await screen.findByText("The student has set up their account.")).toBeVisible();
  expect(screen.queryByRole("button", { name: "Send invitation" })).toBeNull();
});

test("once the student has activated, the page shows them as active", async () => {
  await waitingForEmail();
  routes.set(HISTORY, json([{ ...invitation, state: "accepted" }]));
  routes.set("GET " + STUDENT, json({ ...tom, status: "active" }));
  await passes(10);
  expect(await screen.findByRole("button", { name: "Create reset link" })).toBeVisible();
  expect(screen.queryByRole("heading", { name: "Invitation" })).toBeNull();
});

test("leaving the page ends the looks at the email", async () => {
  const { unmount } = await waitingForEmail();
  const before = reads();
  await passes(20);
  expect(reads()).toBeGreaterThan(before);
  unmount();
  const last = reads();
  await passes(60);
  expect(reads()).toBe(last);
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
  expect(
    screen.getByText(
      "The email couldn’t be sent. Send a new invitation to get a link you can copy.",
    ),
  ).toBeVisible();
  expect(
    screen.getByText(/If it got lost, send a new invitation, and the old link stops working\./u),
  ).toBeVisible();
  expect(screen.getByRole("button", { name: "Send a new invitation" })).toBeVisible();
  expect(screen.queryByLabelText(/Invitation link/u)).toBeNull();
  await press("Cancel invitation");
  expect(await screen.findByRole("button", { name: "Send invitation" })).toBeVisible();
});

test("a student who only uses Google has no password to reset", async () => {
  routes.set("GET " + STUDENT, json({ ...tom, status: "active" }));
  routes.set("POST " + STUDENT + "/reset-link", status(409));
  render(() => <Detail />);
  await press("Create reset link");
  expect(await screen.findByRole("alert")).toHaveTextContent(/signs in with Google/u);
  expect(screen.queryByRole("button", { name: "Send invitation" })).toBeNull();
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
  expect(screen.queryByRole("button", { name: "Send invitation" })).toBeNull();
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
