import { createHash } from "node:crypto";
import { expect, test } from "vitest";
import { withHashes } from "../prerender.ts";

const POLICY = "default-src 'self'; script-src 'self' 'nonce-abc+/='; object-src 'none'";
const hashOf = (code: string) => `'sha256-${createHash("sha256").update(code).digest("base64")}'`;

test("allows exactly the scripts written into the page", () => {
  const { html, policy } = withHashes(
    '<script nonce="abc+/=">one()</script>' +
      '<script nonce="abc+/=" class="$tsr">two()\n</script>' +
      '<script nonce="abc+/=">one()</script>' +
      '<script type="application/ld+json" nonce="abc+/=">{}</script>' +
      '<script type="module" nonce="abc+/=" src="/app.js" async></script>',
    POLICY,
  );
  expect(html).not.toContain("nonce");
  expect(policy).toBe(
    `default-src 'self'; script-src 'self' ${hashOf("one()")} ${hashOf("two()\n")}; object-src 'none'`,
  );
});

test("stops the build when a page would keep its nonce", () => {
  expect(() => withHashes("<p data-key='abc+/='></p>", POLICY)).toThrow("unknown place");
  expect(() => withHashes("<p></p>", "default-src 'self'")).toThrow("no nonce");
});
