// Generated from the contracts by apps/api/tests/answers.test.ts. Don't edit it. Run
// pnpm --filter @bubblychinese/api exec vitest run tests/answers.test.ts -u
import type { Checks, Route } from "../routes";
import { is } from "../shape";

const shape1 = { list: ["outside-hours", "notice", "horizon", "appointment", "no-lesson", "late"] } as const;
const shape2 = { oneOf: [{ fields: { _tag: ["Validation"], requestId: "string" } }, { fields: { _tag: ["Unauthenticated"], requestId: "string" } }, { fields: { _tag: ["Forbidden"], requestId: "string" } }, { fields: { _tag: ["NotFound"], requestId: "string" } }, { fields: { _tag: ["Conflict"], requestId: "string", warnings: { optional: shape1 } } }, { fields: { _tag: ["Throttled"], requestId: "string" } }, { fields: { _tag: ["TemporaryFailure"], requestId: "string" } }] } as const;
const shape3 = { text: { trimmed: "later", max: 254, pattern: /^[^\s@]+@[^\s@]+\.[^\s@]+$/u } } as const;
const shape4 = { fields: { url: { text: { pattern: /^https:\/\/accounts\.google\.com\//u } } } } as const;
const shape5 = { fields: { id: "string", reference: "string", lessons: "number", weeks: "number", amountCents: "number", method: ["wise", "paypal", "bank"], instructions: "string" } } as const;
const shape6 = { fields: { id: "string", kind: ["call", "trial", "lesson"], startsAt: "number", endsAt: "number", timezone: "string", state: ["holding", "booked", "cancelled", "failed"], outcome: { orNull: ["attended", "missed", "late"] }, changing: { orNull: ["move", "cancel"] }, seriesId: { orNull: "string" }, covered: { orNull: ["package", "payment", "waiver"] }, outstanding: "boolean", freeUntil: "number", zoomUrl: { orNull: "string" } } } as const;
const shape7 = { list: shape6 } as const;
const shape8 = { text: { pattern: /^[A-Za-z][\w+/-]{1,59}$/u } } as const;
const shape9 = { text: { pattern: /^20\d{2}-\d{2}-\d{2}$/u } } as const;
const shape10 = { fields: { weekdays: { list: { number: { whole: true, min: 1, max: 7 } }, min: 1, max: 7 }, time: { text: { pattern: /^(?:[01]\d|2[0-3]):[0-5][05]$/u } }, firstDay: shape9, end: { oneOf: [{ fields: { count: { number: { whole: true, min: 1, max: 24 } } } }, { fields: { lastDay: shape9 } }] } } } as const;

export const answers = {
  "GET /api/v1/me": {
    input: is({ fields: {} }),
    output: is({ fields: { userId: "string", portal: ["members", "admin"], roles: { list: ["member", "admin"] }, studentId: { orNull: "string" } } }),
    failure: is(shape2),
  },
  "GET /api/auth/methods": {
    input: is({ fields: {} }),
    output: is({ fields: { google: "boolean", password: "boolean" } }),
    failure: is("nothing"),
  },
  "POST /api/auth/sign-in/email": {
    input: is({ fields: { body: { fields: { email: shape3, password: { text: { max: 128 } } } } } }),
    output: is("nothing"),
    failure: is("nothing"),
    changes: "session",
  },
  "POST /api/auth/sign-in/google": {
    input: is({ fields: { body: { fields: { next: { optional: { text: { max: 500 } } } } } } }),
    output: is(shape4),
    failure: is("nothing"),
  },
  "POST /api/auth/sign-out": {
    input: is({ fields: {} }),
    output: is("nothing"),
    failure: is("nothing"),
    changes: "session",
  },
  "POST /api/auth/enroll/google": {
    input: is({ fields: {} }),
    output: is(shape4),
    failure: is("nothing"),
  },
  "POST /api/auth/enroll/password": {
    input: is({ fields: { body: { fields: { password: { text: { min: 12, max: 128 } }, name: { optional: { text: { trimmed: "later", min: 1, max: 100 } } } } } } }),
    output: is("nothing"),
    failure: is("nothing"),
    changes: "data",
  },
  "POST /api/auth/methods/google": {
    input: is({ fields: {} }),
    output: is(shape4),
    failure: is("nothing"),
  },
  "POST /api/auth/methods/password": {
    input: is({ fields: { body: { fields: { password: { text: { min: 12, max: 128 } } } } } }),
    output: is("nothing"),
    failure: is("nothing"),
    changes: "data",
  },
  "POST /api/auth/methods/unlink": {
    input: is({ fields: { body: { fields: { method: ["google", "password"] } } } }),
    output: is("nothing"),
    failure: is("nothing"),
    changes: "data",
  },
  "POST /api/auth/recovery/request": {
    input: is({ fields: { body: { fields: { email: shape3, form: { fields: { website: "string", filledMs: "number" } } } } } }),
    output: is("nothing"),
    failure: is("nothing"),
  },
  "POST /api/auth/recovery/complete": {
    input: is({ fields: { body: { fields: { token: { text: { max: 100 } }, password: { text: { min: 12, max: 128 } } } } } }),
    output: is("nothing"),
    failure: is("nothing"),
    changes: "session",
  },
  "GET /api/v1/member/profile": {
    input: is({ fields: {} }),
    output: is({ fields: { id: "string", name: "string", email: "string" } }),
    failure: is(shape2),
  },
  "POST /api/v1/invitations/exchange": {
    input: is({ fields: { body: { fields: { token: { text: { min: 1, max: 100 } } } } } }),
    output: is({ fields: { email: "string", expiresAt: "number" } }),
    failure: is(shape2),
  },
  "GET /api/v1/member/orders": {
    input: is({ fields: {} }),
    output: is({ list: shape5 }),
    failure: is(shape2),
  },
  "POST /api/v1/member/orders": {
    input: is({ fields: { body: { fields: { packageId: ["pack-6", "pack-10", "pack-24"], method: ["wise", "paypal", "bank"] } }, key: { text: { min: 8, max: 100 } } } }),
    output: is(shape5),
    failure: is(shape2),
  },
  "GET /api/v1/member/packages": {
    input: is({ fields: {} }),
    output: is({ list: { fields: { id: "string", reference: { orNull: "string" }, granted: "number", available: "number", startsOn: "string", lastDay: "string", expired: "boolean" } } }),
    failure: is(shape2),
  },
  "GET /api/v1/member/lessons": {
    input: is({ fields: {} }),
    output: is(shape7),
    failure: is(shape2),
  },
  "GET /api/v1/member/expiring": {
    input: is({ fields: {} }),
    output: is({ list: { fields: { lessons: "number", lastDay: "string", late: "boolean" } } }),
    failure: is(shape2),
  },
  "GET /api/v1/member/terms": {
    input: is({ fields: {} }),
    output: is({ fields: { timezone: "string", lastStart: "number" } }),
    failure: is(shape2),
  },
  "GET /api/v1/member/times": {
    input: is({ fields: { query: { fields: { kind: ["call", "trial", "lesson"], from: { number: { whole: true } }, to: { number: { whole: true } }, moving: { optional: "string" } } } } }),
    output: is({ list: { fields: { from: "number", to: "number" } } }),
    failure: is(shape2),
  },
  "POST /api/v1/member/lessons": {
    input: is({ fields: { body: { fields: { timezone: shape8, weekly: { orNull: shape10 }, starts: { list: { number: { whole: true } }, min: 1, max: 24 } } }, key: { text: { min: 8, max: 100 } } } }),
    output: is(shape7),
    failure: is(shape2),
  },
  "POST /api/v1/member/lessons/plan": {
    input: is({ fields: { body: { fields: { timezone: shape8, weekly: shape10, starts: { orNull: { list: { number: { whole: true } }, max: 24 } } } } } }),
    output: is({ list: { fields: { day: "string", startsAt: { orNull: "number" }, status: ["free", "taken", "lesson", "outside", "clock-change", "no-lesson", "skipped"], choices: { list: "number" }, outstanding: "boolean", warnings: shape1 } } }),
    failure: is(shape2),
  },
  "POST /api/v1/member/lessons/:id/move": {
    input: is({ fields: { params: { fields: { id: "string" } }, body: { fields: { startsAt: { number: { whole: true } } } }, key: { text: { min: 8, max: 100 } } } }),
    output: is(shape6),
    failure: is(shape2),
  },
  "POST /api/v1/member/lessons/:id/cancel": {
    input: is({ fields: { params: { fields: { id: "string" } }, body: { fields: { acceptLate: "boolean" } }, key: { text: { min: 8, max: 100 } } } }),
    output: is(shape6),
    failure: is(shape2),
  },
} as const satisfies Partial<Checks<Route>>;
