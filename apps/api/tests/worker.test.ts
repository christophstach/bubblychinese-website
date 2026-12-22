import { expect, onTestFinished, test } from "vitest";
import { builtWorker, ORIGINS } from "./worker";

test("the built Worker starts on workerd and denies anonymous reads", async () => {
  const worker = await builtWorker();
  onTestFinished(() => worker.dispose());
  const response = await worker.dispatchFetch(ORIGINS.members + "/api/v1/me", {
    headers: { "x-academy-site": "members" },
  });
  expect(response.status).toBe(401);
  expect(await response.json()).toMatchObject({ _tag: "Unauthenticated" });
});
