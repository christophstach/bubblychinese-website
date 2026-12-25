import { expect, test } from "vitest";
import { forward } from "../src/index";
const origin = "https://members.invalid";
const path = "/api/v1/me";
test("rejects forged callers and sibling origins", async () => {
  const api = { fetch: () => Promise.resolve(new Response()) };
  const unknownHost = await forward(
    new Request("https://other.invalid" + path),
    "members",
    origin,
    api,
  );
  const crossOriginPost = await forward(
    new Request(origin + path, { method: "POST", headers: { origin: "https://admin.invalid" } }),
    "members",
    origin,
    api,
  );
  const publicAdminRead = await forward(
    new Request(origin + "/api/v1/admin/students"),
    "public",
    origin,
    api,
  );
  expect([unknownHost.status, crossOriginPost.status, publicAdminRead.status]).toEqual([
    403, 403, 403,
  ]);
});
test("preserves an OAuth redirect and both cookies", async () => {
  const callback = origin + "/welcome";
  const request = new Request(origin + "/api/auth/callback/google?code=test", {
    headers: {
      "x-academy-site": "admin",
      "x-role": "owner",
      forwarded: "test",
      cookie: "__Host-members.state=test; __Host-admin.state=test",
    },
  });
  const redirect = await forward(request, "members", origin, {
    fetch(forwarded) {
      expect(forwarded.url).toBe(request.url);
      expect(forwarded.redirect).toBe("manual");
      expect(forwarded.headers.get("x-academy-site")).toBe("members");
      expect(forwarded.headers.get("cookie")).toBe("__Host-members.state=test");
      expect(forwarded.headers.has("x-role") || forwarded.headers.has("forwarded")).toBe(false);
      return Promise.resolve(
        new Response(null, {
          status: 302,
          headers: [
            ["location", callback],
            ["set-cookie", "a=1"],
            ["set-cookie", "b=2"],
          ],
        }),
      );
    },
  });
  expect(redirect.headers.getSetCookie()).toHaveLength(2);
  expect(redirect.headers.get("location")).toBe(callback);
  expect(redirect.headers.get("cache-control")).toBe("private, no-store");
});
test("passes on mutations and blocks external redirects", async () => {
  const response = await forward(
    new Request(origin + path, { method: "POST", body: "test", headers: { origin } }),
    "members",
    origin,
    {
      async fetch(request) {
        expect(request.method).toBe("POST");
        expect(request.headers.get("origin")).toBe(origin);
        expect(await request.text()).toBe("test");
        return Response.redirect("https://other.invalid");
      },
    },
  );
  expect(response.status).toBe(403);
});
test("reads the whole request even if the API doesn't", async () => {
  const request = new Request(origin + path, { method: "POST", body: "{}", headers: { origin } });
  let readBefore = false;
  await forward(request, "members", origin, {
    fetch() {
      readBefore = request.bodyUsed;
      return Promise.resolve(new Response(null, { status: 204 }));
    },
  });
  expect(readBefore).toBe(true);
});
