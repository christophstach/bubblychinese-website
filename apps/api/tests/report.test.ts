import { expect, onTestFinished, test } from "vitest";
import { deliverDue } from "../src/mail";
import { requestRecovery } from "../src/recovery";
import { runSchedule } from "../src/index";
import { fixture } from "./fixture";
import { finishGoogle, startGoogle } from "./google";
import { captureLogs } from "./logs";

async function academy() {
  const f = await fixture();
  onTestFinished(f.dispose);
  return f;
}
const PRIVATE =
  /no such table|\/api\/|mei@|google-mei|private password|sentinel-token|E_RECIPIENT|Not verified/u;
const signIn = {
  method: "POST",
  headers: { "content-type": "application/json", "x-academy-source": "192.0.2.1" },
  body: JSON.stringify({ email: "mei@example.test", password: "a private password" }),
};

test("a fault while signing in is not called a wrong password, and names no one", async () => {
  const f = await academy();
  const { entries, written } = captureLogs();
  expect((await f.request("/api/auth/sign-in/email", signIn)).status).toBe(401);
  expect(entries()).toEqual([]);
  await f.db.prepare("ALTER TABLE account RENAME TO away").run();
  await f.db.prepare("ALTER TABLE user RENAME TO gone").run();
  expect((await f.request("/api/auth/sign-in/email", signIn)).status).toBe(500);
  expect(entries()).toHaveLength(1);
  // Cloudflare finds errors by the console method.
  expect(entries()[0]).toMatchObject({
    method: "error",
    operation: "Auth.signIn",
    failure: "TemporaryFailure",
  });
  expect(written()).not.toMatch(PRIVATE);
});

test("a fault on the way back from Google leads to the sign-in page", async () => {
  const f = await academy();
  const { entries, written } = captureLogs();
  const { url, cookies } = await startGoogle(f, "members");
  await f.db.prepare("ALTER TABLE account RENAME TO away").run();
  await f.db.prepare("ALTER TABLE user RENAME TO gone").run();
  const { location } = await finishGoogle(f, "members", { id: "mei" }, { url, cookies });
  expect(location).toContain("/login?error=internal_server_error");
  expect(entries()).toMatchObject([
    { operation: "Auth.returnFromGoogle", failure: "TemporaryFailure" },
  ]);
  expect(written()).not.toMatch(PRIVATE);
});

test("the request ID of a private fault finds its log entry", async () => {
  const f = await academy();
  const { entries, written } = captureLogs();
  await f.db.prepare("ALTER TABLE attempts RENAME TO away").run();
  const response = await f.request("/api/v1/invitations/exchange", {
    ...signIn,
    body: JSON.stringify({ token: "sentinel-token" }),
  });
  expect(response.status).toBe(503);
  const [, requestId = "missing"] = /"requestId":"([^"]+)"/u.exec(await response.text()) ?? [];
  expect(entries()).toMatchObject([
    { operation: "Attempts.exchange", failure: "TemporaryFailure", requestId },
  ]);
  expect(written()).not.toMatch(PRIVATE);
});

test("a failed delivery is logged without the address", async () => {
  const f = await academy();
  const { entries, written } = captureLogs();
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
  expect(entries()).toMatchObject([
    { level: "WARN", operation: "Mail.retry", failure: "TemporaryFailure" },
  ]);
  expect(written()).not.toMatch(PRIVATE);
});
