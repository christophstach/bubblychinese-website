// Generated from the contracts by apps/api/tests/answers.test.ts. Don't edit it. Run
// pnpm --filter @bubblychinese/api exec vitest run tests/answers.test.ts -u
import type { Checks, Route } from "../routes";
import { is } from "../shape";

const shape1 = { fields: { id: "string", name: "string", status: ["pending", "active", "suspended"] } } as const;
const shape2 = { list: shape1 } as const;
const shape3 = ["outside-hours", "notice", "horizon", "appointment", "no-lesson", "late"] as const;
const shape4 = { list: shape3 } as const;
const shape5 = { oneOf: [{ fields: { _tag: ["Validation"], requestId: "string" } }, { fields: { _tag: ["Unauthenticated"], requestId: "string" } }, { fields: { _tag: ["Forbidden"], requestId: "string" } }, { fields: { _tag: ["NotFound"], requestId: "string" } }, { fields: { _tag: ["Conflict"], requestId: "string", warnings: { optional: shape4 } } }, { fields: { _tag: ["Throttled"], requestId: "string" } }, { fields: { _tag: ["TemporaryFailure"], requestId: "string" } }] } as const;
const shape6 = { text: { trimmed: "already", min: 1, max: 120 } } as const;
const shape7 = { text: { trimmed: "already", min: 1, max: 254, pattern: /^[^\s@\p{Cc}\p{DI}]+@[^\s@\p{Cc}\p{DI}]+\.[^\s@\p{Cc}\p{DI}]+$/u } } as const;
const shape8 = { fields: { id: "string", name: "string", email: "string", status: ["pending", "active", "suspended"] } } as const;
const shape9 = { fields: { params: { fields: { id: "string" } } } } as const;
const shape10 = { text: { trimmed: "already", min: 1, max: 500 } } as const;
const shape11 = ["open", "accepted", "expired", "revoked"] as const;
const shape12 = ["queued", "sent", "failed", "cancelled"] as const;
const shape13 = { fields: { params: { fields: { id: "string" } }, body: { fields: { reason: shape10 } }, key: { text: { min: 8, max: 100 } } } } as const;
const shape14 = { fields: { id: "string", reference: "string", name: "string", lessons: "number", amountCents: "number", state: ["pending", "paid", "cancelled"], createdAt: "number", email: "string", weeks: "number", method: ["wise", "paypal", "bank"], instructions: "string", studentId: { orNull: "string" }, orderedBy: { orNull: shape1 }, matches: shape2 } } as const;
const shape15 = { number: { whole: true, min: 1, max: 100000000 } } as const;
const shape16 = { text: { pattern: /^20\d{2}-\d{2}-\d{2}$/u } } as const;
const shape17 = { list: { fields: { id: "string", reference: { orNull: "string" }, granted: "number", available: "number", startsOn: "string", lastDay: "string", expired: "boolean" } } } as const;
const shape18 = { fields: { lastDay: shape16 } } as const;
const shape19 = { fields: { id: "string", startsAt: "number" } } as const;
const shape20 = { fields: { timezone: { text: { max: 60 } }, wise: { text: { max: 2000 } }, paypal: { text: { max: 2000 } }, bank: { text: { max: 2000 } } } } as const;
const shape21 = { text: { pattern: /^(?:(?:[01]\d|2[0-3]):[0-5]\d|24:00)$/u } } as const;
const shape22 = { list: { fields: { from: shape21, to: shape21 } }, max: 8 } as const;
const shape23 = { fields: { weekly: { list: shape22, min: 7, max: 7 }, exceptions: { list: { fields: { day: shape16, hours: shape22 } }, max: 366 }, noticeHours: { number: { whole: true, min: 0, max: 336 } }, weeksAhead: { number: { whole: true, min: 1, max: 52 } }, cutoffHours: { number: { whole: true, min: 0, max: 168 } }, zoomUrl: { text: { max: 500 } } } } as const;
const shape24 = { fields: { state: ["none", "connected", "disconnected"], account: { orNull: "string" }, calendarId: { orNull: "string" }, calendarName: { orNull: "string" }, calendars: { orNull: { list: { fields: { id: "string", name: "string" } } } } } } as const;
const shape25 = { fields: { state: ["none", "connected", "disconnected"], accountId: { orNull: "string" }, rooms: ["shared", "own"] } } as const;
const shape26 = { text: { trimmed: "later", min: 1, max: 200 } } as const;
const shape27 = { fields: { id: "string", kind: ["call", "trial", "lesson"], startsAt: "number", endsAt: "number", timezone: "string", state: ["holding", "booked", "cancelled", "failed"], outcome: { orNull: ["attended", "missed", "late"] }, changing: { orNull: ["move", "cancel"] }, seriesId: { orNull: "string" }, covered: { orNull: ["package", "payment", "waiver"] }, outstanding: "boolean", freeUntil: "number", zoomUrl: { orNull: "string" }, studentId: { orNull: "string" }, contactId: { orNull: "string" }, name: "string", email: "string", suspended: "boolean", goals: { orNull: "string" }, packageId: { orNull: "string" }, paymentMethod: { orNull: ["wise", "paypal", "bank"] }, instructions: "string", payment: { orNull: { fields: { amountCents: shape15, currency: { text: { pattern: /^[A-Z]{3}$/u } }, method: ["wise", "paypal", "bank"], receivedOn: shape16 } } } } } as const;
const shape28 = { list: shape27 } as const;
const shape29 = { fields: { items: shape28, more: "boolean" } } as const;
const shape30 = { text: { pattern: /^[A-Za-z][\w+/-]{1,59}$/u } } as const;
const shape31 = { fields: { weekdays: { list: { number: { whole: true, min: 1, max: 7 } }, min: 1, max: 7 }, time: { text: { pattern: /^(?:[01]\d|2[0-3]):[0-5][05]$/u } }, firstDay: shape16, end: { oneOf: [{ fields: { count: { number: { whole: true, min: 1, max: 24 } } } }, shape18] } } } as const;
const shape32 = { list: { number: { whole: true } }, min: 1, max: 24 } as const;
const shape33 = { list: shape3, max: 6 } as const;
const shape34 = { fields: { params: { fields: { id: "string" } }, body: { fields: { timezone: shape30, weekly: shape31, starts: { orNull: { list: { number: { whole: true } }, max: 24 } } } } } } as const;
const shape35 = { list: { fields: { day: "string", startsAt: { orNull: "number" }, status: ["free", "taken", "lesson", "outside", "clock-change", "no-lesson", "skipped"], choices: { list: "number" }, outstanding: "boolean", warnings: shape4 } } } as const;
const shape36 = { fields: { state: ["free", "booked", "used"], lesson: { orNull: shape19 } } } as const;
const shape37 = { fields: { call: shape36, trial: shape36, matches: shape2 } } as const;

