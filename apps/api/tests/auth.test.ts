import type { Portal, Role } from "@bubblychinese/contracts";
import { Effect } from "effect";
import { expect, onTestFinished, test } from "vitest";
import { SESSION_SECONDS } from "../src/auth";
import api from "../src/index";
import { Identity } from "../src/session";
import { fixture, type Fixture } from "./fixture";
import { googleUrl, signInWithGoogle } from "./google";
import { captureLogs } from "./logs";

async function academy() {
  const f = await fixture();
  onTestFinished(f.dispose);
  const person = async (id: string, roles: Role[]) => {
    await f.seedUser(id);
    await f.seedGoogle(id);
    if (roles.includes("member")) await f.seedStudent("student-" + id, id);
    await Promise.all(roles.map((role) => f.seedRole(id, role)));
  };
  await person("mei", ["member"]);
  await person("ines", ["admin"]);
  return { f, person };
}
const post = (body: unknown, cookie = "", source = "192.0.2.1"): RequestInit => ({
  method: "POST",
  headers: { "content-type": "application/json", cookie, "x-academy-source": source },
  body: JSON.stringify(body),
});
const login = (f: Fixture, id: string, portal: Portal) => signInWithGoogle(f, portal, { id });
async function cookieFor(f: Fixture, id: string, portal: Portal) {
  const { location, cookie, setCookie } = await login(f, id, portal);
  expect(location).toBe(f.env.ORIGINS[portal] + "/");
  expect(cookie).toMatch(new RegExp("^__Host-" + portal + "\\.session_token=", "u"));
  // Lax cookies survive the way back from Google, where Ines also connects her calendar.
  for (const attribute of ["Secure", "HttpOnly", "SameSite=Lax", "Path=/"])
    expect(setCookie.toLowerCase()).toContain(attribute.toLowerCase());
  expect(setCookie).not.toMatch(/domain=/iu);
  return cookie;
}
async function expectRefused(f: Fixture, id: string, portal: Portal) {
  const { location, cookie } = await login(f, id, portal);
  expect(location).toContain(f.env.ORIGINS[portal] + "/login?error=no_access");
  expect(cookie).toBe("");
}
const me = (f: Fixture, cookie: string, portal: Portal) =>
  f.request("/api/v1/me", { headers: { cookie } }, portal);

test("only invited people get an account", async () => {
  const { f } = await academy();
  const native = await Promise.all([
    f.request("/api/auth/sign-up/email", post({ email: "x@example.test", name: "X" })),
    f.request("/api/auth/sign-in/social", post({ provider: "google", requestSignUp: true })),
    f.request("/api/auth/get-session"),
    f.request("/api/auth/update-user", post({ name: "X" })),
  ]);
  expect(native.map((response) => response.status)).toEqual([403, 403, 403, 403]);
  expect((await f.request("/api/auth/enroll/google", post({}))).status).toBe(404);
  const stranger = await login(f, "stranger", "members");
  expect(stranger.location).toMatch(/\/login\?error=signup_disabled$/u);
  // A known address with a different Google account is not enough.
  const copy = await signInWithGoogle(f, "members", { id: "other", email: "mei@example.test" });
  expect(copy.location).toMatch(/\/login\?error=/u);
  expect([stranger.cookie, copy.cookie]).toEqual(["", ""]);
  expect(await f.db.prepare("SELECT count(*) AS n FROM user").first("n")).toBe(2);
});

test("google sign-in requests identity only and returns to its own portal", async () => {
  const { f } = await academy();
  const response = await f.request("/api/auth/sign-in/google", post({ scopes: ["x"] }), "admin");
  expect(response.status).toBe(200);
  expect(response.headers.has("location")).toBe(false);
  const url = new URL(await googleUrl(response));
  expect(url.origin).toBe("https://accounts.google.com");
  expect(url.searchParams.get("redirect_uri")).toBe(
    f.env.ORIGINS.admin + "/api/auth/callback/google",
  );
  expect(url.searchParams.get("scope")?.split(" ").toSorted()).toEqual([
    "email",
    "openid",
    "profile",
  ]);
});

