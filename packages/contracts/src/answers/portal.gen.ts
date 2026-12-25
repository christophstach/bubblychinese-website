// Generated from the contracts by apps/api/tests/answers.test.ts. Don't edit it. Run
// pnpm --filter @bubblychinese/api exec vitest run tests/answers.test.ts -u
import type { Route } from "../routes";
import type { Shape } from "../shape";

const shape1 = { fields: { id: "string", kind: ["call","trial","lesson"], startsAt: "number", endsAt: "number", timezone: "string", state: ["holding","booked","cancelled","failed"], outcome: { orNull: ["attended","missed","late"] }, changing: { orNull: ["move","cancel"] }, seriesId: { orNull: "string" }, covered: { orNull: ["package","payment","waiver"] }, outstanding: "boolean", freeUntil: "number", zoomUrl: { orNull: "string" } } } as const;

export const answers = {
  "GET /api/v1/me": { fields: { userId: "string", portal: ["members","admin"], roles: { list: ["member","admin"] }, studentId: { orNull: "string" } } },
  "GET /api/v1/member/profile": { fields: { id: "string", name: "string", email: "string" } },
  "POST /api/v1/invitations/exchange": { fields: { email: "string", expiresAt: "number" } },
  "GET /api/v1/member/packages": { list: { fields: { id: "string", reference: { orNull: "string" }, granted: "number", available: "number", startsOn: "string", lastDay: "string", expired: "boolean" } } },
  "GET /api/v1/member/lessons": { list: shape1 },
  "GET /api/v1/member/expiring": { list: { fields: { lessons: "number", lastDay: "string", late: "boolean" } } },
  "GET /api/v1/member/terms": { fields: { needsPackage: "boolean", timezone: "string", lastStart: "number" } },
  "GET /api/v1/member/times": { list: { fields: { from: "number", to: "number" } } },
  "POST /api/v1/member/lessons": { list: shape1 },
  "POST /api/v1/member/lessons/plan": { list: { fields: { day: "string", startsAt: { orNull: "number" }, status: ["free","taken","lesson","outside","clock-change","no-lesson","skipped"], choices: { list: "number" }, outstanding: "boolean", warnings: { list: ["outside-hours","notice","horizon","appointment","no-lesson","late"] } } } },
  "POST /api/v1/member/lessons/:id/move": shape1,
  "POST /api/v1/member/lessons/:id/cancel": shape1,
} as const satisfies Partial<Record<Route, Shape>>;
