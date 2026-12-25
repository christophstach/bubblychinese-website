import type { Site } from "@bubblychinese/contracts";
import { expect, onTestFinished, test, vi } from "vitest";
import { REQUEST_LIMIT } from "../../../infra/src/stage";
import { Failure } from "../src/failure";
import { limit } from "../src/limits";
import { fixture } from "./fixture";
import { sorted, website } from "./visitors";

test("one IPv6 network has one limit, for signing in and invitations too", async () => {
  const c = await website();
  const ask = (path: string, body: object) => (index: number) =>
    c.f.request(
      path,
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-academy-source": "2001:db8::" + (index + 1).toString(16),
        },
        body: JSON.stringify(body),
      },
      "members",
    );
  const exchange = await sorted(11, ask("/api/v1/invitations/exchange", { token: "x".repeat(43) }));
  expect(exchange.slice(9)).toEqual([exchange[0], 429]);
  expect(exchange[0]).not.toBe(429);
  const signIn = await sorted(11, (index) =>
    ask("/api/auth/sign-in/email", { email: index + "@example.test", password: "x".repeat(12) })(
      index,
    ),
  );
  expect(signIn.slice(9)).toEqual([signIn[0], 429]);
  expect(signIn[0]).not.toBe(429);
});

// Everything that is open to strangers and counted in the database.
const OPEN: [Site, string, string][] = [
  ["public", "GET", "/api/v1/guest/terms"],
  ["public", "GET", "/api/v1/guest/times"],
  ["public", "POST", "/api/v1/guest/orders"],
  ["public", "POST", "/api/v1/guest/bookings"],
  ["public", "POST", "/api/v1/guest/booking"],
  ["public", "POST", "/api/v1/guest/booking/times"],
  ["public", "POST", "/api/v1/guest/booking/move"],
  ["public", "POST", "/api/v1/guest/booking/cancel"],
  ["members", "POST", "/api/v1/invitations/exchange"],
  ["members", "POST", "/api/auth/sign-in/email"],
  ["admin", "POST", "/api/auth/sign-in/google"],
  ["members", "GET", "/api/auth/callback/google"],
  ["members", "POST", "/api/auth/enroll/google"],
  ["members", "POST", "/api/auth/enroll/password"],
  ["members", "POST", "/api/auth/recovery/request"],
  ["members", "POST", "/api/auth/recovery/complete"],
];
// The router takes these for the same routes, so they must not be a way around.
const DISGUISED: [Site, string, string][] = [
  ["public", "HEAD", "/api/v1/guest/terms"],
  ["public", "POST", "/api/v1/guest/ORDERS"],
  ["public", "POST", "/api/v1/guest/orders/"],
  ["public", "POST", "/api/v1/guest//orders"],
  ["public", "POST", "/api/v1/guest/%6Frders"],
  ["public", "POST", "/api/v1/guest/orders;a=b"],
  ["members", "GET", "/api/auth/callback/google?code=test&state=test"],
];

test.each([...OPEN, ...DISGUISED])(
  "for %s, %s %s is refused before its body is decoded or the database asked",
  async (site, method, path) => {
    const { f } = await website();
    const keys: string[] = [];
    f.env.REQUEST_LIMIT = {
      limit: ({ key }) => {
        keys.push(key);
        return Promise.resolve({ success: false });
      },
    };
    const asked: PropertyKey[] = [];
    f.env.DB = new Proxy(f.db, {
      get: (db, name) => {
        asked.push(name);
        return Reflect.get(db, name) as unknown;
      },
    });
    const response = await f.request(
      path,
      {
        method,
        headers: { "x-academy-source": "2001:db8::7" },
        ...(method === "POST" ? { body: "no JSON" } : {}),
      },
      site,
    );
    expect(response.status).toBe(429);
    expect(asked).toEqual([]);
    expect(keys).toEqual([expect.stringMatching(/^\w+:2001:db8:0:0::\/64$/u)]);
    const text = await response.text();
    if (path.startsWith("/api/auth/")) expect(text).toBe("");
    else
      expect(JSON.parse(text)).toEqual({
        _tag: "Throttled",
        requestId: expect.any(String) as unknown,
      });
  },
);

test("each route is counted by itself, however it is written", async () => {
  const { f } = await website();
  const keys = new Set<string>();
  f.env.REQUEST_LIMIT = {
    limit: ({ key }) => {
      keys.add(key);
      return Promise.resolve({ success: false });
    },
  };
  await Promise.all(
    [...OPEN, ...DISGUISED].map(([site, method, path]) => f.request(path, { method }, site)),
  );
  expect(keys.size).toBe(OPEN.length);
});

test("a path that can't be decoded is only not found", async () => {
  const { f } = await website();
  expect((await f.request("/api/v1/guest/%E0%A4%A", { method: "POST" }, "public")).status).toBe(
    404,
  );
});

