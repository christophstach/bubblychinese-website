import type { D1Database } from "@cloudflare/workers-types";
import { expect, onTestFinished, test } from "vitest";
import { digest } from "../src/limits";
import { PASSWORD } from "./accounts";
import { migrate } from "./migrate";
import { callbackPath, cookiesOf, googleUrl } from "./google";
import { REQUEST_LIMIT } from "../../../infra/src/stage";
import { builtWorker, ORIGINS } from "./worker";

test("the built Worker starts on workerd and denies anonymous reads", async () => {
  const worker = await builtWorker();
  onTestFinished(() => worker.dispose());
  const response = await worker.dispatchFetch(ORIGINS.members + "/api/v1/me", {
    headers: { "x-academy-site": "members" },
  });
  expect(response.status).toBe(401);
  expect(await response.json()).toMatchObject({ _tag: "Unauthenticated" });
});

test("a student activates with Google and adds a password on the built Worker", async () => {
  const worker = await builtWorker();
  onTestFinished(() => worker.dispose());
  // oxlint-disable-next-line typescript/no-unsafe-class-instance-assignment
  const db: D1Database = await worker.getD1Database("DB", "api");
  await migrate(db);
  const now = Date.now();
  await db.batch([
    db
      .prepare(
        "INSERT INTO students (id,name,email,created_at) VALUES ('s','Tom','tom@example.test',?)",
      )
      .bind(now),
    db
      .prepare(
        `INSERT INTO invitations (id,student_id,purpose,email,version,digest,created_at,expires_at)
         VALUES ('i','s','member','tom@example.test',1,?,?,?)`,
      )
      .bind(await digest("link"), now, now + 60_000),
  ]);
  const call = (path: string, cookies: string[], body?: object) =>
    worker.dispatchFetch(ORIGINS.members + path, {
      method: body ? "POST" : "GET",
      redirect: "manual",
      headers: {
        "x-academy-site": "members",
        "content-type": "application/json",
        origin: ORIGINS.members,
        cookie: cookies.join("; "),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
  const attempt = cookiesOf(await call("/api/v1/invitations/exchange", [], { token: "link" }));
  const start = await call("/api/auth/enroll/google", attempt, {});
  const cookies = [...attempt, ...cookiesOf(start)];
  const done = await call(callbackPath(await googleUrl(start), { id: "tom" }), cookies);
  expect(done.headers.get("location")).toBe(ORIGINS.members + "/");
  const me = await call("/api/v1/me", cookiesOf(done));
  expect(await me.json()).toMatchObject({ roles: ["member"], studentId: "s" });
  const session = cookiesOf(done);
  const added = await call("/api/auth/methods/password", session, { password: PASSWORD });
  expect(added.status).toBe(204);
  const credentials = { email: "tom@example.test", password: PASSWORD };
  const signedIn = await call("/api/auth/sign-in/email", [], credentials);
  expect(signedIn.status).toBe(204);
  expect((await call("/api/v1/me", cookiesOf(signedIn))).status).toBe(200);
});

const padded = (bytes: number) =>
  JSON.stringify({ email: "a@b.test", form: { website: "", filledMs: 2000 } }).padEnd(bytes, " ");

test("the built Worker refuses large bodies and floods with Cloudflare's own binding", async () => {
  const worker = await builtWorker();
  onTestFinished(() => worker.dispose());
  // oxlint-disable-next-line typescript/no-unsafe-class-instance-assignment
  const db: D1Database = await worker.getD1Database("DB", "api");
  await migrate(db);
  const post = async (path: string, body: string, source: string) =>
    (
      await worker.dispatchFetch(ORIGINS.members + path, {
        method: "POST",
        headers: {
          "x-academy-site": "members",
          "x-academy-source": source,
          "content-type": "application/json",
          origin: ORIGINS.members,
        },
        body,
      })
    ).status;
  const recover = "/api/auth/recovery/request";
  expect(await post(recover, padded(256 * 1024), "192.0.2.1")).toBe(204);
  expect(await post(recover, padded(256 * 1024 + 1), "192.0.2.1")).toBe(400);
  const counted = () =>
    db.prepare("SELECT count FROM rate_limits WHERE key LIKE 'recovery:source:%'").first("count");
  expect(await counted()).toBe(1);
  // Nothing is written for these, because their body is no request at all.
  let status = 400;
  let sent = 0;
  // The local binding begins anew with every minute, which can happen once meanwhile.
  while (status === 400 && sent < 3 * REQUEST_LIMIT.limit) {
    // oxlint-disable-next-line no-await-in-loop -- counted one after the other
    status = await post(recover, "{}", "192.0.2.1");
    sent += 1;
  }
  expect(status).toBe(429);
  expect(await counted()).toBe(1);
  expect(await post(recover, "{}", "192.0.2.2")).toBe(400);
});
