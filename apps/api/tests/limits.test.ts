import { expect, test } from "vitest";
import { sourceOf } from "../src/limits";
import { sorted, website } from "./visitors";

const NETWORK = "2001:db8:0:0::/64";
test.each([
  // Written in full, shortened, in upper case, and at the end of the network.
  ["2001:0db8:0000:0000:0000:0000:0000:0001", NETWORK],
  ["2001:db8::1", NETWORK],
  ["2001:DB8::ABCD", NETWORK],
  ["2001:db8::", NETWORK],
  ["2001:db8::ffff:ffff:ffff:ffff", NETWORK],
  ["2001:db8:0:0:1::", NETWORK],
  ["2001:db8::192.0.2.1", NETWORK],
  // Other networks.
  ["2001:db8:0:1::1", "2001:db8:0:1::/64"],
  ["2001:db8:1::1", "2001:db8:1:0::/64"],
  ["::1", "0:0:0:0::/64"],
  // An IPv4 address in IPv6 form.
  ["::ffff:203.0.113.5", "203.0.113.5"],
  ["::FFFF:CB00:7105", "203.0.113.5"],
  ["0:0:0:0:0:ffff:cb00:7105", "203.0.113.5"],
  ["203.0.113.5", "203.0.113.5"],
  // No addresses.
  ["one", "one"],
  ["", ""],
  ["2001:db8::1::2", "2001:db8::1::2"],
  ["2001:db8::12345", "2001:db8::12345"],
  ["2001:db8::1]/[", "2001:db8::1]/["],
  ["fe80::1%eth0", "fe80::1%eth0"],
  ["203.0.113.5:80", "203.0.113.5:80"],
])("the source %s counts as %s", (source, counted) => {
  const headers = { "x-academy-source": source };
  expect(sourceOf(new Request("https://api.example.test", { headers }))).toBe(counted);
});

test("without a source, everybody counts as one", () => {
  expect(sourceOf(new Request("https://api.example.test"))).toBe("unknown");
});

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
