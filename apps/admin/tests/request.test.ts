import { answers as admin } from "@bubblychinese/contracts/answers/admin";
import { answers as portal } from "@bubblychinese/contracts/answers/portal";
import { createRequest, pick, webAddress } from "@bubblychinese/portal-ui/client";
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
];
