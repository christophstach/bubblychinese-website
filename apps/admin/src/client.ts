import type {
  AcademySettings,
  AdminBooking,
  AdminCancellation,
  AdminLesson,
  AdminMove,
  Attendance,
  BookingRules,
  IntroductionChange,
  NewPackage,
  NewPerson,
  PackageChange,
  Range,
  Receipt,
  Resolution,
  RestChange,
  SeriesDraft,
  Settlement,
  StudentSummary,
  ZoomCredentials,
  ZoomRooms,
} from "@bubblychinese/contracts";
import { answers } from "@bubblychinese/contracts/answers/admin";
import { createRequest, pick, type Result, type Timed } from "@bubblychinese/portal/client";

const request = createRequest(answers);

export type StudentUpdate = { name: string; email: string } | { suspended: boolean };

interface LessonSearch extends Range {
  // Everyone's if missing.
  student?: string | undefined;
}
// Every lesson that starts in the range. The API gives 100 at a time, so this asks until it has
// them all. The next page begins with the last start, because several lessons can have the same.
async function lessonsIn(
  { from, to, student }: LessonSearch,
  signal?: AbortSignal,
  found: ReadonlyMap<string, AdminLesson> = new Map(),
): Promise<Result<AdminLesson[]>> {
  const page = await request("GET /api/v1/admin/lessons", {
    query: { from, to, ...(student === undefined ? {} : { student }) },
    signal,
  });
  if (!page.ok) return page;
  const { items, more } = page.value;
  const all = new Map([...found, ...items.map((lesson) => [lesson.id, lesson] as const)]);
  const last = items.at(-1);
  return more && last && all.size > found.size
    ? lessonsIn({ from: last.startsAt, to, student }, signal, all)
    : { ok: true, value: [...all.values()] };
}

async function everyStudent(
  signal: AbortSignal,
  found: readonly StudentSummary[] = [],
  cursor?: string,
): Promise<Result<StudentSummary[]>> {
  const page = await adminClient.students(signal, cursor);
  if (!page.ok) return page;
  const all = [...found, ...page.value.items];
  const { next } = page.value;
  return next === null || page.value.items.length === 0
    ? { ok: true, value: all }
    : everyStudent(signal, all, next);
}

