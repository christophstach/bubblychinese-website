import { MIN_FILL_MS } from "@bubblychinese/contracts/constants";
import {
  Activation,
  RecoverForm,
  ResetForm,
  Settings,
  SignedInPage,
  SignInForm,
} from "@bubblychinese/ui/portal";
import { ProfileView } from "../src/components/ProfileView";
import { FORM_CHECK_FIELD } from "@bubblychinese/ui";
import { go } from "@bubblychinese/portal/navigation";
import { fireEvent, render, screen, waitFor } from "@solidjs/testing-library";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { MyPackages } from "../src/components/MyPackages";

vi.mock("@bubblychinese/portal/navigation", async (original) => ({
  ...(await original<object>()),
  go: vi.fn(),
}));

type Answer = Response | Promise<Response>;
const routes = new Map<string, () => Answer>();
const requests: { route: string; body: unknown }[] = [];
const json =
  (body: unknown, status = 200) =>
  () =>
    Response.json(body, { status });
const status = (code: number) => () => new Response(null, { status: code });
const bodiesOf = (route: string) =>
  requests.filter((request) => request.route === route).map((request) => request.body);

// An answer that arrives only when the test says so.
function held() {
  const resolvers: ((response: Response) => void)[] = [];
  const promise = new Promise<Response>((settle) => {
    resolvers.push(settle);
  });
  return {
    promise,
    resolve: (response: Response) => {
      for (const settle of resolvers) settle(response);
    },
  };
}

const me = {
  userId: "u",
  portal: "members",
  roles: ["member"],
  studentId: "s",
};
const profile = { id: "s", name: "Mei Chen", email: "mei@example.test" };

beforeEach(() => {
  routes.clear();
  requests.length = 0;
  vi.mocked(go).mockClear();
  history.replaceState(null, "", "/");
  vi.stubGlobal("fetch", (path: string, init?: RequestInit) => {
    const route = (init?.method ?? "GET") + " " + path;
    requests.push({
      route,
      body: typeof init?.body === "string" ? JSON.parse(init.body) : undefined,
    });
    return Promise.resolve(routes.get(route)?.() ?? new Response(null, { status: 500 }));
  });
});
afterEach(() => vi.unstubAllGlobals());

const type = (label: string, value: string) =>
  fireEvent.input(screen.getByLabelText(label), { target: { value } });
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const Home = () => (
  <SignedInPage portal="members" title="Profile" path="/">
    {() => <ProfileView />}
  </SignedInPage>
);

test("a wrong password keeps the address and explains what to do", async () => {
  routes.set("POST /api/auth/sign-in/email", status(401));
  render(() => <SignInForm portal="members" />);
  type("Email", "mei@example.test");
  type("Password", "wrong password");
  press("Sign in");
  expect(await screen.findByRole("alert")).toHaveTextContent(/don’t match/u);
  expect(screen.getByLabelText("Email")).toHaveValue("mei@example.test");
  expect(go).not.toHaveBeenCalled();
  routes.set("POST /api/auth/sign-in/email", status(204));
  press("Sign in");
  await waitFor(() => {
    expect(go).toHaveBeenCalledWith("/");
  });
});

test("one press sends one sign-in", async () => {
  const { promise, resolve: finish } = held();
  routes.set("POST /api/auth/sign-in/email", () => promise);
  render(() => <SignInForm portal="members" />);
  type("Email", "mei@example.test");
  type("Password", "correct horse battery");
  press("Sign in");
  const busy = await screen.findByRole("button", { name: "Signing in…" });
  fireEvent.click(busy);
  finish(new Response(null, { status: 204 }));
  await waitFor(() => {
    expect(go).toHaveBeenCalledOnce();
  });
  expect(bodiesOf("POST /api/auth/sign-in/email")).toHaveLength(1);
});

test("a failed trip to Google is explained once and leaves the address bar", async () => {
  history.replaceState(null, "", "/login?error=no_access&error_description=x");
  render(() => <SignInForm portal="members" />);
  expect(await screen.findByRole("alert")).toHaveTextContent(/doesn’t have access/u);
  expect(location.search).toBe("");
});

