import type {
  AcademySettings,
  AdminBooking,
  AdminCancellation,
  AdminLesson,
  AdminMove,
  Attendance,
  Attention,
  BookingRules,
  CalendarChoice,
  CalendarStatus,
  Doubt,
  Hours,
  IntroductionChange,
  Introductions,
  IntroductionUse,
  LessonsShown,
  LessonTime,
  NewPackage,
  Order,
  OrderSummary,
  PackageChange,
  Range,
  Receipt,
  Resolution,
  RestChange,
  SeriesDraft,
  Settlement,
  InvitationStatus,
  IssuedInvitation,
  NewPerson,
  ResetLink,
  Student,
  StudentPage,
  StudentSummary,
  Today,
} from "@bubblychinese/contracts";
import { PAYMENT_METHODS } from "@bubblychinese/contracts/offers";
import {
  done,
  oneOf,
  readAll,
  readContact,
  readGoogleUrl,
  readLesson,
  readPackages,
  readPlan,
  readRestPlan,
  readTimes,
  request,
  text,
  isFields,
  type Fields,
  type Result,
  type Timed,
} from "@bubblychinese/portal-ui/client";

const STATUSES: Student["status"][] = ["pending", "active", "suspended"];
const STATES: InvitationStatus["state"][] = ["open", "accepted", "expired", "revoked"];
const DELIVERIES: InvitationStatus["delivery"][] = ["queued", "sent", "failed", "cancelled"];

function readSummary(body: Fields): StudentSummary | null {
  const [id, name, status] = [text(body.id), text(body.name), oneOf(STATUSES, body.status)];
  return id === null || name === null || status === undefined ? null : { id, name, status };
}
function readStudent(body: Fields): Student | null {
  const [contact, status] = [readContact(body), oneOf(STATUSES, body.status)];
  return contact === null || status === undefined || typeof body.enforceCredits !== "boolean"
    ? null
    : { ...contact, status, enforceCredits: body.enforceCredits };
}
function readPage(body: Fields): StudentPage | null {
  const items = readAll(body.items, readSummary);
  return items === null || typeof body.total !== "number"
    ? null
    : { items, total: body.total, next: text(body.next) };
}
function readInvitation(body: Fields): InvitationStatus | null {
  const [id, email] = [text(body.id), text(body.email)];
  const [state, delivery] = [oneOf(STATES, body.state), oneOf(DELIVERIES, body.delivery)];
  const { version, expiresAt } = body;
  if (id === null || email === null || state === undefined || delivery === undefined) return null;
  if (typeof version !== "number" || typeof expiresAt !== "number") return null;
  // This portal has no use for the selected records yet.
  return { id, email, state, delivery, version, expiresAt, contactIds: [] };
}
function readIssued(body: Fields): IssuedInvitation | null {
  const invitation = readInvitation(body);
  return invitation && { ...invitation, link: text(body.link) };
}
function readResetLink(body: Fields): ResetLink | null {
  const link = text(body.link);
  return link === null || typeof body.expiresAt !== "number"
    ? null
    : { link, expiresAt: body.expiresAt };
}

const ORDER_STATES: Order["state"][] = ["pending", "paid", "cancelled"];
function readOrderSummary(body: Fields): OrderSummary | null {
  const [id, reference, name] = [text(body.id), text(body.reference), text(body.name)];
  const state = oneOf(ORDER_STATES, body.state);
  const { lessons, amountCents, createdAt } = body;
  if (id === null || reference === null || name === null || state === undefined) return null;
  if (typeof lessons !== "number" || typeof amountCents !== "number") return null;
  return typeof createdAt === "number"
    ? { id, reference, name, state, lessons, amountCents, createdAt }
    : null;
}
function readOrder(body: Fields): Order | null {
  const summary = readOrderSummary(body);
  const [email, instructions] = [text(body.email), text(body.instructions)];
  const [method, matches] = [
    oneOf(PAYMENT_METHODS, body.method),
    readAll(body.matches, readSummary),
  ];
  return summary === null ||
    email === null ||
    instructions === null ||
    method === undefined ||
    matches === null ||
    typeof body.weeks !== "number"
    ? null
    : {
        ...summary,
        email,
        instructions,
        method,
        matches,
        weeks: body.weeks,
        studentId: text(body.studentId),
      };
}
function readSettings(body: Fields): AcademySettings | null {
  const [timezone, wise] = [text(body.timezone), text(body.wise)];
  const [paypal, bank] = [text(body.paypal), text(body.bank)];
  return timezone === null || wise === null || paypal === null || bank === null
    ? null
    : { timezone, wise, paypal, bank };
}

