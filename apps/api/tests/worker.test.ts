import type { D1Database } from "@cloudflare/workers-types";
import { expect, onTestFinished, test } from "vitest";
import { digest } from "../src/limits";
import { PASSWORD } from "./accounts";
import { migrate } from "./migrate";
import { callbackPath, cookiesOf, googleUrl } from "./google";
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
