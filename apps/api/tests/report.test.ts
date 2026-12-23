import { expect, onTestFinished, test, vi } from "vitest";
import { deliverDue } from "../src/mail";
import { requestRecovery } from "../src/recovery";
import { runSchedule } from "../src/index";
import { fixture } from "./fixture";
import { finishGoogle, startGoogle } from "./google";

function logs() {
  const spy = vi.spyOn(console, "error").mockImplementation(() => {});
  onTestFinished(() => {
    spy.mockRestore();
  });
  return () => JSON.stringify(spy.mock.calls);
}
async function academy() {
  const f = await fixture();
  onTestFinished(f.dispose);
  return f;
}
const signIn = {
  method: "POST",
  headers: { "content-type": "application/json", "x-academy-source": "192.0.2.1" },
  body: JSON.stringify({ email: "mei@example.test", password: "a private password" }),
};

test("a fault while signing in is not called a wrong password, and names no one", async () => {
  const f = await academy();
  const written = logs();
  expect((await f.request("/api/auth/sign-in/email", signIn)).status).toBe(401);
  expect(written()).toBe("[]");
  await f.db.prepare("ALTER TABLE account RENAME TO away").run();
  await f.db.prepare("ALTER TABLE user RENAME TO gone").run();
  expect((await f.request("/api/auth/sign-in/email", signIn)).status).toBe(500);
  expect(written()).toContain("no such table");
  expect(written()).toContain("/api/auth/sign-in/email");
  expect(written()).not.toMatch(/mei@|private password/u);
});

test("a fault on the way back from Google leads to the sign-in page", async () => {
  const f = await academy();
  const written = logs();
  const { url, cookies } = await startGoogle(f, "members");
  await f.db.prepare("ALTER TABLE account RENAME TO away").run();
  await f.db.prepare("ALTER TABLE user RENAME TO gone").run();
  const { location } = await finishGoogle(f, "members", { id: "mei" }, { url, cookies });
  expect(location).toContain("/login?error=");
  expect(written()).not.toMatch(/mei@|google-mei/u);
});

test("the request ID of a private fault finds its log entry", async () => {
  const f = await academy();
  const written = logs();
  await f.db.prepare("ALTER TABLE attempts RENAME TO away").run();
  const response = await f.request("/api/v1/invitations/exchange", {
    ...signIn,
    body: JSON.stringify({ token: "a-secret-token" }),
  });
  expect(response.status).toBe(503);
  const [, requestId = "missing"] = /"requestId":"([^"]+)"/u.exec(await response.text()) ?? [];
  expect(written()).toContain(requestId);
  expect(written()).not.toContain("a-secret-token");
});

test("a failed delivery is logged without the address", async () => {
  const f = await academy();
  const written = logs();
  await f.seedUser("mei");
  await f.seedGoogle("mei");
  await f.seedRole("mei", "member");
  await f.seedStudent("student", "mei");
  await requestRecovery(f.env, "members", "mei@example.test");
  await runSchedule(f.env, null);
  await deliverDue({ ...f.env, STAGE: "production" }, (message) =>
    Promise.reject(
      Object.assign(new Error("Not verified: " + message.to), { code: "E_RECIPIENT_NOT_ALLOWED" }),
    ),
  );
  expect(written()).toContain("E_RECIPIENT_NOT_ALLOWED");
  expect(written()).not.toContain("mei@");
});