function readHours(body: Fields): Hours | null {
  const [from, to] = [text(body.from), text(body.to)];
  return from === null || to === null ? null : { from, to };
}
function readException(body: Fields): BookingRules["exceptions"][number] | null {
  const [day, hours] = [text(body.day), readAll(body.hours, readHours)];
  return day === null || hours === null ? null : { day, hours };
}
function readWeek(value: unknown): Hours[][] | null {
  if (!Array.isArray(value)) return null;
  const days = value.map((day: unknown) => readAll(day, readHours));
  return days.every((day) => day !== null) ? days : null;
}
function readRules(body: Fields): BookingRules | null {
  const weekly = readWeek(body.weekly);
  const exceptions = readAll(body.exceptions, readException);
  const [zoomUrl, { noticeHours, weeksAhead, cutoffHours }] = [text(body.zoomUrl), body];
  if (weekly === null || exceptions === null || zoomUrl === null) return null;
  if (typeof noticeHours !== "number" || typeof weeksAhead !== "number") return null;
  return typeof cutoffHours === "number"
    ? { weekly, exceptions, noticeHours, weeksAhead, cutoffHours, zoomUrl }
    : null;
}

const CALENDAR_STATES: CalendarStatus["state"][] = ["none", "connected", "disconnected"];
function readChoice(body: Fields): CalendarChoice | null {
  const [id, name] = [text(body.id), text(body.name)];
  return id === null || name === null ? null : { id, name };
}
function readCalendar(body: Fields): CalendarStatus | null {
  const state = oneOf(CALENDAR_STATES, body.state);
  const calendars = readAll(body.calendars, readChoice);
  if (state === undefined || (calendars === null && body.calendars !== null)) return null;
  return {
    state,
    account: text(body.account),
    calendarId: text(body.calendarId),
    calendarName: text(body.calendarName),
    calendars,
  };
}

function readLessonTime(body: Fields): LessonTime | null {
  const [id, { startsAt }] = [text(body.id), body];
  return id === null || typeof startsAt !== "number" ? null : { id, startsAt };
}

function readAdminLesson(body: Fields): AdminLesson | null {
  const [lesson, name, email] = [readLesson(body), text(body.name), text(body.email)];
  const instructions = text(body.instructions);
  if (lesson === null || name === null || email === null || instructions === null) return null;
  return {
    ...lesson,
    studentId: text(body.studentId),
    contactId: text(body.contactId),
    name,
    email,
    suspended: body.suspended === true,
    goals: text(body.goals),
    packageId: text(body.packageId),
    paymentMethod: oneOf(PAYMENT_METHODS, body.paymentMethod) ?? null,
    instructions,
  };
}
const readAdminLessons = (body: Fields) => readAll(body, readAdminLesson);
const readFirstLesson = (body: Fields) => readAdminLessons(body)?.[0] ?? null;

function readShown<T>(
  value: unknown,
  read: (body: Fields) => T | null,
): { items: T[]; more: boolean } | null {
  if (!isFields(value) || typeof value.more !== "boolean") return null;
  const items = readAll(value.items, read);
  return items && { items, more: value.more };
}
const readLessonsShown = (value: unknown): LessonsShown | null => readShown(value, readAdminLesson);

const DOUBTS: Doubt["kind"][] = ["create", "move", "cancel", "rest", "zoom"];
const ANSWERS: Doubt["answers"][number][] = ["done", "undone"];
function readDoubt(body: Fields): Doubt | null {
  const [job, kind] = [text(body.job), oneOf(DOUBTS, body.kind)];
  if (job === null || kind === undefined || !Array.isArray(body.answers)) return null;
  const { movingTo, answers } = body;
  return {
    job,
    kind,
    movingTo: typeof movingTo === "number" ? movingTo : null,
    answers: ANSWERS.filter((answer) => answers.includes(answer)),
  };
}
const CONCERNS: Attention["kind"][] = [
  "failed-booking",
  "failed-move",
  "unclear-event",
  "paid-cancellation",
  "overlap",
  "moved-in-google",
  "deleted-in-google",
  "declined",
  "calendar-unreachable",
];
function readAttention(body: Fields): Attention | null {
  const [id, details, kind] = [text(body.id), text(body.details), oneOf(CONCERNS, body.kind)];
  const [doubts, { seenAt }] = [readAll(body.doubts, readDoubt), body];
  const lesson = isFields(body.lesson) ? readAdminLesson(body.lesson) : null;
  if (id === null || details === null || kind === undefined || doubts === null) return null;
  if (typeof seenAt !== "number" || (lesson === null && body.lesson !== null)) return null;
  return { id, kind, details, seenAt, lesson, doubts };
}
function readToday(body: Fields): Today | null {
  const timezone = text(body.timezone);
  const [lessons, toMark] = [readLessonsShown(body.lessons), readLessonsShown(body.toMark)];
  const unpaidTrials = readLessonsShown(body.unpaidTrials);
  const outstanding = readLessonsShown(body.outstanding);
  const suspended = readLessonsShown(body.suspended);
  const attention = readShown(body.attention, readAttention);
  if (timezone === null || lessons === null || toMark === null || unpaidTrials === null)
    return null;
  if (outstanding === null || suspended === null || attention === null) return null;
  return { timezone, lessons, toMark, unpaidTrials, outstanding, suspended, attention };
}