test("each portal returns only its own capabilities", async () => {
  const { f } = await academy();
  const [member, admin] = await Promise.all([
    cookieFor(f, "mei", "members"),
    cookieFor(f, "ines", "admin"),
  ]);
  const [memberMe, adminMe] = await Promise.all([me(f, member, "members"), me(f, admin, "admin")]);
  expect(await memberMe.json()).toEqual({
    userId: "mei",
    portal: "members",
    roles: ["member"],
    studentId: "student-mei",
  });
  expect(await adminMe.json()).toMatchObject({ userId: "ines", roles: ["admin"] });
  await expectRefused(f, "mei", "admin");
  await expectRefused(f, "ines", "members");
});

test("sessions cannot cross hosts", async () => {
  const { f, person } = await academy();
  await person("both", ["member", "admin"]);
  const cookie = await cookieFor(f, "both", "members");
  const renamed = cookie.replace("__Host-members", "__Host-admin");
  expect((await me(f, cookie, "members")).status).toBe(200);
  expect((await me(f, renamed, "admin")).status).toBe(401);
  // Even a correctly signed cookie fails on the stored audience.
  f.env.ADMIN_AUTH_SECRET = f.env.MEMBERS_AUTH_SECRET;
  expect((await me(f, renamed, "admin")).status).toBe(401);
  expect((await f.request("/api/auth/sign-out", post({}, renamed), "admin")).status).toBe(401);
  expect((await me(f, cookie, "members")).status).toBe(200);
});

test("absolute expiry survives activity", async () => {
  const { f } = await academy();
  const member = await cookieFor(f, "mei", "members");
  const admin = await cookieFor(f, "ines", "admin");
  // Sessions start on the real clock, slightly after the fixture clock.
  const margin = 60_000;
  f.advance(SESSION_SECONDS.admin * 1000 - margin);
  expect((await me(f, admin, "admin")).status).toBe(200);
  f.advance(margin * 2);
  expect((await me(f, admin, "admin")).status).toBe(401);
  f.advance((SESSION_SECONDS.members - SESSION_SECONDS.admin) * 1000 - margin * 2);
  expect((await me(f, member, "members")).status).toBe(200);
  f.advance(margin * 2);
  expect((await me(f, member, "members")).status).toBe(401);
});

test("access ends on suspension, revocation and sign-out", async () => {
  const { f } = await academy();
  const first = await cookieFor(f, "mei", "members");
  expect((await f.request("/api/auth/sign-out", post({}, first))).status).toBe(204);
  expect((await me(f, first, "members")).status).toBe(401);
  const second = await cookieFor(f, "mei", "members");
  await f.db.prepare("DELETE FROM session WHERE user_id='mei'").run();
  expect((await me(f, second, "members")).status).toBe(401);
  const third = await cookieFor(f, "mei", "members");
  await f.db.prepare("UPDATE students SET status='suspended' WHERE user_id='mei'").run();
  expect((await me(f, third, "members")).status).toBe(401);
  await expectRefused(f, "mei", "members");
});

test("sign-in starts are throttled per source and reset", async () => {
  const { f } = await academy();
  const start = async (source: string) =>
    (await f.request("/api/auth/sign-in/google", post({}, "", source))).status;
  const statuses: number[] = [];
  for (let count = 0; count < 11; count += 1)
    // Starts must be counted in order.
    // oxlint-disable-next-line no-await-in-loop
    statuses.push(await start("192.0.2.1"));
  expect(statuses).toEqual([...Array.from({ length: 10 }, () => 200), 429]);
  expect(await start("192.0.2.2")).toBe(200);
  f.advance(10 * 60_000);
  expect(await start("192.0.2.1")).toBe(200);
  const keys = await f.db.prepare("SELECT key FROM rate_limits").all();
  expect(JSON.stringify(keys.results)).not.toContain("192.0.2");
});

