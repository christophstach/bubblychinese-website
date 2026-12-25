import type { Site } from "@bubblychinese/contracts";
import { expect, test } from "vitest";
import { forward } from "../src/index";

// Vitest types it as `any`.
const ANY_TEXT: unknown = expect.any(String);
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
test("a sign-in keeps its status and each cookie, and never sends a sibling's", async () => {
  const allowedCookies = [
    "__Host-members.session_token=a.b; Path=/; Expires=Fri, 01 Jan 2027 00:00:00 GMT; Secure",
    "__Host-members.attempt=; Path=/; Max-Age=0; Secure",
  ];
  const request = new Request(origin + "/api/auth/sign-in/email", {
    method: "POST",
    body: "{}",
    headers: { origin, cookie: "__Host-admin.session_token=c; __Host-members.attempt=d" },
  });
  const response = await forward(request, "members", origin, {
    fetch(forwarded) {
      expect(forwarded.headers.get("cookie")).toBe("__Host-members.attempt=d");
      return Promise.resolve(
        new Response(null, {
          status: 204,
          headers: allowedCookies.map((cookie): [string, string] => ["set-cookie", cookie]),
        }),
      );
    },
  });
  expect(response.status).toBe(204);
  expect(response.headers.getSetCookie()).toEqual(allowedCookies);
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

const KIB = 1024;
const LARGEST = { public: 16 * KIB, members: 256 * KIB, admin: 256 * KIB };
const CHUNK = 1000;
// Without a declared length, like a chunked upload. Says how much of it was read.
function upload(bytes: number) {
  const seen = { read: 0, cancelled: false };
  const stream = new ReadableStream<Uint8Array<ArrayBuffer>>(
    {
      pull(controller) {
        const size = Math.min(CHUNK, bytes - seen.read);
        if (size === 0) {
          controller.close();
          return;
        }
        controller.enqueue(new Uint8Array(size).fill(seen.read / CHUNK));
        seen.read += size;
      },
      cancel() {
        seen.cancelled = true;
      },
    },
    { highWaterMark: 0 },
  );
  return { stream, seen };
}
const send = async (
  site: Site,
  url: string,
  body: BodyInit,
  headers: Record<string, string> = {},
) => {
  const received: Uint8Array[] = [];
  const response = await forward(
    // Node asks for duplex if the body is a stream.
    new Request(origin + url, {
      method: "POST",
      body,
      headers: { origin, ...headers },
      ...(body instanceof ReadableStream ? { duplex: "half" } : {}),
    }),
    site,
    origin,
    {
      async fetch(request) {
        received.push(new Uint8Array(await request.arrayBuffer()));
        return new Response(null, { status: 204 });
      },
    },
  );
  return { response, received };
};

test.each([
  ["public", "/api/v1/guest/orders"],
  ["members", "/api/v1/member/lessons"],
  ["admin", "/api/v1/admin/hours"],
] as const)(
  "the largest body for %s passes unchanged, one byte more never leaves",
  async (site, url) => {
    const max = LARGEST[site];
    const whole = await send(site, url, new Uint8Array(max).fill(7), {
      "content-length": String(max),
    });
    expect(whole.response.status).toBe(204);
    expect(whole.received).toEqual([new Uint8Array(max).fill(7)]);
    const streamed = await send(site, url, upload(max).stream);
    expect(streamed.response.status).toBe(204);
    expect(streamed.received).toEqual([
      new Uint8Array(await new Response(upload(max).stream).arrayBuffer()),
    ]);

    const { stream, seen } = upload(max + 1);
    const undeclared = await send(site, url, stream);
    expect(seen).toEqual({ read: max + 1, cancelled: true });
    const declared = await send(site, url, new Uint8Array(max + 1), {
      "content-length": String(max + 1),
    });
    for (const { response, received } of [undeclared, declared]) {
      expect(received).toHaveLength(0);
      expect(response.status).toBe(400);
      expect(response.headers.get("cache-control")).toBe("private, no-store");
      // oxlint-disable-next-line no-await-in-loop -- each answer is a case of its own
      expect(await response.json()).toEqual({
        _tag: "Validation",
        requestId: ANY_TEXT,
      });
    }
  },
);

test("a declared length is refused unread, and an endless upload soon after the limit", async () => {
  const promised = upload(CHUNK);
  const { response } = await send("public", "/api/v1/guest/orders", promised.stream, {
    "content-length": String(LARGEST.public + 1),
  });
  expect(response.status).toBe(400);
  expect(promised.seen).toEqual({ read: 0, cancelled: true });
  // A length that is too small doesn't help either.
  const endless = upload(Number.MAX_SAFE_INTEGER);
  const lied = await send("public", "/api/v1/guest/orders", endless.stream, {
    "content-length": "1",
  });
  expect(lied.response.status).toBe(400);
  expect(lied.received).toHaveLength(0);
  expect(endless.seen.cancelled).toBe(true);
  expect(endless.seen.read).toBeLessThanOrEqual(LARGEST.public + CHUNK);
});

test("signing in refuses a large body with the status alone", async () => {
  const body = new Uint8Array(LARGEST.members + 1);
  const { response, received } = await send("members", "/api/auth/sign-in/email", body);
  expect(received).toHaveLength(0);
  expect(response.status).toBe(400);
  expect(await response.text()).toBe("");
});
