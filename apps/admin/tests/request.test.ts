import { answers as admin } from "@bubblychinese/contracts/answers/admin";
import { answers as portal } from "@bubblychinese/contracts/answers/portal";
import { createRequest, pick, portalClient, webAddress } from "@bubblychinese/portal-ui/client";
import { afterEach, expect, test, vi } from "vitest";

const request = createRequest({ ...portal, ...admin });
const sent = vi.fn<typeof fetch>();
const answer = (status: number, body: unknown = {}) => {
  vi.stubGlobal("fetch", sent.mockResolvedValue(Response.json(body, { status })));
};
afterEach(() => {
  sent.mockReset();
  vi.unstubAllGlobals();
});

const failed = (failure: string) => ({ ok: false, failure });

test("a request fills in the path and the search", async () => {
  answer(200);
  const search = { params: { id: "a/b?c" }, query: { lastDay: "2027-01-31" } };
  await request("GET /api/v1/admin/packages/:id/lessons-beyond", search);
  expect(sent.mock.lastCall?.[0]).toBe(
    "/api/v1/admin/packages/a%2Fb%3Fc/lessons-beyond?lastDay=2027-01-31",
  );
  await request("GET /api/v1/admin/lessons", { query: { from: 1, to: 2 } });
  expect(sent.mock.lastCall?.[0]).toBe("/api/v1/admin/lessons?from=1&to=2");
  await request("GET /api/v1/admin/students", { query: {} });
  expect(sent.mock.lastCall?.[0]).toBe("/api/v1/admin/students");
  expect(sent.mock.lastCall?.[1]).not.toHaveProperty("body");
});

test("a change sends its method, its key and what was entered", async () => {
  answer(200);
  const change = { params: { id: "o1" }, body: { reason: "Typo" }, key: "key-12345" };
  await request("POST /api/v1/admin/orders/:id/cancel", change);
  expect(sent.mock.lastCall).toMatchObject([
    "/api/v1/admin/orders/o1/cancel",
    { method: "POST", body: '{"reason":"Typo"}', headers: { "idempotency-key": "key-12345" } },
  ]);
  await request("PATCH /api/v1/admin/calendar", { body: { calendarId: "c" } });
  expect(sent.mock.lastCall?.[1]).toMatchObject({ method: "PATCH" });
  expect(sent.mock.lastCall?.[1]?.headers).not.toHaveProperty("idempotency-key");
});

test("a refusal and an answer of another shape are failures", async () => {
  answer(404);
  expect(await request("GET /api/v1/me", {})).toEqual(failed("NotFound"));
  const me = { userId: "u", portal: "admin", roles: ["admin"], studentId: null };
  answer(200, me);
  expect(await request("GET /api/v1/me", {})).toEqual({ ok: true, value: me });
  answer(200, { ...me, roles: ["owner"] });
  expect(await request("GET /api/v1/me", {})).toEqual(failed("TemporaryFailure"));
  answer(200, []);
  expect(await pick(request("GET /api/v1/admin/orders", {}), ([order]) => order)).toEqual(
    failed("TemporaryFailure"),
  );
});

test("invalid auth payloads stay local", async () => {
  answer(200);
  const invalid = failed("Validation");
  const [email, password] = ["mei@example.test", "correct horse battery"];
  expect(
    await request("POST /api/auth/sign-in/email", { body: { email: "mei", password } }),
  ).toEqual(invalid);
  expect(
    await request("POST /api/auth/methods/password", { body: { password: "too short" } }),
  ).toEqual(invalid);
  expect(
    await request("POST /api/auth/enroll/password", { body: { password, name: " " } }),
  ).toEqual(invalid);
  // @ts-expect-error A method that doesn't exist.
  expect(await request("POST /api/auth/methods/unlink", { body: { method: "x" } })).toEqual(
    invalid,
  );
  // @ts-expect-error The password is missing.
  expect(await request("POST /api/auth/sign-in/email", { body: { email } })).toEqual(invalid);
  expect(sent).not.toHaveBeenCalled();
});

test("valid auth payloads are sent as typed, and success has no value", async () => {
  sent.mockImplementation(() => Promise.resolve(new Response(null, { status: 204 })));
  vi.stubGlobal("fetch", sent);
  // The API removes the space that phones add.
  const body = { email: "mei@example.test ", password: "x" };
  expect(await request("POST /api/auth/sign-in/email", { body })).toEqual({
    ok: true,
    value: undefined,
  });
  expect(sent.mock.lastCall).toMatchObject([
    "/api/auth/sign-in/email",
    { method: "POST", body: JSON.stringify(body), credentials: "same-origin" },
  ]);
  const password = "correct horse battery";
  for (const enrolled of [{ password }, { password, name: "Ines" }])
    // oxlint-disable-next-line no-await-in-loop -- one after the other
    expect(await request("POST /api/auth/enroll/password", { body: enrolled })).toMatchObject({
      ok: true,
    });
  expect(await portalClient.signOut()).toEqual({ ok: true, value: true });
});

