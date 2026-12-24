import { sql } from "drizzle-orm";
import { check, index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import { students } from "./academy";
import { lessons } from "./lessons";

const id = () => text("id").primaryKey();
const createdAt = () => integer("created_at").notNull();
const method = () => text("method", { enum: ["wise", "paypal", "bank"] }).notNull();

// The terms are copied, so a later price change never reaches an order.
export const orders = sqliteTable(
  "orders",
  {
    id: id(),
    reference: text("reference").notNull().unique(),
    name: text("name").notNull(),
    email: text("email").notNull(),
    method: method(),
    offerId: text("offer_id").notNull(),
    lessons: integer("lessons").notNull(),
    weeks: integer("weeks").notNull(),
    amountCents: integer("amount_cents").notNull(),
    state: text("state", { enum: ["pending", "paid", "cancelled"] })
      .notNull()
      .default("pending"),
    studentId: text("student_id").references(() => students.id),
    createdAt: createdAt(),
    closedAt: integer("closed_at"),
  },
  (t) => [
    index("order_state").on(t.state, t.createdAt),
    check("order_states", sql`${t.state} in ('pending','paid','cancelled')`),
    check("order_method", sql`${t.method} in ('wise','paypal','bank')`),
    check("order_terms", sql`${t.lessons}>0 and ${t.weeks}>0 and ${t.amountCents}>0`),
    check("order_student", sql`(${t.state}='paid')=(${t.studentId} is not null)`),
  ],
);
export const payments = sqliteTable(
  "payments",
  {
    id: id(),
    orderId: text("order_id")
      .notNull()
      .unique()
      .references(() => orders.id),
    amountCents: integer("amount_cents").notNull(),
    currency: text("currency").notNull(),
    method: method(),
    receivedOn: text("received_on").notNull(),
    createdAt: createdAt(),
  },
  (t) => [check("payment_amount", sql`${t.amountCents}>0`)],
);
export const packages = sqliteTable(
  "packages",
  {
    id: id(),
    studentId: text("student_id")
      .notNull()
      .references(() => students.id),
    orderId: text("order_id")
      .unique()
      .references(() => orders.id),
    startsOn: text("starts_on").notNull(),
    lastDay: text("last_day").notNull(),
    // The first moment after the last day, in Ines's timezone when it was set.
    expiresAt: integer("expires_at").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    index("package_student").on(t.studentId, t.expiresAt),
    check("package_days", sql`${t.lastDay}>=${t.startsOn}`),
  ],
);
// The balance is the sum of these. A trigger keeps written entries as they are.
export const creditEntries = sqliteTable(
  "credit_entries",
  {
    id: id(),
    packageId: text("package_id")
      .notNull()
      .references(() => packages.id),
    kind: text("kind", { enum: ["grant", "reserve", "release", "consume", "correct"] }).notNull(),
    lessons: integer("lessons").notNull(),
    // Required for reserve, release and consume, with fixed lesson deltas. 0002 adds those checks by hand.
    lessonId: text("lesson_id").references(() => lessons.id),
    reason: text("reason").notNull(),
    actor: text("actor").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    index("credit_package").on(t.packageId),
    uniqueIndex("single_grant")
      .on(t.packageId)
      .where(sql`${t.kind}='grant'`),
    index("credit_lesson").on(t.lessonId),
    uniqueIndex("single_consume")
      .on(t.lessonId)
      .where(sql`${t.kind}='consume'`),
    check("credit_kind", sql`${t.kind} in ('grant','reserve','release','consume','correct')`),
    check("grant_adds", sql`${t.kind}<>'grant' or ${t.lessons}>0`),
  ],
);
export const settings = sqliteTable("settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
});
