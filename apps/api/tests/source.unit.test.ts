import { expect, test } from "vitest";
import { sourceOf } from "../src/limits";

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