test("a foreign Google URL is refused", async () => {
  for (const url of [
    "https://evil.example/x",
    "https://accounts.google.com.evil.example/",
    "https://accounts.google.com@evil.example/",
    "https://accounts.google.com",
    "http://accounts.google.com/",
    "//accounts.google.com/",
    " https://accounts.google.com/",
    "javascript:alert(1)//https://accounts.google.com/",
    "",
    null,
    ["https://accounts.google.com/"],
  ]) {
    answer(200, { url });
    // oxlint-disable-next-line no-await-in-loop -- each takes the answer prepared for it
    const result = await request("POST /api/auth/sign-in/google", { body: {} });
    expect(result).toEqual(failed("TemporaryFailure"));
  }
  answer(200, "https://accounts.google.com/");
  expect(await portalClient.startGoogle("methods")).toEqual(failed("TemporaryFailure"));
  const url = "https://accounts.google.com/o/oauth2/v2/auth?state=x";
  answer(200, { url });
  expect(await portalClient.startGoogle("enroll")).toEqual({ ok: true, value: url });
  expect(sent.mock.lastCall?.[0]).toBe("/api/auth/enroll/google");
  answer(200, { url });
  expect(await portalClient.startGoogle("sign-in")).toEqual({ ok: true, value: url });
  expect(sent.mock.lastCall).toMatchObject(["/api/auth/sign-in/google", { body: "{}" }]);
  answer(200, { url });
  expect(await portalClient.startGoogle("sign-in", "/packages")).toEqual({ ok: true, value: url });
  expect(sent.mock.lastCall).toMatchObject([
    "/api/auth/sign-in/google",
    { body: '{"next":"/packages"}' },
  ]);
});

test("a malformed answer to a sign-in question is a failure", async () => {
  answer(200, { google: true });
  expect(await request("GET /api/auth/methods", {})).toEqual(failed("TemporaryFailure"));
  // An answer that should be empty isn't.
  answer(200, { ok: true });
  expect(await request("POST /api/auth/sign-out", {})).toEqual(failed("TemporaryFailure"));
  answer(500);
  expect(await request("GET /api/auth/methods", {})).toEqual(failed("TemporaryFailure"));
});

test("only a conflict with known warnings can be confirmed", async () => {
  const move = {
    params: { id: "l" },
    body: { startsAt: 1, acceptedWarnings: [], reason: null },
    key: "key-12345",
  };
  const ask = () => request("POST /api/v1/admin/lessons/:id/move", move);
  const conflict = { _tag: "Conflict", requestId: "r" };
  answer(409, { ...conflict, warnings: ["late"] });
  expect(await ask()).toEqual({ ...failed("Conflict"), warnings: ["late"] });
  for (const body of [
    conflict,
    { ...conflict, warnings: [] },
    { ...conflict, warnings: ["late", "unknown"] },
    { ...conflict, warnings: "late" },
    null,
  ]) {
    answer(409, body);
    // oxlint-disable-next-line no-await-in-loop -- each takes the answer prepared for it
    expect(await ask()).toEqual(failed("Conflict"));
  }
  answer(400, { ...conflict, warnings: ["late"] });
  expect(await ask()).toEqual(failed("Validation"));
});

test("only a web address becomes a link", () => {
  expect(webAddress("https://zoom.example/1")).toBe("https://zoom.example/1");
  expect(webAddress("javascript:alert(1)")).toBeNull();
  expect(webAddress("")).toBeNull();
  expect(webAddress(null)).toBeNull();
});

// Never called. The type check fails if one of these mistakes is no longer noticed.
export const mistakes = () => [
  // @ts-expect-error The path doesn't exist.
  request("GET /api/v1/admin/oders", {}),
  // @ts-expect-error The path exists, but not with this method.
  request("POST /api/v1/me", {}),
  // @ts-expect-error The ID is missing.
  request("GET /api/v1/admin/orders/:id", {}),
  // @ts-expect-error The key is missing.
  request("POST /api/v1/admin/students/:id/delete", { params: { id: "s" } }),
  // @ts-expect-error This one takes no key.
  request("PATCH /api/v1/admin/calendar", { body: { calendarId: "c" }, key: "key-12345" }),
  // @ts-expect-error A calendar is chosen by its ID.
  request("PATCH /api/v1/admin/calendar", { body: { name: "c" } }),
  // @ts-expect-error The end of the range is missing.
  request("GET /api/v1/admin/lessons", { query: { from: 1 } }),
  // @ts-expect-error Browsers open this one themselves.
  request("GET /api/auth/callback/google", {}),
];
