import { expect, test } from "vitest";
import { handle } from "../src/index";
const origins = {
  members: "https://members.invalid",
  admin: "https://admin.invalid",
  public: "https://public.invalid",
};
test.each([
  ["admin", "me", "GET"],
  ["members", "me", "POST"],
  ["members", "staff/students", "GET"],
  ["", "me", "GET"],
] as const)("rejects forged callers and sibling origins %s %s %s", async (site, path, method) => {
  const response = await handle(
    new Request(origins.members + "/api/v1/" + path, {
      method,
      headers: { "x-academy-site": site, origin: origins.admin },
    }),
    { STAGE: "test", ORIGINS: origins },
  );
  expect(response.status).toBe(403);
  expect(response.headers.get("cache-control")).toBe("private, no-store");
});
