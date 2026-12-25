import { handle } from "../src/index";
import { expect, onTestFinished, test } from "vitest";
import { warmUpRoutes } from "../src/http";
import { decodeBindings } from "../src/runtime";
import { fixture } from "./fixture";
test.each([
  ["admin", "me", "GET"],
  ["members", "me", "POST"],
  ["members", "admin/students", "GET"],
  ["", "me", "GET"],
] as const)("rejects forged callers and sibling origins %s %s %s", async (site, path, method) => {
  const f = await fixture();
  onTestFinished(f.dispose);
  const origins = f.env.ORIGINS;
  const response = await handle(
    new Request(origins.members + "/api/v1/" + path, {
      method,
      headers: { "x-academy-site": site, origin: origins.admin },
    }),
    f.env,
  );
  expect(response.status).toBe(403);
  expect(response.headers.get("cache-control")).toBe("private, no-store");
});

async function bindings() {
  const f = await fixture();
  onTestFinished(f.dispose);
  const { now: _, ...rest } = f.env;
  return rest;
}

test("bindings are complete without mail settings, and keep their capabilities", async () => {
  const local = await bindings();
  expect(decodeBindings({ ...local, UNKNOWN: "x" })).toEqual(local);
  const mail = {
    EMAIL: { send: () => Promise.resolve({ messageId: "1" }) },
    MAIL_FROM: "Ines <ines@example.test>",
    MAIL_REDIRECT: "inbox@example.test",
    ADMIN_EMAIL: "ines@example.test",
    PASSWORD_PEPPER_PREVIOUS: "previous",
  };
  const decoded = decodeBindings({ ...local, ...mail });
  expect(decoded).toMatchObject(mail);
  expect(decoded.DB).toBe(local.DB);
  expect(decoded.EMAIL).toBe(mail.EMAIL);
  expect(decoded.REQUEST_LIMIT).toBe(local.REQUEST_LIMIT);
});

const refusal = (input: unknown): string => {
  try {
    decodeBindings(input);
  } catch (error) {
    return String(error);
  }
  return "accepted";
};

test("a refused configuration names everything that is wrong, and no value", async () => {
  const { MAIL_SECRET: _, REQUEST_LIMIT: _limit, ...rest } = await bindings();
  const text = refusal({
    ...rest,
    DB: { prepare: "private-value" },
    EMAIL: { deliver: "private-value" },
    CALENDAR_SECRET: "",
    ORIGINS: { ...rest.ORIGINS, admin: "https://private-value.test/path" },
  });
  for (const name of [
    "MAIL_SECRET",
    "REQUEST_LIMIT",
    "DB",
    "EMAIL",
    "CALENDAR_SECRET",
    "ORIGINS.admin",
  ])
    expect(text).toContain(name);
  expect(text).not.toMatch(/private-value|members|PASSWORD_PEPPER/u);
  expect(refusal(null)).not.toBe("accepted");
});

test.each([
  ["public", "/api/v1/guest/orders"],
  ["public", "/api/v1/guest/bookings"],
  ["members", "/api/auth/recovery/request"],
  ["admin", "/api/auth/recovery/request"],
] as const)("rejects a foreign origin at public form %s %s", async (site, path) => {
  const f = await fixture();
  onTestFinished(f.dispose);
  const response = await handle(
    new Request(f.env.ORIGINS[site] + path, {
      method: "POST",
      headers: {
        "x-academy-site": site,
        origin: "https://evil.example",
        "content-type": "application/json",
      },
      body: JSON.stringify({}),
    }),
    f.env,
  );
  expect(response.status).toBe(403);
  expect(response.headers.get("cache-control")).toBe("private, no-store");
});

test("the request made while starting is refused before it reaches an operation", async () => {
  expect(await warmUpRoutes()).toBe(400);
});
