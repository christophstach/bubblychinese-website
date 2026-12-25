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

// Use a table-level primary key so Kit keeps NOT NULL on SQLite text keys.
const id = () => text("id").notNull();
const userId = () => text("user_id").references(() => user.id);
const studentId = () => text("student_id").references(() => students.id);
const createdAt = () => integer("created_at").notNull();
const expiresAt = () => integer("expires_at").notNull();
const profile = () => ({ name: text("name").notNull(), email: text("email").notNull() });

export const roles = sqliteTable(
  "roles",
  {
    userId: userId().notNull(),
    role: text("role", { enum: ["member", "admin"] }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.role] }),
    check("role_type", sql`${t.role} in ('member','admin')`),
  ],
);
export const students = sqliteTable(
  "students",
  {
    id: id(),
    userId: userId(),
    ...profile(),
    status: text("status", { enum: ["active", "pending", "suspended"] })
      .notNull()
      .default("pending"),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.id] }),
    uniqueIndex("students_user_id_unique").on(t.userId),
    check("student_status", sql`${t.status} in ('active','pending','suspended')`),
  ],
);
export const contacts = sqliteTable(
  "contacts",
  {
    id: id(),
    ...profile(),
    emailKey: text("email_key").notNull(),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.id] }), index("contact_search").on(t.emailKey)],
);

export const invitations = sqliteTable(
  "invitations",
  {
    id: id(),
    studentId: studentId(),
    purpose: text("purpose").notNull(),
    email: text("email").notNull(),
    version: integer("version").notNull(),
    digest: text("digest").notNull(),
    createdAt: createdAt(),
    expiresAt: expiresAt(),
    revokedAt: integer("revoked_at"),
    acceptedAt: integer("accepted_at"),
    acceptedBy: text("accepted_by").references(() => user.id),
  },
  (t) => {
    const open = sql`${t.revokedAt} is null and ${t.acceptedAt} is null`;
    return [
      primaryKey({ columns: [t.id] }),
      uniqueIndex("invitations_digest_unique").on(t.digest),
      uniqueIndex("invitation_version").on(t.id, t.version),
      uniqueIndex("student_version").on(t.studentId, t.purpose, t.version),
      uniqueIndex("admin_version")
        .on(t.email, t.version)
        .where(sql`${t.studentId} is null`),
      uniqueIndex("open_student").on(t.studentId, t.purpose).where(open),
      uniqueIndex("open_admin")
        .on(t.email)
        .where(sql`${open} and ${t.studentId} is null`),
      check("recipient", sql`${t.email}=lower(trim(${t.email}))`),
      check(
        "accepted",
        sql`(${t.acceptedAt} is null)=(${t.acceptedBy} is null) and (${t.revokedAt} is null or ${t.acceptedAt} is null)`,
      ),
    ];
  },
);
export const attempts = sqliteTable(
  "attempts",
  {
    id: id(),
    invitationId: text("invitation_id").notNull(),
    version: integer("version").notNull(),
    portal: text("portal", { enum: ["members", "admin"] }).notNull(),
    browserDigest: text("browser_digest").notNull(),
    oauthDigest: text("oauth_digest"),
    createdAt: createdAt(),
    expiresAt: expiresAt(),
    consumedAt: integer("consumed_at"),
  },
  (t) => [
    primaryKey({ columns: [t.id] }),
    uniqueIndex("attempts_browser_digest_unique").on(t.browserDigest),
    uniqueIndex("attempts_oauth_digest_unique").on(t.oauthDigest),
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
  (t) => [primaryKey({ columns: [t.id] }), index("audit_target").on(t.target, t.createdAt)],
);
export const rateLimits = sqliteTable(
  "rate_limits",
  { key: text("key").notNull(), count: integer("count").notNull(), expiresAt: expiresAt() },
  (t) => [primaryKey({ columns: [t.key] }), index("limit_expiry").on(t.expiresAt)],
);
export const outbox = sqliteTable(
  "outbox",
  {
    id: id(),
    deliveryKey: text("delivery_key").notNull(),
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
    primaryKey({ columns: [t.id] }),
    uniqueIndex("outbox_delivery_key_unique").on(t.deliveryKey),
    index("due_mail").on(t.state, t.nextAttempt),
    index("mail_expiry").on(t.expiresAt),
    index("invite_mail").on(t.invitationId),
    check("recipient_reference", sql`(${t.userId} is null)<>(${t.invitationId} is null)`),
  ],
);