test("activation waits for confirmation and removes the token from the address", async () => {
  history.replaceState(null, "", "/activate#secret-token");
  routes.set(
    "POST /api/v1/invitations/exchange",
    json({ email: "tom@example.test", expiresAt: Date.now() + 600_000 }),
  );
  routes.set("POST /api/auth/enroll/password", status(204));
  routes.set("POST /api/auth/sign-in/email", status(204));
  render(() => <Activation portal="members" />);
  await screen.findByRole("button", { name: "Open my invitation" });
  expect(location.hash).toBe("");
  expect(requests).toEqual([]);
  press("Open my invitation");
  expect(await screen.findByText("tom@example.test")).toBeVisible();
  expect(bodiesOf("POST /api/v1/invitations/exchange")).toEqual([{ token: "secret-token" }]);
  type("Password", "too short");
  press("Create account");
  expect(
    await screen.findByText(/at least 12 characters/u, { selector: "[role=alert]" }),
  ).toBeVisible();
  expect(bodiesOf("POST /api/auth/enroll/password")).toEqual([]);
  type("Password", "correct horse battery");
  press("Create account");
  await waitFor(() => {
    expect(go).toHaveBeenCalledWith("/");
  });
  expect(bodiesOf("POST /api/auth/sign-in/email")).toEqual([
    { email: "tom@example.test", password: "correct horse battery" },
  ]);
});

test("an unusable link says how to get a new one", async () => {
  history.replaceState(null, "", "/activate#old");
  routes.set("POST /api/v1/invitations/exchange", status(404));
  render(() => <Activation portal="members" />);
  fireEvent.click(await screen.findByRole("button", { name: "Open my invitation" }));
  expect(await screen.findByRole("alert")).toHaveTextContent(/Ask Ines for a new one/u);
});

test("the wrong Google account can be corrected without a new link", async () => {
  history.replaceState(null, "", "/activate?error=invitation_mismatch");
  routes.set("POST /api/auth/enroll/google", json({ url: "https://accounts.google.com/x" }));
  render(() => <Activation portal="members" />);
  expect(await screen.findByRole("alert")).toHaveTextContent(/different email address/u);
  press("Continue with Google");
  await waitFor(() => {
    expect(go).toHaveBeenCalledWith("https://accounts.google.com/x");
  });
});

test("a Google address from anywhere else is not followed", async () => {
  routes.set("POST /api/auth/sign-in/google", json({ url: "https://evil.example/x" }));
  render(() => <SignInForm portal="members" />);
  press("Continue with Google");
  expect(await screen.findByRole("alert")).toBeVisible();
  expect(go).not.toHaveBeenCalled();
});

test("recovery gives one answer and never confirms an account", async () => {
  vi.useFakeTimers();
  try {
    routes.set("POST /api/auth/recovery/request", status(204));
    const { container } = render(() => <RecoverForm portal="members" />);
    const trap = container.querySelector<HTMLInputElement>(`input[name="${FORM_CHECK_FIELD}"]`);
    expect(trap).not.toBeNull();
    expect(trap).toHaveAttribute("tabindex", "-1");
    expect(trap).toHaveAttribute("autocomplete", "off");
    expect(trap?.closest(".bc-honeypot")).toHaveAttribute("aria-hidden", "true");
    type("Email", "someone@example.test");
    press("Email me a link");
    await vi.advanceTimersByTimeAsync(MIN_FILL_MS - 1);
    expect(bodiesOf("POST /api/auth/recovery/request")).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect(await screen.findByRole("status")).toHaveTextContent(/If .* has an account/u);
    expect(bodiesOf("POST /api/auth/recovery/request")).toEqual([
      { email: "someone@example.test", form: { website: "", filledMs: MIN_FILL_MS } },
    ]);
  } finally {
    vi.useRealTimers();
  }
});