export const answers = {
  "GET /api/v1/admin/students": {
    input: is({ fields: { query: { fields: { cursor: { optional: "string" } } } } }),
    output: is({ fields: { items: shape2, total: "number", next: { orNull: "string" } } }),
    failure: is(shape5),
  },
  "POST /api/v1/admin/students": {
    input: is({ fields: { body: { fields: { name: shape6, email: shape7 } }, key: { text: { min: 8, max: 100 } } } }),
    output: is(shape8),
    failure: is(shape5),
  },
  "GET /api/v1/admin/students/:id": {
    input: is(shape9),
    output: is(shape8),
    failure: is(shape5),
  },
  "PATCH /api/v1/admin/students/:id": {
    input: is({ fields: { params: { fields: { id: "string" } }, body: { fields: { name: { optional: shape6 }, email: { optional: shape7 }, suspended: { optional: "boolean" }, reason: shape10 } }, key: { text: { min: 8, max: 100 } } } }),
    output: is(shape8),
    failure: is(shape5),
  },
  "POST /api/v1/admin/students/:id/delete": {
    input: is({ fields: { params: { fields: { id: "string" } }, key: { text: { min: 8, max: 100 } } } }),
    output: is("nothing"),
    failure: is(shape5),
  },
  "GET /api/v1/admin/students/:id/invitations": {
    input: is(shape9),
    output: is({ list: { fields: { id: "string", version: "number", email: "string", expiresAt: "number", state: shape11, delivery: shape12 } } }),
    failure: is(shape5),
  },
  "POST /api/v1/admin/students/:id/invitations": {
    input: is({ fields: { params: { fields: { id: "string" } }, body: { fields: { email: shape7, reason: shape10 } }, key: { text: { min: 8, max: 100 } } } }),
    output: is({ fields: { id: "string", version: "number", email: "string", expiresAt: "number", state: shape11, delivery: shape12, link: { orNull: "string" } } }),
    failure: is(shape5),
  },
  "POST /api/v1/admin/invitations/:id/revoke": {
    input: is(shape13),
    output: is("nothing"),
    failure: is(shape5),
  },
  "POST /api/v1/admin/students/:id/reset-link": {
    input: is(shape9),
    output: is({ fields: { link: "string", expiresAt: "number" } }),
    failure: is(shape5),
  },
  "GET /api/v1/admin/orders": {
    input: is({ fields: {} }),
    output: is({ list: { fields: { id: "string", reference: "string", name: "string", lessons: "number", amountCents: "number", state: ["pending", "paid", "cancelled"], createdAt: "number" } } }),
    failure: is(shape5),
  },
  "GET /api/v1/admin/orders/:id": {
    input: is(shape9),
    output: is(shape14),
    failure: is(shape5),
  },
  "POST /api/v1/admin/orders/:id/confirm": {
    input: is({ fields: { params: { fields: { id: "string" } }, body: { fields: { studentId: { orNull: "string" }, amountCents: shape15, currency: { text: { pattern: /^[A-Z]{3}$/u } }, method: ["wise", "paypal", "bank"], receivedOn: shape16, startsOn: shape16 } }, key: { text: { min: 8, max: 100 } } } }),
    output: is({ fields: { studentId: "string" } }),
    failure: is(shape5),
  },
  "POST /api/v1/admin/orders/:id/cancel": {
    input: is(shape13),
    output: is(shape14),
    failure: is(shape5),
  },
  "GET /api/v1/admin/students/:id/packages": {
    input: is(shape9),
    output: is(shape17),
    failure: is(shape5),
  },
  "POST /api/v1/admin/students/:id/packages": {
    input: is({ fields: { params: { fields: { id: "string" } }, body: { fields: { lessons: { number: { whole: true, min: 1, max: 200 } }, startsOn: shape16, lastDay: shape16, reason: shape10 } }, key: { text: { min: 8, max: 100 } } } }),
    output: is(shape17),
    failure: is(shape5),
  },
  "POST /api/v1/admin/packages/:id/change": {
    input: is({ fields: { params: { fields: { id: "string" } }, body: { fields: { lessons: { number: { whole: true, min: -200, max: 200 } }, lastDay: shape16, reason: shape10 } }, key: { text: { min: 8, max: 100 } } } }),
    output: is(shape17),
    failure: is(shape5),
  },
  "GET /api/v1/admin/packages/:id/lessons-beyond": {
    input: is({ fields: { params: { fields: { id: "string" } }, query: shape18 } }),
    output: is({ list: shape19 }),
    failure: is(shape5),
  },
  "GET /api/v1/admin/academy": {
    input: is({ fields: {} }),
    output: is(shape20),
    failure: is(shape5),
  },
  "PATCH /api/v1/admin/academy": {
    input: is({ fields: { body: shape20 } }),
    output: is(shape20),
    failure: is(shape5),
  },
  "GET /api/v1/admin/hours": {
    input: is({ fields: {} }),
    output: is(shape23),
    failure: is(shape5),
  },
  "PATCH /api/v1/admin/hours": {
    input: is({ fields: { body: shape23 } }),
    output: is(shape23),
    failure: is(shape5),
  },
  "GET /api/v1/admin/calendar": {
    input: is({ fields: {} }),
    output: is(shape24),
    failure: is(shape5),
  },
  "POST /api/v1/admin/calendar/connect": {
    input: is({ fields: {} }),
    output: is({ fields: { url: { text: { pattern: /^https:\/\/accounts\.google\.com\//u } } } }),
    failure: is(shape5),
  },
  "PATCH /api/v1/admin/calendar": {
    input: is({ fields: { body: { fields: { calendarId: { text: { max: 500 } } } } } }),
    output: is(shape24),
    failure: is(shape5),
  },
  "GET /api/v1/admin/zoom": {
    input: is({ fields: {} }),
    output: is(shape25),
    failure: is(shape5),
  },
  "POST /api/v1/admin/zoom/link": {
    input: is({ fields: { body: { fields: { accountId: shape26, clientId: shape26, clientSecret: shape26 } } } }),
    output: is({ fields: { problem: { orNull: ["credentials", "create-permission", "delete-permission", "passcode", "room"] }, zoom: shape25 } }),
    failure: is(shape5),
    changes: "data",
  },
  "POST /api/v1/admin/zoom/unlink": {
    input: is({ fields: {} }),
    output: is(shape25),
    failure: is(shape5),
    changes: "data",
  },
  "PATCH /api/v1/admin/zoom": {
    input: is({ fields: { body: { fields: { rooms: ["shared", "own"] } } } }),
    output: is(shape25),
    failure: is(shape5),
  },
  "GET /api/v1/admin/today": {
    input: is({ fields: {} }),
    output: is({ fields: { timezone: "string", emailsUsedUp: "boolean", zoomBroken: "boolean", lessons: shape29, toMark: shape29, unpaidTrials: shape29, outstanding: shape29, suspended: shape29, expiring: { fields: { items: { list: { fields: { studentId: "string", name: "string", lessons: "number", lastDay: "string" } } }, more: "boolean" } }, attention: { fields: { items: { list: { fields: { id: "string", kind: ["failed-booking", "failed-move", "unclear-event", "paid-cancellation", "overlap", "moved-in-google", "deleted-in-google", "declined", "calendar-unreachable"], details: "string", seenAt: "number", lesson: { orNull: shape27 }, doubts: { list: { fields: { job: "string", kind: ["create", "move", "cancel", "rest", "zoom"], movingTo: { orNull: "number" }, answers: { list: ["done", "undone"] } } } } } } }, more: "boolean" } } } }),
    failure: is(shape5),
  },
  "GET /api/v1/admin/lessons": {
    input: is({ fields: { query: { fields: { from: { number: { whole: true } }, to: { number: { whole: true } }, student: { optional: "string" } } } } }),
    output: is(shape29),
    failure: is(shape5),
  },
  "GET /api/v1/admin/lessons/:id": {
    input: is(shape9),
    output: is(shape27),
    failure: is(shape5),
  },
  "GET /api/v1/admin/times": {
    input: is({ fields: { query: { fields: { kind: ["call", "trial", "lesson"], from: { number: { whole: true } }, to: { number: { whole: true } }, moving: { optional: "string" } } } } }),
    output: is({ list: { fields: { from: "number", to: "number" } } }),
    failure: is(shape5),
  },
  "POST /api/v1/admin/students/:id/lessons": {
    input: is({ fields: { params: { fields: { id: "string" } }, body: { fields: { timezone: shape30, weekly: { orNull: shape31 }, starts: shape32, acceptedWarnings: shape33 } }, key: { text: { min: 8, max: 100 } } } }),
    output: is(shape28),
    failure: is(shape5),
  },
  "POST /api/v1/admin/students/:id/lessons/plan": {
    input: is(shape34),
    output: is(shape35),
    failure: is(shape5),
  },
  "POST /api/v1/admin/lessons/:id/rest/plan": {
    input: is(shape34),
    output: is({ fields: { lessons: { list: { fields: { id: "string", startsAt: "number", originalAt: { orNull: "number" }, moved: "boolean", becomes: { orNull: "number" } } } }, dates: shape35 } }),
    failure: is(shape5),
  },
  "POST /api/v1/admin/lessons/:id/rest": {
    input: is({ fields: { params: { fields: { id: "string" } }, body: { fields: { timezone: shape30, weekly: shape31, starts: shape32, lessons: { list: { fields: { id: "string", startsAt: "number", becomes: { orNull: "number" } } }, max: 100 }, acceptedWarnings: shape33, reason: shape10 } }, key: { text: { min: 8, max: 100 } } } }),
    output: is(shape28),
    failure: is(shape5),
  },
  "POST /api/v1/admin/lessons/:id/move": {
    input: is({ fields: { params: { fields: { id: "string" } }, body: { fields: { startsAt: { number: { whole: true } }, acceptedWarnings: shape33, reason: { orNull: shape10 } } }, key: { text: { min: 8, max: 100 } } } }),
    output: is(shape27),
    failure: is(shape5),
  },
  "POST /api/v1/admin/lessons/:id/cancel": {
    input: is({ fields: { params: { fields: { id: "string" } }, body: { fields: { reason: shape10, useLesson: "boolean" } }, key: { text: { min: 8, max: 100 } } } }),
    output: is(shape27),
    failure: is(shape5),
  },
  "POST /api/v1/admin/lessons/:id/mark": {
    input: is({ fields: { params: { fields: { id: "string" } }, body: { fields: { outcome: ["attended", "missed"] } }, key: { text: { min: 8, max: 100 } } } }),
    output: is(shape27),
    failure: is(shape5),
  },
  "POST /api/v1/admin/lessons/:id/settle": {
    input: is({ fields: { params: { fields: { id: "string" } }, body: { oneOf: [{ fields: { kind: ["payment"], amountCents: shape15, currency: { text: { pattern: /^[A-Z]{3}$/u } }, method: ["wise", "paypal", "bank"], receivedOn: shape16 } }, { fields: { kind: ["package"], packageId: "string" } }, { fields: { kind: ["waiver"], reason: shape10 } }] }, key: { text: { min: 8, max: 100 } } } }),
    output: is(shape27),
    failure: is(shape5),
  },
  "POST /api/v1/admin/lessons/:id/settle/undo": {
    input: is(shape13),
    output: is(shape27),
    failure: is(shape5),
  },
  "POST /api/v1/admin/attention/:id/resolve": {
    input: is({ fields: { params: { fields: { id: "string" } }, body: { fields: { doubt: { orNull: { fields: { job: "string", answer: ["done", "undone"] } } } } }, key: { text: { min: 8, max: 100 } } } }),
    output: is({ fields: { resolved: "boolean" } }),
    failure: is(shape5),
  },
  "POST /api/v1/admin/introductions": {
    input: is({ fields: { body: { fields: { email: shape7 } } } }),
    output: is(shape37),
    failure: is(shape5),
  },
  "PATCH /api/v1/admin/introductions": {
    input: is({ fields: { body: { fields: { email: shape7, kind: ["call", "trial"], used: "boolean" } }, key: { text: { min: 8, max: 100 } } } }),
    output: is(shape37),
    failure: is(shape5),
  },
} as const satisfies Partial<Checks<Route>>;
