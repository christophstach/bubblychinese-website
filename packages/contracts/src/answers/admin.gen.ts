// Generated from the contracts by apps/api/tests/answers.test.ts. Don't edit it. Run
// pnpm --filter @bubblychinese/api exec vitest run tests/answers.test.ts -u
import type { Route } from "../routes";
import type { Shape } from "../shape";

const shape1 = { fields: { id: "string", name: "string", email: "string" } } as const;
const shape2 = { fields: { id: "string", name: "string", status: ["pending","active","suspended"] } } as const;
const shape3 = { fields: { id: "string", name: "string", email: "string", status: ["pending","active","suspended"], enforceCredits: "boolean" } } as const;
const shape4 = { fields: { id: "string", reference: "string", name: "string", lessons: "number", amountCents: "number", state: ["pending","paid","cancelled"], createdAt: "number", email: "string", weeks: "number", method: ["wise","paypal","bank"], instructions: "string", studentId: { orNull: "string" }, matches: { list: shape2 } } } as const;
const shape5 = { fields: { id: "string", reference: { orNull: "string" }, granted: "number", available: "number", startsOn: "string", lastDay: "string", expired: "boolean" } } as const;
const shape6 = { fields: { id: "string", startsAt: "number" } } as const;
const shape7 = { fields: { timezone: "string", wise: "string", paypal: "string", bank: "string" } } as const;
const shape8 = { fields: { from: "string", to: "string" } } as const;
const shape9 = { fields: { weekly: { list: { list: shape8 } }, exceptions: { list: { fields: { day: "string", hours: { list: shape8 } } } }, noticeHours: "number", weeksAhead: "number", cutoffHours: "number", zoomUrl: "string" } } as const;
const shape10 = { fields: { state: ["none","connected","disconnected"], account: { orNull: "string" }, calendarId: { orNull: "string" }, calendarName: { orNull: "string" }, calendars: { orNull: { list: { fields: { id: "string", name: "string" } } } } } } as const;
const shape11 = { fields: { id: "string", kind: ["call","trial","lesson"], startsAt: "number", endsAt: "number", timezone: "string", state: ["holding","booked","cancelled","failed"], outcome: { orNull: ["attended","missed","late"] }, changing: { orNull: ["move","cancel"] }, seriesId: { orNull: "string" }, covered: { orNull: ["package","payment","waiver"] }, outstanding: "boolean", freeUntil: "number", zoomUrl: { orNull: "string" }, studentId: { orNull: "string" }, contactId: { orNull: "string" }, name: "string", email: "string", suspended: "boolean", goals: { orNull: "string" }, packageId: { orNull: "string" }, paymentMethod: { orNull: ["wise","paypal","bank"] }, instructions: "string" } } as const;
const shape12 = { fields: { items: { list: shape11 }, more: "boolean" } } as const;
const shape13 = { fields: { day: "string", startsAt: { orNull: "number" }, status: ["free","taken","lesson","outside","clock-change","no-lesson","skipped"], choices: { list: "number" }, outstanding: "boolean", warnings: { list: ["outside-hours","notice","horizon","appointment","no-lesson","late"] } } } as const;
const shape14 = { fields: { state: ["free","booked","used"], lesson: { orNull: shape6 } } } as const;
const shape15 = { fields: { call: shape14, trial: shape14, matches: { list: shape2 } } } as const;