test("recovery validation points students to Ines and cancels cleanly on unmount", async () => {
  vi.useFakeTimers();
  try {
    routes.set("POST /api/auth/recovery/request", status(400));
    const first = render(() => <RecoverForm portal="members" />);
    type("Email", "someone@example.test");
    press("Email me a link");
    await vi.advanceTimersByTimeAsync(MIN_FILL_MS);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Enter your email address, or ask Ines for a link.",
    );
    first.unmount();

    const second = render(() => <RecoverForm portal="admin" />);
    type("Email", "ines@example.test");
    press("Email me a link");
    await vi.advanceTimersByTimeAsync(500);
    second.unmount();
    await vi.advanceTimersByTimeAsync(MIN_FILL_MS);
    expect(bodiesOf("POST /api/auth/recovery/request")).toHaveLength(1);
  } finally {
    vi.useRealTimers();
  }
});

test("after too many requests for a link, the page doesn’t promise ten minutes", async () => {
  vi.useFakeTimers();
  try {
    routes.set("POST /api/auth/recovery/request", status(429));
    const ask = async (portal: "members" | "admin") => {
      const form = render(() => <RecoverForm portal={portal} />);
      type("Email", "someone@example.test");
      press("Email me a link");
      await vi.advanceTimersByTimeAsync(MIN_FILL_MS);
      const text = (await screen.findByRole("alert")).textContent;
      form.unmount();
      return text;
    };
    expect(await ask("members")).toBe(
      "You’ve asked too often. Try again later, or ask Ines for a link.",
    );
    expect(await ask("admin")).toBe("You’ve asked too often. Try again later.");
  } finally {
    vi.useRealTimers();
  }
});

test("a used reset link offers a new one", async () => {
  history.replaceState(null, "", "/reset#token");
  routes.set("POST /api/auth/recovery/complete", status(404));
  render(() => <ResetForm portal="members" />);
  type("New password", "correct horse battery");
  await waitFor(() => {
    expect(location.hash).toBe("");
  });
  press("Save new password");
  expect(await screen.findByRole("alert")).toHaveTextContent(/expired or was already used/u);
  expect(screen.getByRole("link", { name: "Get a new link" })).toHaveAttribute("href", "/recover");
});

test("a signed-in student sees their profile", async () => {
  routes.set("GET /api/v1/me", json(me));
  routes.set("GET /api/v1/member/profile", json(profile));
  render(() => <Home />);
  expect(await screen.findByText("Mei Chen")).toBeVisible();
  expect(screen.getByText("mei@example.test")).toBeVisible();
});

test("without a session nothing is shown and the login page opens", async () => {
  routes.set("GET /api/v1/me", status(401));
  render(() => <Home />);
  await waitFor(() => {
    expect(go).toHaveBeenCalledWith("/login");
  });
  expect(bodiesOf("GET /api/v1/member/profile")).toEqual([]);
});

test("signing out clears the profile at once, even while a request is running", async () => {
  routes.set("GET /api/v1/me", json(me));
  routes.set("GET /api/v1/member/profile", json(profile));
  render(() => <Home />);
  await screen.findByText("Mei Chen");
  const { promise, resolve: late } = held();
  routes.set("GET /api/v1/me", () => promise);
  fireEvent(window, new Event("focus"));
  routes.set("POST /api/auth/sign-out", status(204));
  press("Sign out");
  await waitFor(() => {
    expect(screen.queryByText("Mei Chen")).toBeNull();
  });
  late(Response.json(me));
  await waitFor(() => {
    expect(go).toHaveBeenCalledWith("/login");
  });
  expect(screen.queryByText("Mei Chen")).toBeNull();
});

test("a returning tab checks access again and hides the profile when it is gone", async () => {
  routes.set("GET /api/v1/me", json(me));
  routes.set("GET /api/v1/member/profile", json(profile));
  render(() => <Home />);
  await screen.findByText("Mei Chen");
  routes.set("GET /api/v1/me", status(401));
  fireEvent(window, new Event("focus"));
  await waitFor(() => {
    expect(screen.queryByText("Mei Chen")).toBeNull();
  });
});

