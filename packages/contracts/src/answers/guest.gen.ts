// Generated from the contracts by apps/api/tests/answers.test.ts. Don't edit it. Run
// pnpm --filter @bubblychinese/api exec vitest run tests/answers.test.ts -u
import type { Route } from "../routes";
import type { Shape } from "../shape";

const shape1 = { fields: { from: "number", to: "number" } } as const;
const shape2 = { fields: { kind: ["call","trial"], startsAt: "number", endsAt: "number", timezone: "string", state: ["holding","booked","cancelled","failed"], changing: { orNull: ["move","cancel"] }, freeUntil: "number", payment: { orNull: ["open","paid"] }, usedUp: "boolean" } } as const;

export const answers = {
  "POST /api/v1/guest/orders": { fields: { reference: "string" } },
  "GET /api/v1/guest/terms": { fields: { lastStart: "number", cutoffHours: "number" } },
  "GET /api/v1/guest/times": { list: shape1 },
  "POST /api/v1/guest/bookings": { fields: { link: "string", startsAt: "number", state: ["holding","booked","cancelled","failed"] } },
  "POST /api/v1/guest/booking": shape2,
  "POST /api/v1/guest/booking/times": { list: shape1 },
  "POST /api/v1/guest/booking/move": shape2,
  "POST /api/v1/guest/booking/cancel": shape2,
} as const satisfies Partial<Record<Route, Shape>>;