export const answers = {
  "GET /api/v1/admin/contacts": { list: shape1 },
  "POST /api/v1/admin/contacts": shape1,
  "GET /api/v1/admin/students": { fields: { items: { list: shape2 }, total: "number", next: { orNull: "string" } } },
  "POST /api/v1/admin/students": shape3,
  "GET /api/v1/admin/students/:id": shape3,
  "PATCH /api/v1/admin/students/:id": shape3,
  "POST /api/v1/admin/students/:id/delete": "nothing",
  "GET /api/v1/admin/students/:id/invitations": { list: { fields: { id: "string", version: "number", email: "string", expiresAt: "number", state: ["open","accepted","expired","revoked"], delivery: ["queued","sent","failed","cancelled"], contactIds: { list: "string" } } } },
  "POST /api/v1/admin/students/:id/invitations": { fields: { id: "string", version: "number", email: "string", expiresAt: "number", state: ["open","accepted","expired","revoked"], delivery: ["queued","sent","failed","cancelled"], contactIds: { list: "string" }, link: { orNull: "string" } } },
  "POST /api/v1/admin/invitations/:id/revoke": "nothing",
  "POST /api/v1/admin/students/:id/reset-link": { fields: { link: "string", expiresAt: "number" } },
  "GET /api/v1/admin/orders": { list: { fields: { id: "string", reference: "string", name: "string", lessons: "number", amountCents: "number", state: ["pending","paid","cancelled"], createdAt: "number" } } },
  "GET /api/v1/admin/orders/:id": shape4,
  "POST /api/v1/admin/orders/:id/confirm": { fields: { studentId: "string" } },
  "POST /api/v1/admin/orders/:id/cancel": shape4,
  "GET /api/v1/admin/students/:id/packages": { list: shape5 },
  "POST /api/v1/admin/students/:id/packages": { list: shape5 },
  "POST /api/v1/admin/packages/:id/change": { list: shape5 },
  "GET /api/v1/admin/packages/:id/lessons-beyond": { list: shape6 },
  "GET /api/v1/admin/academy": shape7,
  "PATCH /api/v1/admin/academy": shape7,
  "GET /api/v1/admin/hours": shape9,
  "PATCH /api/v1/admin/hours": shape9,
  "GET /api/v1/admin/calendar": shape10,
  "POST /api/v1/admin/calendar/connect": { fields: { url: "string" } },
  "PATCH /api/v1/admin/calendar": shape10,
  "GET /api/v1/admin/today": { fields: { timezone: "string", lessons: shape12, toMark: shape12, unpaidTrials: shape12, outstanding: shape12, suspended: shape12, expiring: { fields: { items: { list: { fields: { studentId: "string", name: "string", lessons: "number", lastDay: "string" } } }, more: "boolean" } }, attention: { fields: { items: { list: { fields: { id: "string", kind: ["failed-booking","failed-move","unclear-event","paid-cancellation","overlap","moved-in-google","deleted-in-google","declined","calendar-unreachable"], details: "string", seenAt: "number", lesson: { orNull: shape11 }, doubts: { list: { fields: { job: "string", kind: ["create","move","cancel","rest","zoom"], movingTo: { orNull: "number" }, answers: { list: ["done","undone"] } } } } } } }, more: "boolean" } } } },
  "GET /api/v1/admin/lessons": shape12,
  "GET /api/v1/admin/lessons/:id": shape11,
  "GET /api/v1/admin/times": { list: { fields: { from: "number", to: "number" } } },
  "POST /api/v1/admin/students/:id/lessons": { list: shape11 },
  "POST /api/v1/admin/students/:id/lessons/plan": { list: shape13 },
  "POST /api/v1/admin/lessons/:id/rest/plan": { fields: { lessons: { list: { fields: { id: "string", startsAt: "number", originalAt: { orNull: "number" }, moved: "boolean", becomes: { orNull: "number" } } } }, dates: { list: shape13 } } },
  "POST /api/v1/admin/lessons/:id/rest": { list: shape11 },
  "POST /api/v1/admin/lessons/:id/move": shape11,
  "POST /api/v1/admin/lessons/:id/cancel": shape11,
  "POST /api/v1/admin/lessons/:id/mark": shape11,
  "POST /api/v1/admin/lessons/:id/settle": shape11,
  "POST /api/v1/admin/attention/:id/resolve": { fields: { resolved: "boolean" } },
  "POST /api/v1/admin/introductions": shape15,
  "PATCH /api/v1/admin/introductions": shape15,
} as const satisfies Partial<Record<Route, Shape>>;
