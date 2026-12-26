// Generated from the contracts by apps/api/tests/answers.test.ts. Don't edit it. Run
// pnpm --filter @bubblychinese/api exec vitest run tests/answers.test.ts -u
import type { Checks, Route } from "../routes";
import { is } from "../shape";

const shape1 = { list: { fields: { id: "string", name: "string", status: ["pending", "active", "suspended"] } } } as const;
const shape2 = ["outside-hours", "notice", "horizon", "appointment", "no-lesson", "late"] as const;
const shape3 = { list: shape2 } as const;
const shape4 = { oneOf: [{ fields: { _tag: ["Validation"], requestId: "string" } }, { fields: { _tag: ["Unauthenticated"], requestId: "string" } }, { fields: { _tag: ["Forbidden"], requestId: "string" } }, { fields: { _tag: ["NotFound"], requestId: "string" } }, { fields: { _tag: ["Conflict"], requestId: "string", warnings: { optional: shape3 } } }, { fields: { _tag: ["Throttled"], requestId: "string" } }, { fields: { _tag: ["TemporaryFailure"], requestId: "string" } }] } as const;
const shape5 = { text: { trimmed: "already", min: 1, max: 120 } } as const;
const shape6 = { text: { trimmed: "already", min: 1, max: 254, pattern: /^[^\s@\p{Cc}\p{DI}]+@[^\s@\p{Cc}\p{DI}]+\.[^\s@\p{Cc}\p{DI}]+$/u } } as const;
const shape7 = { fields: { id: "string", name: "string", email: "string", status: ["pending", "active", "suspended"] } } as const;
const shape8 = { fields: { params: { fields: { id: "string" } } } } as const;
const shape9 = { text: { trimmed: "already", min: 1, max: 500 } } as const;
const shape10 = ["open", "accepted", "expired", "revoked"] as const;
const shape11 = ["queued", "sent", "failed", "cancelled"] as const;
const shape12 = { fields: { params: { fields: { id: "string" } }, body: { fields: { reason: shape9 } }, key: { text: { min: 8, max: 100 } } } } as const;
const shape13 = { fields: { id: "string", reference: "string", name: "string", lessons: "number", amountCents: "number", state: ["pending", "paid", "cancelled"], createdAt: "number", email: "string", weeks: "number", method: ["wise", "paypal", "bank"], instructions: "string", studentId: { orNull: "string" }, matches: shape1 } } as const;
const shape14 = { number: { whole: true, min: 1, max: 100000000 } } as const;
const shape15 = { text: { pattern: /^20\d{2}-\d{2}-\d{2}$/u } } as const;
const shape16 = { list: { fields: { id: "string", reference: { orNull: "string" }, granted: "number", available: "number", startsOn: "string", lastDay: "string", expired: "boolean" } } } as const;
const shape17 = { fields: { lastDay: shape15 } } as const;
const shape18 = { fields: { id: "string", startsAt: "number" } } as const;
const shape19 = { fields: { timezone: { text: { max: 60 } }, wise: { text: { max: 2000 } }, paypal: { text: { max: 2000 } }, bank: { text: { max: 2000 } } } } as const;
const shape20 = { text: { pattern: /^(?:(?:[01]\d|2[0-3]):[0-5]\d|24:00)$/u } } as const;
const shape21 = { list: { fields: { from: shape20, to: shape20 } }, max: 8 } as const;
const shape22 = { fields: { weekly: { list: shape21, min: 7, max: 7 }, exceptions: { list: { fields: { day: shape15, hours: shape21 } }, max: 366 }, noticeHours: { number: { whole: true, min: 0, max: 336 } }, weeksAhead: { number: { whole: true, min: 1, max: 52 } }, cutoffHours: { number: { whole: true, min: 0, max: 168 } }, zoomUrl: { text: { max: 500 } } } } as const;
const shape23 = { fields: { state: ["none", "connected", "disconnected"], account: { orNull: "string" }, calendarId: { orNull: "string" }, calendarName: { orNull: "string" }, calendars: { orNull: { list: { fields: { id: "string", name: "string" } } } } } } as const;
const shape24 = { fields: { id: "string", kind: ["call", "trial", "lesson"], startsAt: "number", endsAt: "number", timezone: "string", state: ["holding", "booked", "cancelled", "failed"], outcome: { orNull: ["attended", "missed", "late"] }, changing: { orNull: ["move", "cancel"] }, seriesId: { orNull: "string" }, covered: { orNull: ["package", "payment", "waiver"] }, outstanding: "boolean", freeUntil: "number", zoomUrl: { orNull: "string" }, studentId: { orNull: "string" }, contactId: { orNull: "string" }, name: "string", email: "string", suspended: "boolean", goals: { orNull: "string" }, packageId: { orNull: "string" }, paymentMethod: { orNull: ["wise", "paypal", "bank"] }, instructions: "string", payment: { orNull: { fields: { amountCents: shape14, currency: { text: { pattern: /^[A-Z]{3}$/u } }, method: ["wise", "paypal", "bank"], receivedOn: shape15 } } } } } as const;
const shape25 = { list: shape24 } as const;
const shape26 = { fields: { items: shape25, more: "boolean" } } as const;
const shape27 = { text: { pattern: /^[A-Za-z][\w+/-]{1,59}$/u } } as const;
const shape28 = { fields: { weekdays: { list: { number: { whole: true, min: 1, max: 7 } }, min: 1, max: 7 }, time: { text: { pattern: /^(?:[01]\d|2[0-3]):[0-5][05]$/u } }, firstDay: shape15, end: { oneOf: [{ fields: { count: { number: { whole: true, min: 1, max: 24 } } } }, shape17] } } } as const;
const shape29 = { list: { number: { whole: true } }, min: 1, max: 24 } as const;
const shape30 = { list: shape2, max: 6 } as const;
const shape31 = { fields: { params: { fields: { id: "string" } }, body: { fields: { timezone: shape27, weekly: shape28, starts: { orNull: { list: { number: { whole: true } }, max: 24 } } } } } } as const;
const shape32 = { list: { fields: { day: "string", startsAt: { orNull: "number" }, status: ["free", "taken", "lesson", "outside", "clock-change", "no-lesson", "skipped"], choices: { list: "number" }, outstanding: "boolean", warnings: shape3 } } } as const;
const shape33 = { fields: { state: ["free", "booked", "used"], lesson: { orNull: shape18 } } } as const;
const shape34 = { fields: { call: shape33, trial: shape33, matches: shape1 } } as const;

