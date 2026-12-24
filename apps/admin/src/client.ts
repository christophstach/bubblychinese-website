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
  call,
  callTimes,
  done,
  oneOf,
  readAll,
  readContact,
  readGoogleUrl,
  readLesson,
  readPackages,
  readPlan,
  readRestPlan,
  send,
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

const students = "/api/v1/admin/students";
const order = (id: string) => "/api/v1/admin/orders/" + encodeURIComponent(id);
const lessonPackage = (id: string) => "/api/v1/admin/packages/" + encodeURIComponent(id);
const one = (id: string) => students + "/" + encodeURIComponent(id);

const lessons = "/api/v1/admin/lessons";
const oneLesson = (id: string) => lessons + "/" + encodeURIComponent(id);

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
  const query = new URLSearchParams({
    from: String(from),
    to: String(to),
    ...(student === undefined ? {} : { student }),
  });
  const page = await call(
    lessons + "?" + query.toString(),
    readLessonsShown,
    signal ? { signal } : {},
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
  today: (signal: AbortSignal) => call("/api/v1/admin/today", readToday, { signal }),
  lessons: lessonsIn,
  lesson: (id: string, signal: AbortSignal) => call(oneLesson(id), readAdminLesson, { signal }),
  times: (timed: Timed, range: Range, signal: AbortSignal) =>
    callTimes("/api/v1/admin/times", timed, range, signal),
  bookLesson: (studentId: string, booking: AdminBooking, key: string) =>
    send(one(studentId) + "/lessons", booking, readFirstLesson, { key }),
  bookLessons: (studentId: string, booking: AdminBooking, key: string) =>
    send(one(studentId) + "/lessons", booking, readAdminLessons, { key }),
  planForStudent: (studentId: string, draft: SeriesDraft, signal?: AbortSignal) =>
    send(one(studentId) + "/lessons/plan", draft, readPlan, signal ? { signal } : {}),
  planRest: (id: string, draft: SeriesDraft, signal?: AbortSignal) =>
    send(oneLesson(id) + "/rest/plan", draft, readRestPlan, signal ? { signal } : {}),
  changeRest: (id: string, change: RestChange, key: string) =>
    send(oneLesson(id) + "/rest", change, readAdminLessons, { key }),
  moveLesson: (id: string, move: AdminMove, key: string) =>
    send(oneLesson(id) + "/move", move, readAdminLesson, { key }),
  cancelLesson: (id: string, cancellation: AdminCancellation, key: string) =>
    send(oneLesson(id) + "/cancel", cancellation, readAdminLesson, { key }),
  markLesson: (id: string, outcome: Attendance, key: string) =>
    send(oneLesson(id) + "/mark", { outcome }, readAdminLesson, { key }),
  settleLesson: (id: string, settlement: Settlement, key: string) =>
    send(oneLesson(id) + "/settle", settlement, readAdminLesson, { key }),
  resolve: (id: string, resolution: Resolution, key: string) =>
    send(
      "/api/v1/admin/attention/" + encodeURIComponent(id) + "/resolve",
      resolution,
      ({ resolved }) => (typeof resolved === "boolean" ? { resolved } : null),
      { key },
    ),
  everyStudent: (signal: AbortSignal) => everyStudent(signal),
  students: (signal?: AbortSignal, cursor?: string) =>
    call(
      students + (cursor === undefined ? "" : "?cursor=" + encodeURIComponent(cursor)),
      readPage,
      signal ? { signal } : {},
    ),
  student: (id: string, signal: AbortSignal) => call(one(id), readStudent, { signal }),
  createStudent: (person: NewPerson, key: string) => send(students, person, readStudent, { key }),
  changeStudent: (id: string, change: StudentUpdate, reason: string) =>
    send(one(id), { ...change, reason }, readStudent, {
      method: "PATCH",
      key: crypto.randomUUID(),
    }),
  deleteStudent: (id: string, key: string) => send(one(id) + "/delete", {}, done, { key }),
  invitations: (id: string, signal: AbortSignal) =>
    call(one(id) + "/invitations", (body) => readAll(body, readInvitation), { signal }),
  invite: (id: string, email: string) =>
    send(
      one(id) + "/invitations",
      { email, contactIds: [], reason: "Link created in the admin portal" },
      readIssued,
      { key: crypto.randomUUID() },
    ),
  cancelInvitation: (id: string) =>
    send(
      "/api/v1/admin/invitations/" + encodeURIComponent(id) + "/revoke",
      { reason: "Cancelled in the admin portal" },
      done,
      { key: crypto.randomUUID() },
    ),
  resetLink: (id: string) => send(one(id) + "/reset-link", {}, readResetLink),
  // Sent in the body, so the address doesn't end up in logs.
  introductions: (email: string, signal: AbortSignal) =>
    send("/api/v1/admin/introductions", { email }, readIntroductions, { signal }),
  setIntroduction: (change: IntroductionChange, key: string) =>
    send("/api/v1/admin/introductions", change, readIntroductions, { method: "PATCH", key }),
  orders: (signal: AbortSignal) =>
    call("/api/v1/admin/orders", (body) => readAll(body, readOrderSummary), { signal }),
  order: (id: string, signal: AbortSignal) => call(order(id), readOrder, { signal }),
  confirmOrder: (id: string, receipt: Receipt, key: string) =>
    send(order(id) + "/confirm", receipt, (body) => text(body.studentId), { key }),
  cancelOrder: (id: string, reason: string) =>
    send(order(id) + "/cancel", { reason }, readOrder, { key: crypto.randomUUID() }),
  packages: (id: string, signal: AbortSignal) =>
    call(one(id) + "/packages", readPackages, { signal }),
  addPackage: (id: string, input: NewPackage, key: string) =>
    send(one(id) + "/packages", input, readPackages, { key }),
  changePackage: (id: string, input: PackageChange, key: string) =>
    send(lessonPackage(id) + "/change", input, readPackages, { key }),
  // The booked lessons that this last day would leave out.
  lessonsBeyond: (id: string, lastDay: string) =>
    call(lessonPackage(id) + "/lessons-beyond?lastDay=" + encodeURIComponent(lastDay), (body) =>
      readAll(body, readLessonTime),
    ),
  settings: (signal?: AbortSignal) =>
    call("/api/v1/admin/academy", readSettings, signal ? { signal } : {}),
  saveSettings: (settings: AcademySettings) =>
    send("/api/v1/admin/academy", settings, readSettings, { method: "PATCH" }),
  hours: (signal: AbortSignal) => call("/api/v1/admin/hours", readRules, { signal }),
  saveHours: (rules: BookingRules) =>
    send("/api/v1/admin/hours", rules, readRules, { method: "PATCH" }),
  calendar: (signal: AbortSignal) => call("/api/v1/admin/calendar", readCalendar, { signal }),
  connectCalendar: () => send("/api/v1/admin/calendar/connect", {}, readGoogleUrl),
  chooseCalendar: (calendarId: string) =>
    send("/api/v1/admin/calendar", { calendarId }, readCalendar, { method: "PATCH" }),
};
