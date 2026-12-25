import type { RateLimit } from "@cloudflare/workers-types";
import { REQUEST_LIMIT } from "../../../infra/src/stage";

// Counts like Cloudflare's binding, but on the clock of the test.
export function localRateLimit(now: () => number): RateLimit {
  const windows = new Map<string, { count: number; endsAt: number }>();
  return {
    limit: ({ key }) => {
      const open = windows.get(key);
      const current =
        open !== undefined && now() < open.endsAt
          ? open
          : { count: 0, endsAt: now() + REQUEST_LIMIT.period * 1000 };
      windows.set(key, current);
      if (current.count >= REQUEST_LIMIT.limit) return Promise.resolve({ success: false });
      current.count += 1;
      return Promise.resolve({ success: true });
    },
  };
}
