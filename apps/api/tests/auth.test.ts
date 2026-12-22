import type { Portal, Role } from "@bubblychinese/contracts";
import { expect, onTestFinished, test } from "vitest";
import { SESSION_SECONDS } from "../src/auth";
import { revokeAll } from "../src/session";
import { fixture, type Fixture } from "./fixture";

const password = "correct horse battery";

async function academy() {
  const f = await fixture();
  onTestFinished(f.dispose);
  const person = async (id: string, roles: Role[]) => {
    await f.seedUser(id);
    await f.seedPassword(id, password);
    if (roles.includes("member")) await f.seedStudent("student-" + id, id);
    await Promise.all(roles.map((role) => f.seedRole(id, role)));
  };
  await person("mei", ["member"]);
  await person("ines", ["admin", "teacher"]);
  return { f, person };
}
const post = (body: unknown, cookie = "", source = "192.0.2.1"): RequestInit => ({
  method: "POST",
  headers: { "content-type": "application/json", cookie, "x-academy-source": source },
  body: JSON.stringify(body),
});
const login = (f: Fixture, id: string, portal: Portal, secret = password, source?: string) =>
  f.request(
    "/api/auth/sign-in/email",
    post({ email: " " + id.toUpperCase() + "@example.test ", password: secret }, "", source),
    portal,
  );
async function cookieFor(f: Fixture, id: string, portal: Portal) {
  const response = await login(f, id, portal);
  expect(response.status).toBe(204);
  const [cookie = ""] = response.headers.getSetCookie();
  expect(cookie).toMatch(new RegExp("^__Host-" + portal + "\\.session_token=", "u"));
  for (const attribute of ["Secure", "HttpOnly", "SameSite=Lax", "Path=/"])
    expect(cookie.toLowerCase()).toContain(attribute.toLowerCase());
  expect(cookie).not.toMatch(/domain=/iu);
  return cookie.split(";", 1).join("");
}
const me = (f: Fixture, cookie: string, portal: Portal) =>
  f.request("/api/v1/me", { headers: { cookie } }, portal);

test("no signup through native routes", async () => {
  const { f } = await academy();
  const attempts = await Promise.all([
    f.request("/api/auth/sign-up/email", post({ email: "x@example.test", password, name: "X" })),
    f.request("/api/auth/sign-in/social", post({ provider: "google", requestSignUp: true })),
    f.request("/api/auth/sign-in/social", post({ provider: "google", idToken: { token: "x" } })),
    f.request("/api/auth/get-session"),
    f.request("/api/auth/update-user", post({ name: "X" })),
  ]);
  expect(attempts.map((response) => response.status)).toEqual([403, 403, 403, 403, 403]);
  expect(await f.db.prepare("SELECT count(*) AS n FROM user").first("n")).toBe(2);
});

test("google sign-in requests identity only and returns to its own portal", async () => {
  const { f } = await academy();
  const response = await f.request(
    "/api/auth/sign-in/social",
    post({ provider: "google" }),
    "admin",
  );
  expect(response.status).toBe(200);
  const url = new URL(response.headers.get("location") ?? "");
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
  const [member, staff] = await Promise.all([
    cookieFor(f, "mei", "members"),
    cookieFor(f, "ines", "admin"),
  ]);
  const [memberMe, staffMe] = await Promise.all([me(f, member, "members"), me(f, staff, "admin")]);
  expect(await memberMe.json()).toEqual({
    userId: "mei",
    portal: "members",
    roles: ["member"],
    studentId: "student-mei",
    teacherId: null,
  });
  expect(await staffMe.json()).toMatchObject({ userId: "ines", roles: ["admin", "teacher"] });
  expect((await login(f, "mei", "admin")).status).toBe(403);
  expect((await login(f, "ines", "members")).status).toBe(403);
});

test("sessions cannot cross hosts", async () => {
  const { f, person } = await academy();
  await person("both", ["member", "teacher"]);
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
  const staff = await cookieFor(f, "ines", "admin");
  // Sessions start on the real clock, slightly after the fixture clock.
  const margin = 60_000;
  f.advance(SESSION_SECONDS.admin * 1000 - margin);
  expect((await me(f, staff, "admin")).status).toBe(200);
  f.advance(margin * 2);
  expect((await me(f, staff, "admin")).status).toBe(401);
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
  await revokeAll(f.db, "mei");
  expect((await me(f, second, "members")).status).toBe(401);
  const third = await cookieFor(f, "mei", "members");
  await f.db.prepare("UPDATE students SET status='suspended' WHERE user_id='mei'").run();
  expect((await me(f, third, "members")).status).toBe(401);
  expect((await login(f, "mei", "members")).status).toBe(403);
});

test("repeated guesses are throttled per address and reset", async () => {
  const { f } = await academy();
  const statuses: number[] = [];
  for (let guess = 0; guess < 11; guess += 1)
    statuses.push(
      // Attempts must be counted in order.
      // oxlint-disable-next-line no-await-in-loop
      (await login(f, "mei", "members", "wrong password " + guess, "192.0.2." + guess)).status,
    );
  expect(statuses).toEqual([...Array.from({ length: 10 }, () => 401), 429]);
  expect((await login(f, "ines", "admin")).status).toBe(204);
  f.advance(10 * 60_000);
  expect((await login(f, "mei", "members")).status).toBe(204);
  const keys = await f.db.prepare("SELECT key FROM rate_limits").all();
  expect(JSON.stringify(keys.results)).not.toContain("example.test");
});