test.each([
  ["GET", "/methods", 401],
  ["POST", "/sign-in/email", 400],
  ["POST", "/sign-in/google", 200],
  ["POST", "/sign-out", 401],
  ["POST", "/enroll/google", 404],
  // The body is read before the invitation, but the session before the body.
  ["POST", "/enroll/password", 400],
  ["POST", "/methods/google", 401],
  ["POST", "/methods/password", 401],
  ["POST", "/methods/unlink", 401],
  ["POST", "/recovery/request", 400],
  ["POST", "/recovery/complete", 400],
  // Only these paths with exactly these methods are open.
  ["GET", "/sign-in/email", 403],
  ["HEAD", "/methods", 403],
  ["POST", "/callback/google", 403],
  ["POST", "/sign-out/", 403],
  ["POST", "/Sign-Out", 403],
  ["POST", "/sign%2Dout", 403],
])(
  "a stranger's %s %s answers %i, and a refusal says nothing else",
  async (method, path, status) => {
    const { f } = await academy();
    const body = method === "POST" ? { body: "no JSON" } : {};
    const response = await f.request("/api/auth" + path, { method, ...body });
    expect(response.status).toBe(status);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    if (status === 200) return;
    expect(await response.text()).toBe("");
    expect(response.headers.has("content-type")).toBe(false);
    expect(response.headers.getSetCookie()).toEqual([]);
  },
);

test("signing out answers without a body and passes on each cookie by itself", async () => {
  const { f } = await academy();
  const cookie = await cookieFor(f, "mei", "members");
  const response = await f.request("/api/auth/sign-out", post({}, cookie));
  expect(response.status).toBe(204);
  expect(await response.text()).toBe("");
  const cookies = response.headers.getSetCookie();
  expect(cookies.length).toBeGreaterThan(1);
  for (const one of cookies) expect(one).toMatch(/^__Host-members\.[^,]+; Max-Age=0; /u);
});

test("a missing secret refuses every request before a session or a count is written", async () => {
  const { f } = await academy();
  const { entries, written } = captureLogs();
  const { MEMBERS_AUTH_SECRET: _, ...incomplete } = f.env;
  const start = () =>
    new Request(f.env.ORIGINS.members + "/api/auth/sign-in/google", {
      method: "POST",
      headers: { "x-academy-site": "members", origin: f.env.ORIGINS.members },
    });
  const refused = await api.fetch(start(), incomplete);
  expect(refused.status).toBe(500);
  expect(await refused.text()).toBe("");
  expect(refused.headers.get("cache-control")).toBe("private, no-store");
  expect(refused.headers.getSetCookie()).toEqual([]);
  expect(entries()).toMatchObject([{ operation: "Api.readBindings", failure: "Validation" }]);
  expect(written()).not.toContain(f.env.ADMIN_AUTH_SECRET);
  // The scheduled run fails with the names, so Cloudflare shows what is missing.
  await expect(api.scheduled(null, incomplete)).rejects.toThrow(
    "Missing or invalid bindings: MEMBERS_AUTH_SECRET",
  );
  for (const table of ["session", "verification", "rate_limits"])
    // Each table is an independent case.
    // oxlint-disable-next-line no-await-in-loop
    expect(await f.db.prepare(`SELECT count(*) AS n FROM ${table}`).first("n")).toBe(0);
  expect((await api.fetch(start(), f.env)).status).toBe(200);
  await expect(api.scheduled(null, incomplete)).rejects.toThrow("MEMBERS_AUTH_SECRET");
});

test("the identity of a request is a typed answer, and a fault is not called a refusal", async () => {
  const { f } = await academy();
  const cookie = await cookieFor(f, "mei", "members");
  const as = (portal: Portal, value = cookie) =>
    Identity.pipe(
      Effect.flatMap((identity) =>
        identity.current(
          new Request(f.env.ORIGINS[portal] + "/api/v1/me", { headers: { cookie: value } }),
          portal,
        ),
      ),
      Effect.provide(Identity.layer(f.env)),
    );
  const { me: known } = await Effect.runPromise(as("members"));
  expect(known).toMatchObject({ userId: "mei", portal: "members" });
  expect(await Effect.runPromise(Effect.flip(as("members", "")))).toMatchObject({
    tag: "Unauthenticated",
  });
  const { operations } = captureLogs();
  await f.db.prepare("ALTER TABLE roles RENAME TO away").run();
  const [read, methods] = await Promise.all([
    me(f, cookie, "members"),
    f.request("/api/auth/methods", { headers: { cookie } }),
  ]);
  expect(read.status).toBe(503);
  expect(await read.text()).toMatch(/^\{"_tag":"TemporaryFailure","requestId":"[\da-f-]{36}"\}$/u);
  expect([methods.status, await methods.text()]).toEqual([500, ""]);
  expect(new Set(operations())).toEqual(new Set(["Auth.methods", "Identity.me"]));
});