export const adminClient = {
  today: (signal: AbortSignal) => request("GET /api/v1/admin/today", { signal }),
  lessons: lessonsIn,
  lesson: (id: string, signal: AbortSignal) =>
    request("GET /api/v1/admin/lessons/:id", { params: { id }, signal }),
  times: (timed: Timed, range: Range, signal: AbortSignal) =>
    request("GET /api/v1/admin/times", { query: { ...timed, ...range }, signal }),
  bookLesson: (id: string, booking: AdminBooking, key: string) =>
    pick(
      request("POST /api/v1/admin/students/:id/lessons", { params: { id }, body: booking, key }),
      ([lesson]) => lesson,
    ),
  bookLessons: (id: string, booking: AdminBooking, key: string) =>
    request("POST /api/v1/admin/students/:id/lessons", { params: { id }, body: booking, key }),
  planForStudent: (id: string, draft: SeriesDraft, signal?: AbortSignal) =>
    request("POST /api/v1/admin/students/:id/lessons/plan", {
      params: { id },
      body: draft,
      signal,
    }),
  planRest: (id: string, draft: SeriesDraft, signal?: AbortSignal) =>
    request("POST /api/v1/admin/lessons/:id/rest/plan", { params: { id }, body: draft, signal }),
  changeRest: (id: string, change: RestChange, key: string) =>
    request("POST /api/v1/admin/lessons/:id/rest", { params: { id }, body: change, key }),
  moveLesson: (id: string, move: AdminMove, key: string) =>
    request("POST /api/v1/admin/lessons/:id/move", { params: { id }, body: move, key }),
  cancelLesson: (id: string, cancellation: AdminCancellation, key: string) =>
    request("POST /api/v1/admin/lessons/:id/cancel", { params: { id }, body: cancellation, key }),
  markLesson: (id: string, outcome: Attendance, key: string) =>
    request("POST /api/v1/admin/lessons/:id/mark", { params: { id }, body: { outcome }, key }),
  settleLesson: (id: string, settlement: Settlement, key: string) =>
    request("POST /api/v1/admin/lessons/:id/settle", { params: { id }, body: settlement, key }),
  undoSettlement: (id: string, reason: string, key: string) =>
    request("POST /api/v1/admin/lessons/:id/settle/undo", {
      params: { id },
      body: { reason },
      key,
    }),
  resolve: (id: string, resolution: Resolution, key: string) =>
    request("POST /api/v1/admin/attention/:id/resolve", { params: { id }, body: resolution, key }),
  everyStudent: (signal: AbortSignal) => everyStudent(signal),
  students: (signal?: AbortSignal, cursor?: string) =>
    request("GET /api/v1/admin/students", {
      query: cursor === undefined ? {} : { cursor },
      signal,
    }),
  student: (id: string, signal: AbortSignal) =>
    request("GET /api/v1/admin/students/:id", { params: { id }, signal }),
  createStudent: (person: NewPerson, key: string) =>
    request("POST /api/v1/admin/students", { body: person, key }),
  changeStudent: (id: string, change: StudentUpdate, reason: string) =>
    request("PATCH /api/v1/admin/students/:id", {
      params: { id },
      body: { ...change, reason },
      key: crypto.randomUUID(),
    }),
  deleteStudent: (id: string, key: string) =>
    request("POST /api/v1/admin/students/:id/delete", { params: { id }, key }),
  invitations: (id: string, signal: AbortSignal) =>
    request("GET /api/v1/admin/students/:id/invitations", { params: { id }, signal }),
  invite: (id: string, email: string) =>
    request("POST /api/v1/admin/students/:id/invitations", {
      params: { id },
      body: { email, reason: "Link created in the admin portal" },
      key: crypto.randomUUID(),
    }),
  cancelInvitation: (id: string) =>
    request("POST /api/v1/admin/invitations/:id/revoke", {
      params: { id },
      body: { reason: "Cancelled in the admin portal" },
      key: crypto.randomUUID(),
    }),
  resetLink: (id: string) =>
    request("POST /api/v1/admin/students/:id/reset-link", { params: { id } }),
  // Sent in the body, so the address doesn't end up in logs.
  introductions: (email: string, signal: AbortSignal) =>
    request("POST /api/v1/admin/introductions", { body: { email }, signal }),
  setIntroduction: (change: IntroductionChange, key: string) =>
    request("PATCH /api/v1/admin/introductions", { body: change, key }),
  orders: (signal: AbortSignal) => request("GET /api/v1/admin/orders", { signal }),
  order: (id: string, signal: AbortSignal) =>
    request("GET /api/v1/admin/orders/:id", { params: { id }, signal }),
  confirmOrder: (id: string, receipt: Receipt, key: string) =>
    pick(
      request("POST /api/v1/admin/orders/:id/confirm", { params: { id }, body: receipt, key }),
      ({ studentId }) => studentId,
    ),
  cancelOrder: (id: string, reason: string) =>
    request("POST /api/v1/admin/orders/:id/cancel", {
      params: { id },
      body: { reason },
      key: crypto.randomUUID(),
    }),
  packages: (id: string, signal: AbortSignal) =>
    request("GET /api/v1/admin/students/:id/packages", { params: { id }, signal }),
  addPackage: (id: string, input: NewPackage, key: string) =>
    request("POST /api/v1/admin/students/:id/packages", { params: { id }, body: input, key }),
  changePackage: (id: string, input: PackageChange, key: string) =>
    request("POST /api/v1/admin/packages/:id/change", { params: { id }, body: input, key }),
  // The booked lessons that this last day would leave out.
  lessonsBeyond: (id: string, lastDay: string) =>
    request("GET /api/v1/admin/packages/:id/lessons-beyond", {
      params: { id },
      query: { lastDay },
    }),
  settings: (signal?: AbortSignal) => request("GET /api/v1/admin/academy", { signal }),
  saveSettings: (settings: AcademySettings) =>
    request("PATCH /api/v1/admin/academy", { body: settings }),
  hours: (signal: AbortSignal) => request("GET /api/v1/admin/hours", { signal }),
  saveHours: (rules: BookingRules) => request("PATCH /api/v1/admin/hours", { body: rules }),
  calendar: (signal: AbortSignal) => request("GET /api/v1/admin/calendar", { signal }),
  connectCalendar: () => pick(request("POST /api/v1/admin/calendar/connect", {}), ({ url }) => url),
  chooseCalendar: (calendarId: string) =>
    request("PATCH /api/v1/admin/calendar", { body: { calendarId } }),
  zoom: (signal: AbortSignal) => request("GET /api/v1/admin/zoom", { signal }),
  linkZoom: (credentials: ZoomCredentials) =>
    request("POST /api/v1/admin/zoom/link", { body: credentials }),
  unlinkZoom: () => request("POST /api/v1/admin/zoom/unlink", {}),
  chooseRooms: (rooms: ZoomRooms) => request("PATCH /api/v1/admin/zoom", { body: { rooms } }),
};
