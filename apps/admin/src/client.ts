import type {
  AcademySettings,
  BookingRules,
  CalendarChoice,
  CalendarStatus,
  Hours,
  LessonTime,
  NewPackage,
  Order,
  OrderSummary,
  PackageChange,
  Receipt,
  InvitationStatus,
  IssuedInvitation,
  NewPerson,
  ResetLink,
  Student,
  StudentPage,
  StudentSummary,
} from "@bubblychinese/contracts";
import { PAYMENT_METHODS } from "@bubblychinese/contracts/offers";
import {
  call,
  done,
  oneOf,
  readAll,
  readContact,
  readGoogleUrl,
  readPackages,
  send,
  text,
  type Fields,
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

export type StudentUpdate = { name: string; email: string } | { suspended: boolean };

const students = "/api/v1/admin/students";
const order = (id: string) => "/api/v1/admin/orders/" + encodeURIComponent(id);
const lessonPackage = (id: string) => "/api/v1/admin/packages/" + encodeURIComponent(id);
const one = (id: string) => students + "/" + encodeURIComponent(id);

export const adminClient = {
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
  settings: (signal: AbortSignal) => call("/api/v1/admin/academy", readSettings, { signal }),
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
