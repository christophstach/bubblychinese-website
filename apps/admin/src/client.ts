import type {
  InvitationStatus,
  IssuedInvitation,
  NewPerson,
  ResetLink,
  Student,
  StudentPage,
  StudentSummary,
} from "@bubblychinese/contracts";
import {
  call,
  done,
  isFields,
  readContact,
  send,
  text,
  type Fields,
} from "@bubblychinese/portal-ui/client";

const STATUSES: Student["status"][] = ["pending", "active", "suspended"];
const STATES: InvitationStatus["state"][] = ["open", "accepted", "expired", "revoked"];
const DELIVERIES: InvitationStatus["delivery"][] = ["queued", "sent", "failed", "cancelled"];
const oneOf = <T extends string>(allowed: T[], value: unknown) =>
  allowed.find((entry) => entry === value);

// Reads every entry or, if one is wrong, nothing.
function readAll<T>(value: unknown, read: (entry: Fields) => T | null): T[] | null {
  if (!Array.isArray(value)) return null;
  const entries = value.flatMap((entry: unknown) => (isFields(entry) ? (read(entry) ?? []) : []));
  return entries.length === value.length ? entries : null;
}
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

export type StudentUpdate = { name: string; email: string } | { suspended: boolean };

const students = "/api/v1/admin/students";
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
};
