import { answers } from "@bubblychinese/contracts/answers/admin";
import { createCached } from "@bubblychinese/portal-ui";
import { createRequest, portalClient } from "@bubblychinese/portal-ui/client";
import { go } from "@bubblychinese/portal-ui/navigation";
import { render, screen, waitFor } from "@solidjs/testing-library";
import { beforeEach, expect, test, vi } from "vitest";

vi.mock("@bubblychinese/portal-ui/navigation", async (original) => ({
  ...(await original<object>()),
  go: vi.fn(),
}));
beforeEach(() => {
  vi.mocked(go).mockClear();
  history.replaceState(null, "", "/");
});

type Answer = Awaited<ReturnType<Parameters<typeof createCached<{ name: string }>>[1]>>;
const named = (name: string): Answer => ({ ok: true, value: { name } });

// Answers when the test says so.
function source() {
  const waiting: ((answer: Answer) => void)[] = [];
  const load = vi.fn(async () => {
    const received = await new Promise<Answer>((resolve) => {
      waiting.push(resolve);
    });
    return received;
  });
  return { load, answer: (answer: Answer) => waiting.shift()?.(answer) };
}
function show(load: () => Promise<Answer>, options?: { freshFor: number }) {
  let cached: ReturnType<typeof createCached<{ name: string }>> | undefined;
  const page = render(() => {
    const entry = createCached(["person"], load, options);
    cached = entry;
    return <p>{entry.value()?.name ?? entry.status()}</p>;
  });
  if (!cached) throw new Error("Nothing was rendered");
  return { ...page, cached };
}

test("a page shows what an earlier one has read, and then the new answer", async () => {
  const { load, answer } = source();
  const first = show(load);
  expect(screen.getByText("loading")).toBeVisible();
  answer(named("Mei"));
  expect(await screen.findByText("Mei")).toBeVisible();
  first.unmount();
  show(load);
  expect(screen.getByText("Mei")).toBeVisible();
  expect(load).toHaveBeenCalledTimes(2);
  answer(named("Mei Lin"));
  expect(await screen.findByText("Mei Lin")).toBeVisible();
});

test("a fresh answer isn't asked for again, and a failure in the background changes nothing", async () => {
  const { load, answer } = source();
  const first = show(load, { freshFor: 60_000 });
  answer(named("Mei"));
  await screen.findByText("Mei");
  first.unmount();
  const second = show(load, { freshFor: 60_000 });
  expect(load).toHaveBeenCalledTimes(1);
  const looked = second.cached.reload();
  answer({ ok: false, failure: "TemporaryFailure" });
  expect(await looked).toBe(false);
  expect(screen.getByText("Mei")).toBeVisible();
});

test("two parts of a page share one request", async () => {
  const { load, answer } = source();
  show(load);
  show(load);
  answer(named("Mei"));
  await waitFor(() => {
    expect(screen.getAllByText("Mei")).toHaveLength(2);
  });
  expect(load).toHaveBeenCalledTimes(1);
});

test("what another answer has told wins over an older one on its way", async () => {
  const { load, answer } = source();
  const { cached } = show(load);
  answer(named("Mei"));
  await screen.findByText("Mei");
  const looked = cached.reload();
  cached.put({ name: "Mei Lin" });
  answer(named("Too old"));
  await looked;
  expect(await screen.findByText("Mei Lin")).toBeVisible();
});

test("after a change, the next page asks before it shows anything", async () => {
  const { load, answer } = source();
  const first = show(load);
  answer(named("Mei"));
  await screen.findByText("Mei");
  first.unmount();
  vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(null, { status: 204 }));
  const request = createRequest(answers);
  await request("POST /api/v1/admin/students/:id/delete", {
    params: { id: "s" },
    key: "key-12345",
  });
  show(load);
  expect(screen.getByText("loading")).toBeVisible();
});

test.each([
  ["signing in", () => portalClient.signIn("mei@example.test", "password")],
  ["signing out", () => portalClient.signOut()],
  ["a new password by email", () => portalClient.completeRecovery("token", "p".repeat(12))],
])("%s takes every answer away, even without an answer", async (_, change) => {
  const { load, answer } = source();
  const first = show(load);
  answer(named("Mei"));
  await screen.findByText("Mei");
  // Nobody knows whether the request arrived.
  vi.spyOn(globalThis, "fetch").mockRejectedValue(new TypeError("offline"));
  // What is on the page belongs to that session too.
  await change();
  show(load);
  expect(screen.getByText("loading")).toBeVisible();
  first.unmount();
});

test("changing how someone signs in counts as a change, and a lookup doesn't", async () => {
  const { load, answer } = source();
  const first = show(load, { freshFor: 60_000 });
  answer(named("Mei"));
  await screen.findByText("Mei");
  first.unmount();
  const fetched = vi.spyOn(globalThis, "fetch");
  fetched.mockResolvedValue(new Response(null, { status: 404 }));
  await portalClient.exchange("token");
  await portalClient.requestRecovery("mei@example.test", { website: "", filledMs: 2000 });
  await portalClient.startGoogle("methods");
  // Never sent, so nothing changed.
  await portalClient.setPassword("too short");
  const second = show(load, { freshFor: 60_000 });
  expect(screen.getByText("Mei")).toBeVisible();
  second.unmount();
  await portalClient.removeMethod("google");
  show(load, { freshFor: 60_000 });
  expect(screen.getByText("loading")).toBeVisible();
});

test("the end of the session takes every answer away", async () => {
  const { load, answer } = source();
  const first = show(load);
  answer(named("Mei"));
  await screen.findByText("Mei");
  const looked = first.cached.reload();
  answer({ ok: false, failure: "Unauthenticated" });
  await looked;
  expect(go).toHaveBeenCalledWith("/login");
  expect(await screen.findByText("signed-out")).toBeVisible();
  first.unmount();
  show(load);
  expect(screen.getByText("loading")).toBeVisible();
});

test("the end of the session on a nested page preserves ?next=", async () => {
  history.replaceState(null, "", "/students/s-1");
  try {
    const { load, answer } = source();
    const first = show(load);
    answer(named("Mei"));
    await screen.findByText("Mei");
    const looked = first.cached.reload();
    answer({ ok: false, failure: "Unauthenticated" });
    await looked;
    expect(go).toHaveBeenCalledWith("/login?next=%2Fstudents%2Fs-1");
    expect(await screen.findByText("signed-out")).toBeVisible();
    first.unmount();
  } finally {
    history.replaceState(null, "", "/");
  }
});
