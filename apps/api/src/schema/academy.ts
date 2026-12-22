import { sql } from "drizzle-orm";
import {
  sqliteTable,
  text,
  integer,
  uniqueIndex,
  index,
  primaryKey,
  check,
  foreignKey,
} from "drizzle-orm/sqlite-core";
import { user } from "./auth";

const id = () => text("id").primaryKey();
const userId = () => text("user_id").references(() => user.id);
const studentId = () => text("student_id").references(() => students.id);
const createdAt = () => integer("created_at").notNull();
const expiresAt = () => integer("expires_at").notNull();
const profile = () => ({ name: text("name").notNull(), email: text("email").notNull() });

export const roles = sqliteTable(
  "roles",
  {
    userId: userId().notNull(),
    role: text("role", { enum: ["member", "teacher", "admin"] }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.role] }),
    check("role_type", sql`${t.role} in ('member','teacher','admin')`),
  ],
);
export const teachers = sqliteTable("teachers", {
  id: id(),
  userId: userId().notNull().unique(),
  name: text("name").notNull(),
});
export const students = sqliteTable(
  "students",
  {
    id: id(),
    userId: userId().unique(),
    ...profile(),
    status: text("status", { enum: ["active", "pending", "suspended"] })
      .notNull()
      .default("pending"),
    enforceCredits: integer("enforce_credits", { mode: "boolean" }).notNull().default(true),
    createdAt: createdAt(),
  },
  (t) => [
    check("student_status", sql`${t.status} in ('active','pending','suspended')`),
    check("credit_policy", sql`${t.enforceCredits} in (0,1)`),
  ],
);
export const assignments = sqliteTable(
  "assignments",
  {
    id: id(),
    teacherId: text("teacher_id")
      .notNull()
      .references(() => teachers.id),
    studentId: studentId().notNull(),
    startsAt: integer("starts_at").notNull(),
    endsAt: integer("ends_at"),
  },
  (t) => [
    uniqueIndex("live_assignment")
      .on(t.teacherId, t.studentId)
      .where(sql`${t.endsAt} is null`),
    index("student_assignments").on(t.studentId),
    check("assignment_dates", sql`${t.endsAt}>=${t.startsAt}`),
  ],
);
export const contacts = sqliteTable(
  "contacts",
  {
    id: id(),
    ...profile(),
    emailKey: text("email_key").notNull(),
    studentId: studentId(),
    createdAt: createdAt(),
  },
  (t) => [
    index("contact_search").on(t.emailKey, t.studentId),
    index("contact_owner").on(t.studentId),
  ],
);

export const invitations = sqliteTable(
  "invitations",
  {
    id: id(),
    studentId: studentId(),
    purpose: text("purpose").notNull(),
    email: text("email").notNull(),
    version: integer("version").notNull(),
    digest: text("digest").notNull().unique(),
    createdAt: createdAt(),
    expiresAt: expiresAt(),
    revokedAt: integer("revoked_at"),
    acceptedAt: integer("accepted_at"),
    acceptedBy: text("accepted_by").references(() => user.id),
  },
  (t) => {
    const open = sql`${t.revokedAt} is null and ${t.acceptedAt} is null`;
    return [
      uniqueIndex("invitation_version").on(t.id, t.version),
      uniqueIndex("student_version").on(t.studentId, t.purpose, t.version),
      uniqueIndex("staff_version")
        .on(t.email, t.version)
        .where(sql`${t.studentId} is null`),
      uniqueIndex("open_student").on(t.studentId, t.purpose).where(open),
      uniqueIndex("open_staff")
        .on(t.email)
        .where(sql`${open} and ${t.studentId} is null`),
      index("invite_expiry").on(t.expiresAt),
      check("recipient", sql`${t.email}=lower(trim(${t.email}))`),
      check(
        "accepted",
        sql`(${t.acceptedAt} is null)=(${t.acceptedBy} is null) and (${t.revokedAt} is null or ${t.acceptedAt} is null)`,
      ),
    ];
  },
);
export const invitationContacts = sqliteTable(
  "invitation_contacts",
  {
    invitationId: text("invitation_id")
      .notNull()
      .references(() => invitations.id),
    contactId: text("contact_id")
      .notNull()
      .references(() => contacts.id),
  },
  (t) => [primaryKey({ columns: [t.invitationId, t.contactId] })],
);
export const attempts = sqliteTable(
  "attempts",
  {
    id: id(),
    invitationId: text("invitation_id").notNull(),
    version: integer("version").notNull(),
    portal: text("portal", { enum: ["members", "admin"] }).notNull(),
    browserDigest: text("browser_digest").notNull().unique(),
    oauthDigest: text("oauth_digest").unique(),
    createdAt: createdAt(),
    expiresAt: expiresAt(),
    consumedAt: integer("consumed_at"),
  },
  (t) => [
    foreignKey({
      columns: [t.invitationId, t.version],
      foreignColumns: [invitations.id, invitations.version],
    }),
    index("attempt_invite").on(t.invitationId),
    index("attempt_expiry").on(t.expiresAt),
  ],
);
const action = () => ({
  actor: text("actor").notNull(),
  action: text("action").notNull(),
  target: text("target").notNull(),
  createdAt: createdAt(),
});
export const operations = sqliteTable(
  "operations",
  {
    ...action(),
    key: text("key").notNull(),
    fingerprint: text("fingerprint").notNull(),
    result: text("result").notNull(),
  },
  (t) => [primaryKey({ columns: [t.actor, t.action, t.target, t.key] })],
);
export const writeGuard = sqliteTable(
  "write_guard",
  { affected: integer("affected").notNull() },
  (t) => [check("write_matched", sql`${t.affected}>0`)],
);
export const audit = sqliteTable(
  "audit",
  { id: id(), ...action(), reason: text("reason").notNull() },
  (t) => [index("audit_target").on(t.target, t.createdAt)],
);
export const rateLimits = sqliteTable(
  "rate_limits",
  { key: text("key").primaryKey(), count: integer("count").notNull(), expiresAt: expiresAt() },
  (t) => [index("limit_expiry").on(t.expiresAt)],
);
export const outbox = sqliteTable(
  "outbox",
  {
    id: id(),
    deliveryKey: text("delivery_key").notNull().unique(),
    invitationId: text("invitation_id").references(() => invitations.id),
    userId: userId(),
    purpose: text("purpose").notNull(),
    version: integer("version").notNull(),
    ciphertext: text("ciphertext"),
    state: text("state", { enum: ["queued", "sent", "failed", "cancelled"] })
      .notNull()
      .default("queued"),
    retries: integer("retries").notNull().default(0),
    nextAttempt: integer("next_attempt").notNull(),
    leaseId: text("lease_id"),
    leaseUntil: integer("lease_until"),
    createdAt: createdAt(),
    expiresAt: expiresAt(),
  },
  (t) => [
    index("due_mail").on(t.state, t.nextAttempt),
    index("mail_expiry").on(t.expiresAt),
    index("invite_mail").on(t.invitationId),
    check("recipient_reference", sql`(${t.userId} is null)<>(${t.invitationId} is null)`),
  ],
);
