// Generated from the contracts by apps/api/tests/answers.test.ts. Don't edit it. Run
// pnpm --filter @bubblychinese/api exec vitest run tests/answers.test.ts -u
import type { Checks, Route } from "../routes";
import { is } from "../shape";

const shape1 = { text: { trimmed: "already", min: 1, max: 254, pattern: /^[^\s@\p{Cc}\p{DI}]+@[^\s@\p{Cc}\p{DI}]+\.[^\s@\p{Cc}\p{DI}]+$/u } } as const;
const shape2 = { fields: { website: "string", filledMs: "number" } } as const;
const shape3 = { oneOf: [{ fields: { _tag: ["Validation"], requestId: "string" } }, { fields: { _tag: ["Unauthenticated"], requestId: "string" } }, { fields: { _tag: ["Forbidden"], requestId: "string" } }, { fields: { _tag: ["NotFound"], requestId: "string" } }, { fields: { _tag: ["Conflict"], requestId: "string", warnings: { optional: { list: ["outside-hours", "notice", "horizon", "appointment", "no-lesson", "late"] } } } }, { fields: { _tag: ["Throttled"], requestId: "string" } }, { fields: { _tag: ["TemporaryFailure"], requestId: "string" } }] } as const;
const shape4 = { list: { fields: { from: "number", to: "number" } } } as const;
const shape5 = { text: { trimmed: "already", min: 1, max: 80, pattern: /^[^\p{Cc}\u2028\u2029\u061C\u180E\u200B\u200E\u200F\u202A-\u202E\u2060-\u2069\uFEFF]*$/u } } as const;
const shape6 = { orNull: { text: { trimmed: "already", min: 1, max: 1000, pattern: /^[^\0-\x08\x0B\x0C\x0E-\x1F\x7F-\x9F\u061C\u180E\u200B\u200E\u200F\u202A-\u202E\u2060-\u2069\uFEFF]*$/u } } } as const;
const shape7 = { text: { pattern: /^[A-Za-z][\w+/-]{1,59}$/u } } as const;
const shape8 = ["holding", "booked", "cancelled", "failed"] as const;
const shape9 = { fields: { kind: ["call", "trial"], startsAt: "number", endsAt: "number", timezone: "string", state: shape8, changing: { orNull: ["move", "cancel"] }, freeUntil: "number", payment: { orNull: ["open", "paid"] }, usedUp: "boolean" } } as const;

export const answers = {
  "POST /api/v1/guest/orders": {
    input: is({ fields: { body: { fields: { name: { text: { trimmed: "already", min: 1, max: 120 } }, email: shape1, packageId: ["pack-6", "pack-10", "pack-24"], method: ["wise", "paypal", "bank"], form: shape2 } }, key: { text: { min: 8, max: 100 } } } }),
    output: is({ fields: { reference: "string" } }),
    failure: is(shape3),
  },
  "GET /api/v1/guest/terms": {
    input: is({ fields: {} }),
    output: is({ fields: { lastStart: "number", cutoffHours: "number" } }),
    failure: is(shape3),
  },
  "GET /api/v1/guest/times": {
    input: is({ fields: { query: { fields: { kind: ["call", "trial"], from: { number: { whole: true } }, to: { number: { whole: true } } } } } }),
    output: is(shape4),
    failure: is(shape3),
  },
  "POST /api/v1/guest/bookings": {
    input: is({ fields: { body: { oneOf: [{ fields: { kind: ["call"], name: shape5, email: shape1, goals: shape6, timezone: shape7, startsAt: { number: { whole: true } }, form: shape2 } }, { fields: { kind: ["trial"], name: shape5, email: shape1, goals: shape6, timezone: shape7, startsAt: { number: { whole: true } }, method: ["wise", "paypal", "bank"], form: shape2 } }] }, key: { text: { min: 8, max: 100 } } } }),
    output: is({ fields: { link: "string", startsAt: "number", state: shape8 } }),
    failure: is(shape3),
  },
  "POST /api/v1/guest/booking": {
    input: is({ fields: { body: { fields: { token: { text: { max: 200 } } } } } }),
    output: is(shape9),
    failure: is(shape3),
  },
  "POST /api/v1/guest/booking/times": {
    input: is({ fields: { body: { fields: { token: { text: { max: 200 } }, from: { number: { whole: true } }, to: { number: { whole: true } } } } } }),
    output: is(shape4),
    failure: is(shape3),
  },
  "POST /api/v1/guest/booking/move": {
    input: is({ fields: { body: { fields: { token: { text: { max: 200 } }, startsAt: { number: { whole: true } } } }, key: { text: { min: 8, max: 100 } } } }),
    output: is(shape9),
    failure: is(shape3),
  },
  "POST /api/v1/guest/booking/cancel": {
    input: is({ fields: { body: { fields: { token: { text: { max: 200 } }, acceptLate: "boolean" } }, key: { text: { min: 8, max: 100 } } } }),
    output: is(shape9),
    failure: is(shape3),
  },
} as const satisfies Partial<Checks<Route>>;
