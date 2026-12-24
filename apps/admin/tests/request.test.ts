import { request } from "@bubblychinese/portal-ui/client";
import { afterEach, expect, test, vi } from "vitest";

const sent = vi.fn<typeof fetch>();
const answer = (status: number, body: unknown = {}) => {
  vi.stubGlobal("fetch", sent.mockResolvedValue(Response.json(body, { status })));
};
afterEach(() => {
  sent.mockReset();
  vi.unstubAllGlobals();
});
const yes = () => true;

test("a request fills in the path and the search", async () => {
  answer(200);
  const search = { params: { id: "a/b?c" }, query: { lastDay: "2027-01-31" } };
  await request("GET /api/v1/admin/packages/:id/lessons-beyond", search, yes);
  expect(sent.mock.lastCall?.[0]).toBe(
    "/api/v1/admin/packages/a%2Fb%3Fc/lessons-beyond?lastDay=2027-01-31",
  );
  await request("GET /api/v1/admin/lessons", { query: { from: 1, to: 2 } }, yes);
  expect(sent.mock.lastCall?.[0]).toBe("/api/v1/admin/lessons?from=1&to=2");
  await request("GET /api/v1/admin/students", { query: {} }, yes);
  expect(sent.mock.lastCall?.[0]).toBe("/api/v1/admin/students");
  expect(sent.mock.lastCall?.[1]).not.toHaveProperty("body");
});

test("a change sends its method, its key and what was entered", async () => {
  answer(200);
  const change = { params: { id: "o1" }, body: { reason: "Typo" }, key: "key-12345" };
  await request("POST /api/v1/admin/orders/:id/cancel", change, yes);
  expect(sent.mock.lastCall).toMatchObject([
    "/api/v1/admin/orders/o1/cancel",
    { method: "POST", body: '{"reason":"Typo"}', headers: { "idempotency-key": "key-12345" } },
  ]);
  await request("PATCH /api/v1/admin/calendar", { body: { calendarId: "c" } }, yes);
  expect(sent.mock.lastCall?.[1]).toMatchObject({ method: "PATCH" });
  expect(sent.mock.lastCall?.[1]?.headers).not.toHaveProperty("idempotency-key");
});

test("a refusal and an answer that can't be read are failures", async () => {
  answer(404);
  expect(await request("GET /api/v1/me", {}, yes)).toEqual({ ok: false, failure: "NotFound" });
  answer(200);
  expect(await request("GET /api/v1/me", {}, () => null)).toEqual({
    ok: false,
    failure: "TemporaryFailure",
  });
});

// Never called. The type check fails if one of these mistakes is no longer noticed.
export const mistakes = () => [
  // @ts-expect-error The path doesn't exist.
  request("GET /api/v1/admin/oders", {}, yes),
  // @ts-expect-error The path exists, but not with this method.
  request("POST /api/v1/me", {}, yes),
  // @ts-expect-error The ID is missing.
  request("GET /api/v1/admin/orders/:id", {}, yes),
  // @ts-expect-error The key is missing.
  request("POST /api/v1/admin/students/:id/delete", { params: { id: "s" } }, yes),
  // @ts-expect-error This one takes no key.
  request("PATCH /api/v1/admin/calendar", { body: { calendarId: "c" }, key: "key-12345" }, yes),
  // @ts-expect-error A calendar is chosen by its ID.
  request("PATCH /api/v1/admin/calendar", { body: { name: "c" } }, yes),
  // @ts-expect-error The end of the range is missing.
  request("GET /api/v1/admin/lessons", { query: { from: 1 } }, yes),
];
