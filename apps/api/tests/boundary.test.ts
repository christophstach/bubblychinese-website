import { handle } from "../src/index";
import { expect, onTestFinished, test } from "vitest";
import { fixture } from "./fixture";
test.each([
  ["admin", "me", "GET"],
  ["members", "me", "POST"],
  ["members", "staff/students", "GET"],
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