const USES: IntroductionUse["state"][] = ["free", "booked", "used"];
function readUse(value: unknown): IntroductionUse | null {
  if (!isFields(value)) return null;
  const state = oneOf(USES, value.state);
  const lesson = isFields(value.lesson) ? readLessonTime(value.lesson) : null;
  return state === undefined ? null : { state, lesson };
}
function readIntroductions(body: Fields): Introductions | null {
  const [first, second] = [readUse(body.call), readUse(body.trial)];
  const matches = readAll(body.matches, readSummary);
  return first && second && matches && { call: first, trial: second, matches };
}

export type StudentUpdate = { name: string; email: string } | { suspended: boolean };

export interface LessonSearch extends Range {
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
  const page = await request(
    "GET /api/v1/admin/lessons",
    { query: { from, to, ...(student === undefined ? {} : { student }) }, signal },
    readLessonsShown,
  );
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
  today: (signal: AbortSignal) => request("GET /api/v1/admin/today", { signal }, readToday),
  lessons: lessonsIn,
  lesson: (id: string, signal: AbortSignal) =>
    request("GET /api/v1/admin/lessons/:id", { params: { id }, signal }, readAdminLesson),
  times: (timed: Timed, range: Range, signal: AbortSignal) =>
    request("GET /api/v1/admin/times", { query: { ...timed, ...range }, signal }, readTimes),
  bookLesson: (id: string, booking: AdminBooking, key: string) =>
    request(
      "POST /api/v1/admin/students/:id/lessons",
      { params: { id }, body: booking, key },
      readFirstLesson,
    ),
  bookLessons: (id: string, booking: AdminBooking, key: string) =>
    request(
      "POST /api/v1/admin/students/:id/lessons",
      { params: { id }, body: booking, key },
      readAdminLessons,
    ),
  planForStudent: (id: string, draft: SeriesDraft, signal?: AbortSignal) =>
    request(
      "POST /api/v1/admin/students/:id/lessons/plan",
      { params: { id }, body: draft, signal },
      readPlan,
    ),
  planRest: (id: string, draft: SeriesDraft, signal?: AbortSignal) =>
    request(
      "POST /api/v1/admin/lessons/:id/rest/plan",
      { params: { id }, body: draft, signal },
      readRestPlan,
    ),
  changeRest: (id: string, change: RestChange, key: string) =>
    request(
      "POST /api/v1/admin/lessons/:id/rest",
      { params: { id }, body: change, key },
      readAdminLessons,
    ),
  moveLesson: (id: string, move: AdminMove, key: string) =>
    request(
      "POST /api/v1/admin/lessons/:id/move",
      { params: { id }, body: move, key },
      readAdminLesson,
    ),
  cancelLesson: (id: string, cancellation: AdminCancellation, key: string) =>
    request(
      "POST /api/v1/admin/lessons/:id/cancel",
      { params: { id }, body: cancellation, key },
      readAdminLesson,
    ),
  markLesson: (id: string, outcome: Attendance, key: string) =>
    request(
      "POST /api/v1/admin/lessons/:id/mark",
      { params: { id }, body: { outcome }, key },
      readAdminLesson,
    ),
  settleLesson: (id: string, settlement: Settlement, key: string) =>
    request(
      "POST /api/v1/admin/lessons/:id/settle",
      { params: { id }, body: settlement, key },
      readAdminLesson,
    ),
  resolve: (id: string, resolution: Resolution, key: string) =>
    request(
      "POST /api/v1/admin/attention/:id/resolve",
      { params: { id }, body: resolution, key },
      ({ resolved }) => (typeof resolved === "boolean" ? { resolved } : null),
    ),
  everyStudent: (signal: AbortSignal) => everyStudent(signal),
  students: (signal?: AbortSignal, cursor?: string) =>
    request(
      "GET /api/v1/admin/students",
      { query: cursor === undefined ? {} : { cursor }, signal },
      readPage,
    ),
  student: (id: string, signal: AbortSignal) =>
    request("GET /api/v1/admin/students/:id", { params: { id }, signal }, readStudent),
  createStudent: (person: NewPerson, key: string) =>
    request("POST /api/v1/admin/students", { body: person, key }, readStudent),
  changeStudent: (id: string, change: StudentUpdate, reason: string) =>
    request(
      "PATCH /api/v1/admin/students/:id",
      { params: { id }, body: { ...change, reason }, key: crypto.randomUUID() },
      readStudent,
    ),
  deleteStudent: (id: string, key: string) =>
    request("POST /api/v1/admin/students/:id/delete", { params: { id }, key }, done),
  invitations: (id: string, signal: AbortSignal) =>
    request("GET /api/v1/admin/students/:id/invitations", { params: { id }, signal }, (body) =>
      readAll(body, readInvitation),
    ),
  invite: (id: string, email: string) =>
    request(
      "POST /api/v1/admin/students/:id/invitations",
      {
        params: { id },
        body: { email, contactIds: [], reason: "Link created in the admin portal" },
        key: crypto.randomUUID(),
      },
      readIssued,
    ),
  cancelInvitation: (id: string) =>
    request(
      "POST /api/v1/admin/invitations/:id/revoke",
      {
        params: { id },
        body: { reason: "Cancelled in the admin portal" },
        key: crypto.randomUUID(),
      },
      done,
    ),
  resetLink: (id: string) =>
    request("POST /api/v1/admin/students/:id/reset-link", { params: { id } }, readResetLink),
  // Sent in the body, so the address doesn't end up in logs.
  introductions: (email: string, signal: AbortSignal) =>
    request("POST /api/v1/admin/introductions", { body: { email }, signal }, readIntroductions),
  setIntroduction: (change: IntroductionChange, key: string) =>
    request("PATCH /api/v1/admin/introductions", { body: change, key }, readIntroductions),
  orders: (signal: AbortSignal) =>
    request("GET /api/v1/admin/orders", { signal }, (body) => readAll(body, readOrderSummary)),
  order: (id: string, signal: AbortSignal) =>
    request("GET /api/v1/admin/orders/:id", { params: { id }, signal }, readOrder),
  confirmOrder: (id: string, receipt: Receipt, key: string) =>
    request(
      "POST /api/v1/admin/orders/:id/confirm",
      { params: { id }, body: receipt, key },
      (body) => text(body.studentId),
    ),
  cancelOrder: (id: string, reason: string) =>
    request(
      "POST /api/v1/admin/orders/:id/cancel",
      { params: { id }, body: { reason }, key: crypto.randomUUID() },
      readOrder,
    ),
  packages: (id: string, signal: AbortSignal) =>
    request("GET /api/v1/admin/students/:id/packages", { params: { id }, signal }, readPackages),
  addPackage: (id: string, input: NewPackage, key: string) =>
    request(
      "POST /api/v1/admin/students/:id/packages",
      { params: { id }, body: input, key },
      readPackages,
    ),
  changePackage: (id: string, input: PackageChange, key: string) =>
    request(
      "POST /api/v1/admin/packages/:id/change",
      { params: { id }, body: input, key },
      readPackages,
    ),
  // The booked lessons that this last day would leave out.
  lessonsBeyond: (id: string, lastDay: string) =>
    request(
      "GET /api/v1/admin/packages/:id/lessons-beyond",
      { params: { id }, query: { lastDay } },
      (body) => readAll(body, readLessonTime),
    ),
  settings: (signal?: AbortSignal) =>
    request("GET /api/v1/admin/academy", { signal }, readSettings),
  saveSettings: (settings: AcademySettings) =>
    request("PATCH /api/v1/admin/academy", { body: settings }, readSettings),
  hours: (signal: AbortSignal) => request("GET /api/v1/admin/hours", { signal }, readRules),
  saveHours: (rules: BookingRules) =>
    request("PATCH /api/v1/admin/hours", { body: rules }, readRules),
  calendar: (signal: AbortSignal) =>
    request("GET /api/v1/admin/calendar", { signal }, readCalendar),
  connectCalendar: () => request("POST /api/v1/admin/calendar/connect", {}, readGoogleUrl),
  chooseCalendar: (calendarId: string) =>
    request("PATCH /api/v1/admin/calendar", { body: { calendarId } }, readCalendar),
};