test("a returning tab without a connection keeps the page as it is", async () => {
  routes.set("GET /api/v1/me", json(me));
  render(() => (
    <SignedInPage portal="members" title="Form" path="/">
      {() => <input aria-label="Draft" />}
    </SignedInPage>
  ));
  const draft = await screen.findByLabelText("Draft");
  fireEvent.input(draft, { target: { value: "typed" } });
  routes.set("GET /api/v1/me", status(503));
  fireEvent(window, new Event("focus"));
  await new Promise((resolve) => {
    setTimeout(resolve, 30);
  });
  expect(screen.getByLabelText("Draft")).toBe(draft);
  // It is still guarded: an ended session closes it, and signing out does too.
  routes.set("GET /api/v1/me", status(401));
  fireEvent(window, new Event("focus"));
  await waitFor(() => {
    expect(screen.queryByLabelText("Draft")).toBeNull();
  });
  expect(go).toHaveBeenCalledWith("/login");
});

test("after signing out, a returning tab without a connection shows nothing private", async () => {
  routes.set("GET /api/v1/me", json(me));
  routes.set("GET /api/v1/member/profile", json(profile));
  render(() => <Home />);
  await screen.findByText("Mei Chen");
  routes.set("POST /api/auth/sign-out", status(204));
  press("Sign out");
  routes.set("GET /api/v1/me", status(503));
  await waitFor(() => {
    expect(go).toHaveBeenCalledWith("/login");
  });
  fireEvent(window, new Event("pageshow"));
  fireEvent(window, new Event("focus"));
  await new Promise((resolve) => {
    setTimeout(resolve, 30);
  });
  expect(screen.queryByText("Mei Chen")).toBeNull();
});

test("a failed request shows a retry instead of old data", async () => {
  routes.set("GET /api/v1/me", status(503));
  render(() => <Home />);
  expect(await screen.findByRole("alert")).toHaveTextContent(/couldn’t load/u);
  routes.set("GET /api/v1/me", json(me));
  routes.set("GET /api/v1/member/profile", json(profile));
  press("Try again");
  expect(await screen.findByText("Mei Chen")).toBeVisible();
});

test("settings protect the last sign-in method and ask for a fresh sign-in", async () => {
  routes.set("GET /api/auth/methods", json({ google: true, password: false }));
  routes.set("POST /api/auth/methods/password", status(403));
  render(() => <Settings portal="members" />);
  expect(await screen.findByLabelText("New password")).toBeVisible();
  expect(screen.queryByRole("button", { name: /^Remove/u })).toBeNull();
  type("New password", "correct horse battery");
  press("Add password");
  expect(await screen.findByRole("alert")).toHaveTextContent(/sign in again/iu);
  routes.set("POST /api/auth/methods/password", status(204));
  routes.set("GET /api/auth/methods", json({ google: true, password: true }));
  press("Add password");
  expect(await screen.findByRole("status")).toHaveTextContent(/Password saved/u);
  expect(await screen.findByRole("button", { name: "Remove Google" })).toBeVisible();
});

test.each([
  ["email_does_not_match", /different email address from this account/u],
  ["account_already_linked_to_different_user", /already connected to another account/u],
])("settings explain why Google could not be connected: %s", async (code, message) => {
  routes.set("GET /api/auth/methods", json({ google: false, password: true }));
  history.replaceState(null, "", `/settings?error=${code}`);
  render(() => <Settings portal="members" />);
  expect(await screen.findByRole("alert")).toHaveTextContent(message);
});

const lessons = {
  id: "p-1",
  reference: "BCA-7K4M9Q",
  granted: 10,
  available: 7,
  startsOn: "2027-01-05",
  lastDay: "2027-04-12",
  expired: false,
};

test("a student sees remaining lessons and expired ones don't count", async () => {
  const old = { ...lessons, id: "p-0", available: 2, lastDay: "2026-12-01", expired: true };
  routes.set("GET /api/v1/member/packages", json([lessons, old]));
  const { container } = render(() => <MyPackages />);
  expect(await screen.findByText("7 lessons left")).toBeVisible();
  expect(container.querySelector("p")).toHaveTextContent("You have 7 lessons left.");
  expect(screen.getByText(/Valid from 5 January 2027 to 12 April 2027/u)).toBeVisible();
  expect(screen.getByText(/Expired after 1 December 2026/u)).toBeVisible();
});