export const answers = {
  "GET /api/v1/admin/students": {
    input: is({ fields: { query: { fields: { cursor: { optional: "string" } } } } }),
    output: is({ fields: { items: shape1, total: "number", next: { orNull: "string" } } }),
    failure: is(shape4),
  },
  "POST /api/v1/admin/students": {
    input: is({ fields: { body: { fields: { name: shape5, email: shape6 } }, key: { text: { min: 8, max: 100 } } } }),
    output: is(shape7),
    failure: is(shape4),
  },
  "GET /api/v1/admin/students/:id": {
    input: is(shape8),
    output: is(shape7),
    failure: is(shape4),
  },
  "PATCH /api/v1/admin/students/:id": {
    input: is({ fields: { params: { fields: { id: "string" } }, body: { fields: { name: { optional: shape5 }, email: { optional: shape6 }, suspended: { optional: "boolean" }, reason: shape9 } }, key: { text: { min: 8, max: 100 } } } }),
    output: is(shape7),
    failure: is(shape4),
  },
  "POST /api/v1/admin/students/:id/delete": {
    input: is({ fields: { params: { fields: { id: "string" } }, key: { text: { min: 8, max: 100 } } } }),
    output: is("nothing"),
    failure: is(shape4),
  },
  "GET /api/v1/admin/students/:id/invitations": {
    input: is(shape8),
    output: is({ list: { fields: { id: "string", version: "number", email: "string", expiresAt: "number", state: shape10, delivery: shape11 } } }),
    failure: is(shape4),
  },
  "POST /api/v1/admin/students/:id/invitations": {
    input: is({ fields: { params: { fields: { id: "string" } }, body: { fields: { email: shape6, reason: shape9 } }, key: { text: { min: 8, max: 100 } } } }),
    output: is({ fields: { id: "string", version: "number", email: "string", expiresAt: "number", state: shape10, delivery: shape11, link: { orNull: "string" } } }),
    failure: is(shape4),
  },
  "POST /api/v1/admin/invitations/:id/revoke": {
    input: is(shape12),
    output: is("nothing"),
    failure: is(shape4),
  },
  "POST /api/v1/admin/students/:id/reset-link": {
    input: is(shape8),
    output: is({ fields: { link: "string", expiresAt: "number" } }),
    failure: is(shape4),
  },
  "GET /api/v1/admin/orders": {
    input: is({ fields: {} }),
    output: is({ list: { fields: { id: "string", reference: "string", name: "string", lessons: "number", amountCents: "number", state: ["pending", "paid", "cancelled"], createdAt: "number" } } }),
    failure: is(shape4),
  },
  "GET /api/v1/admin/orders/:id": {
    input: is(shape8),
    output: is(shape13),
    failure: is(shape4),
  },
  "POST /api/v1/admin/orders/:id/confirm": {
    input: is({ fields: { params: { fields: { id: "string" } }, body: { fields: { studentId: { orNull: "string" }, amountCents: shape14, currency: { text: { pattern: /^[A-Z]{3}$/u } }, method: ["wise", "paypal", "bank"], receivedOn: shape15, startsOn: shape15 } }, key: { text: { min: 8, max: 100 } } } }),
    output: is({ fields: { studentId: "string" } }),
    failure: is(shape4),
  },
  "POST /api/v1/admin/orders/:id/cancel": {
    input: is(shape12),
    output: is(shape13),
    failure: is(shape4),
  },
  "GET /api/v1/admin/students/:id/packages": {
    input: is(shape8),
    output: is(shape16),
    failure: is(shape4),
  },
  "POST /api/v1/admin/students/:id/packages": {
    input: is({ fields: { params: { fields: { id: "string" } }, body: { fields: { lessons: { number: { whole: true, min: 1, max: 200 } }, startsOn: shape15, lastDay: shape15, reason: shape9 } }, key: { text: { min: 8, max: 100 } } } }),
    output: is(shape16),
    failure: is(shape4),
  },
  "POST /api/v1/admin/packages/:id/change": {
    input: is({ fields: { params: { fields: { id: "string" } }, body: { fields: { lessons: { number: { whole: true, min: -200, max: 200 } }, lastDay: shape15, reason: shape9 } }, key: { text: { min: 8, max: 100 } } } }),
    output: is(shape16),
    failure: is(shape4),
  },
  "GET /api/v1/admin/packages/:id/lessons-beyond": {
    input: is({ fields: { params: { fields: { id: "string" } }, query: shape17 } }),
    output: is({ list: shape18 }),
    failure: is(shape4),
  },
  "GET /api/v1/admin/academy": {
    input: is({ fields: {} }),
    output: is(shape19),
    failure: is(shape4),
  },
  "PATCH /api/v1/admin/academy": {
    input: is({ fields: { body: shape19 } }),
    output: is(shape19),
    failure: is(shape4),
  },
  "GET /api/v1/admin/hours": {
    input: is({ fields: {} }),
    output: is(shape22),
    failure: is(shape4),
  },
  "PATCH /api/v1/admin/hours": {
    input: is({ fields: { body: shape22 } }),
    output: is(shape22),
    failure: is(shape4),
  },
  "GET /api/v1/admin/calendar": {
    input: is({ fields: {} }),
    output: is(shape23),
    failure: is(shape4),
  },
  "POST /api/v1/admin/calendar/connect": {
    input: is({ fields: {} }),
    output: is({ fields: { url: { text: { pattern: /^https:\/\/accounts\.google\.com\//u } } } }),
    failure: is(shape4),
  },
  "PATCH /api/v1/admin/calendar": {
    input: is({ fields: { body: { fields: { calendarId: { text: { max: 500 } } } } } }),
    output: is(shape23),
    failure: is(shape4),
  },
  "GET /api/v1/admin/today": {
    input: is({ fields: {} }),
    output: is({ fields: { timezone: "string", lessons: shape26, toMark: shape26, unpaidTrials: shape26, outstanding: shape26, suspended: shape26, expiring: { fields: { items: { list: { fields: { studentId: "string", name: "string", lessons: "number", lastDay: "string" } } }, more: "boolean" } }, attention: { fields: { items: { list: { fields: { id: "string", kind: ["failed-booking", "failed-move", "unclear-event", "paid-cancellation", "overlap", "moved-in-google", "deleted-in-google", "declined", "calendar-unreachable"], details: "string", seenAt: "number", lesson: { orNull: shape24 }, doubts: { list: { fields: { job: "string", kind: ["create", "move", "cancel", "rest", "zoom"], movingTo: { orNull: "number" }, answers: { list: ["done", "undone"] } } } } } } }, more: "boolean" } } } }),
    failure: is(shape4),
  },
  "GET /api/v1/admin/lessons": {
    input: is({ fields: { query: { fields: { from: { number: { whole: true } }, to: { number: { whole: true } }, student: { optional: "string" } } } } }),
    output: is(shape26),
    failure: is(shape4),
  },
  "GET /api/v1/admin/lessons/:id": {
    input: is(shape8),
    output: is(shape24),
    failure: is(shape4),
  },
  "GET /api/v1/admin/times": {
    input: is({ fields: { query: { fields: { kind: ["call", "trial", "lesson"], from: { number: { whole: true } }, to: { number: { whole: true } }, moving: { optional: "string" } } } } }),
    output: is({ list: { fields: { from: "number", to: "number" } } }),
    failure: is(shape4),
  },
  "POST /api/v1/admin/students/:id/lessons": {
    input: is({ fields: { params: { fields: { id: "string" } }, body: { fields: { timezone: shape27, weekly: { orNull: shape28 }, starts: shape29, acceptedWarnings: shape30 } }, key: { text: { min: 8, max: 100 } } } }),
    output: is(shape25),
    failure: is(shape4),
  },
  "POST /api/v1/admin/students/:id/lessons/plan": {
    input: is(shape31),
    output: is(shape32),
    failure: is(shape4),
  },
  "POST /api/v1/admin/lessons/:id/rest/plan": {
    input: is(shape31),
    output: is({ fields: { lessons: { list: { fields: { id: "string", startsAt: "number", originalAt: { orNull: "number" }, moved: "boolean", becomes: { orNull: "number" } } } }, dates: shape32 } }),
    failure: is(shape4),
  },
  "POST /api/v1/admin/lessons/:id/rest": {
    input: is({ fields: { params: { fields: { id: "string" } }, body: { fields: { timezone: shape27, weekly: shape28, starts: shape29, lessons: { list: { fields: { id: "string", startsAt: "number", becomes: { orNull: "number" } } }, max: 100 }, acceptedWarnings: shape30, reason: shape9 } }, key: { text: { min: 8, max: 100 } } } }),
    output: is(shape25),
    failure: is(shape4),
  },
  "POST /api/v1/admin/lessons/:id/move": {
    input: is({ fields: { params: { fields: { id: "string" } }, body: { fields: { startsAt: { number: { whole: true } }, acceptedWarnings: shape30, reason: { orNull: shape9 } } }, key: { text: { min: 8, max: 100 } } } }),
    output: is(shape24),
    failure: is(shape4),
  },
  "POST /api/v1/admin/lessons/:id/cancel": {
    input: is({ fields: { params: { fields: { id: "string" } }, body: { fields: { reason: shape9, useLesson: "boolean" } }, key: { text: { min: 8, max: 100 } } } }),
    output: is(shape24),
    failure: is(shape4),
  },
  "POST /api/v1/admin/lessons/:id/mark": {
    input: is({ fields: { params: { fields: { id: "string" } }, body: { fields: { outcome: ["attended", "missed"] } }, key: { text: { min: 8, max: 100 } } } }),
    output: is(shape24),
    failure: is(shape4),
  },
  "POST /api/v1/admin/lessons/:id/settle": {
    input: is({ fields: { params: { fields: { id: "string" } }, body: { oneOf: [{ fields: { kind: ["payment"], amountCents: shape14, currency: { text: { pattern: /^[A-Z]{3}$/u } }, method: ["wise", "paypal", "bank"], receivedOn: shape15 } }, { fields: { kind: ["package"], packageId: "string" } }, { fields: { kind: ["waiver"], reason: shape9 } }] }, key: { text: { min: 8, max: 100 } } } }),
    output: is(shape24),
    failure: is(shape4),
  },
  "POST /api/v1/admin/lessons/:id/settle/undo": {
    input: is(shape12),
    output: is(shape24),
    failure: is(shape4),
  },
  "POST /api/v1/admin/attention/:id/resolve": {
    input: is({ fields: { params: { fields: { id: "string" } }, body: { fields: { doubt: { orNull: { fields: { job: "string", answer: ["done", "undone"] } } } } }, key: { text: { min: 8, max: 100 } } } }),
    output: is({ fields: { resolved: "boolean" } }),
    failure: is(shape4),
  },
  "POST /api/v1/admin/introductions": {
    input: is({ fields: { body: { fields: { email: shape6 } } } }),
    output: is(shape34),
    failure: is(shape4),
  },
  "PATCH /api/v1/admin/introductions": {
    input: is({ fields: { body: { fields: { email: shape6, kind: ["call", "trial"], used: "boolean" } }, key: { text: { min: 8, max: 100 } } } }),
    output: is(shape34),
    failure: is(shape4),
  },
} as const satisfies Partial<Checks<Route>>;