test("a person meets the exact limit first, even on both sides of its window", async () => {
  const c = await website();
  const source = "192.0.2.1";
  const token = (await c.booked(c.at(3, "10:00"))).token;
  const look = () => c.show(token, { source });
  // The most that any exact limit allows is a hundred looks in ten minutes.
  expect((await sorted(1, look))[0]).toBe(200);
  c.f.advance(10 * 60_000 - 1000);
  expect(new Set(await sorted(99, look))).toEqual(new Set([200]));
  c.f.advance(1000);
  const next = await sorted(101, look);
  expect(new Set(next.slice(0, 100))).toEqual(new Set([200]));
  expect(next[100]).toBe(429);
  const counts = await c.rows("SELECT count FROM rate_limits WHERE key LIKE 'guest-booking:%'");
  expect(counts).toEqual([{ count: 100 }]);
});

test("limit stops writing once reached and resets when the window expires", async () => {
  const f = await fixture();
  onTestFinished(f.dispose);
  await f.db.batch([
    f.db.prepare("CREATE TABLE writes (n INTEGER NOT NULL)"),
    f.db.prepare(
      "CREATE TRIGGER rate_limit_write AFTER UPDATE ON rate_limits BEGIN INSERT INTO writes (n) VALUES (1); END",
    ),
  ]);
  const start = f.env.now();
  const windowMs = 10 * 60_000;
  const hit = () => limit(f.db, "refusal-test", "192.0.2.1", f.env.now(), 3);
  await hit();
  await hit();
  await hit();
  const readRow = () =>
    f.db
      .prepare("SELECT count, expires_at FROM rate_limits WHERE key LIKE 'refusal-test:%'")
      .first();
  const writeCount = () => f.db.prepare("SELECT count(*) AS n FROM writes").first("n");
  expect(await readRow()).toEqual({ count: 3, expires_at: start + windowMs });
  expect(await writeCount()).toBe(2);

  f.advance(5 * 60_000);
  await expect(hit()).rejects.toMatchObject(new Failure("Throttled"));
  await expect(hit()).rejects.toMatchObject(new Failure("Throttled"));
  expect(await readRow()).toEqual({ count: 3, expires_at: start + windowMs });
  expect(await writeCount()).toBe(2);

  f.advance(5 * 60_000);
  await hit();
  expect(await readRow()).toEqual({ count: 1, expires_at: start + 2 * windowMs });
  expect(await writeCount()).toBe(3);
});

test("a flood stops counting in the database, other networks and routes go on", async () => {
  const c = await website();
  const order = (source: string) => c.guest("/orders", { flood: true }, { source });
  const answers = await sorted(REQUEST_LIMIT.limit + 1, () => order("192.0.2.1"));
  expect(answers.slice(-2)).toEqual([400, 429]);
  expect((await order("192.0.2.2")).status).toBe(400);
  expect((await c.read("/terms", "192.0.2.1")).status).toBe(200);
  c.f.advance(REQUEST_LIMIT.period * 1000);
  expect((await order("192.0.2.1")).status).toBe(400);
});

test("without an answer from Cloudflare the exact limits still hold, and it is reported", async () => {
  const c = await website();
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  onTestFinished(() => {
    log.mockRestore();
  });
  c.f.env.REQUEST_LIMIT = { limit: () => Promise.reject(new Error("private 192.0.2.1")) };
  const exchange = () =>
    c.f.request("/api/v1/invitations/exchange", {
      method: "POST",
      headers: { "content-type": "application/json", "x-academy-source": "192.0.2.1" },
      body: JSON.stringify({ token: "x".repeat(43) }),
    });
  const answers = await sorted(11, exchange);
  expect(answers).toEqual([...Array.from({ length: 10 }, () => answers[0]), 429]);
  expect(answers[0]).not.toBe(429);
  expect(log).toHaveBeenCalledTimes(11);
  const written = JSON.stringify(log.mock.calls);
  expect(written).toContain("request limit");
  expect(written).not.toContain("192.0.2.1");
});

test("the API refuses a large body itself, and strangers stay unknown", async () => {
  const { f } = await website();
  const ask = (site: Site, path: string, bytes: number) =>
    f.request(path, { method: "POST", body: new Uint8Array(bytes) }, site);
  const large = await ask("public", "/api/v1/guest/orders", 16 * 1024 + 1);
  expect(large.status).toBe(400);
  expect(large.headers.get("cache-control")).toBe("private, no-store");
  expect(await large.json()).toMatchObject({ _tag: "Validation" });
  // The session is asked for first, so only the size can be the reason.
  expect((await ask("members", "/api/auth/methods/password", 256 * 1024)).status).toBe(401);
  const signing = await ask("members", "/api/auth/methods/password", 256 * 1024 + 1);
  expect(signing.status).toBe(400);
  expect(await signing.text()).toBe("");
});