test("a student without a package is told so", async () => {
  routes.set("GET /api/v1/member/packages", json([]));
  render(() => <MyPackages />);
  expect(await screen.findByText("You have no lesson package yet.")).toBeVisible();
});

test("password sign-in returns to a valid ?next= path and ignores an unsafe one", async () => {
  routes.set("POST /api/auth/sign-in/email", status(204));
  history.replaceState(null, "", "/login?next=%2Fpackages");
  const valid = render(() => <SignInForm portal="members" />);
  type("Email", "mei@example.test");
  type("Password", "correct horse battery");
  press("Sign in");
  await waitFor(() => {
    expect(go).toHaveBeenCalledWith("/packages");
  });
  valid.unmount();

  vi.mocked(go).mockClear();
  history.replaceState(null, "", "/login?next=%2F%2Fevil.example");
  render(() => <SignInForm portal="members" />);
  type("Email", "mei@example.test");
  type("Password", "correct horse battery");
  press("Sign in");
  await waitFor(() => {
    expect(go).toHaveBeenCalledWith("/");
  });
});

test("a failed Google sign-in strips ?error= while preserving ?next= for Google and password retry", async () => {
  history.replaceState(null, "", "/login?next=%2Fpackages&error=access_denied");
  routes.set("POST /api/auth/sign-in/google", json({ url: "https://accounts.google.com/next" }));
  routes.set("POST /api/auth/sign-in/email", status(204));
  render(() => <SignInForm portal="members" />);
  expect(await screen.findByRole("alert")).toBeVisible();
  expect(location.search).toBe("?next=%2Fpackages");

  press("Continue with Google");
  await waitFor(() => {
    expect(go).toHaveBeenCalledWith("https://accounts.google.com/next");
  });
  expect(bodiesOf("POST /api/auth/sign-in/google")).toEqual([{ next: "/packages" }]);

  vi.mocked(go).mockClear();
  type("Email", "mei@example.test");
  type("Password", "correct horse battery");
  press("Sign in");
  await waitFor(() => {
    expect(go).toHaveBeenCalledWith("/packages");
  });
});

test("an expired session on /packages preserves ?next= while explicit sign-out goes to plain /login", async () => {
  history.replaceState(null, "", "/packages");
  routes.set("GET /api/v1/me", status(401));
  const expired = render(() => (
    <SignedInPage portal="members" title="Packages" path="/packages">
      {() => <p>Secret</p>}
    </SignedInPage>
  ));
  await waitFor(() => {
    expect(go).toHaveBeenCalledWith("/login?next=%2Fpackages");
  });
  expired.unmount();

  vi.mocked(go).mockClear();
  history.replaceState(null, "", "/packages");
  routes.set("GET /api/v1/me", json(me));
  routes.set("POST /api/auth/sign-out", status(204));
  render(() => (
    <SignedInPage portal="members" title="Packages" path="/packages">
      {() => <p>Ready</p>}
    </SignedInPage>
  ));
  await screen.findByText("Ready");
  press("Sign out");
  await waitFor(() => {
    expect(go).toHaveBeenCalledWith("/login");
  });
});

test("settings redirect with ?next= on 401 Unauthenticated while keeping STALE on 403 Forbidden", async () => {
  history.replaceState(null, "", "/settings");
  routes.set("GET /api/auth/methods", json({ google: true, password: false }));
  routes.set("POST /api/auth/methods/password", status(403));
  render(() => <Settings portal="members" />);
  expect(await screen.findByLabelText("New password")).toBeVisible();
  type("New password", "correct horse battery");
  press("Add password");
  expect(await screen.findByRole("alert")).toHaveTextContent(/sign in again/iu);
  expect(go).not.toHaveBeenCalled();

  routes.set("POST /api/auth/methods/password", status(401));
  press("Add password");
  await waitFor(() => {
    expect(go).toHaveBeenCalledWith("/login?next=%2Fsettings");
  });
});
