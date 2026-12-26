import { sql } from "drizzle-orm";
import {
  primaryKey,
  check,
  index,
  integer,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";
import { students } from "./academy";
import { lessons } from "./lessons";

const id = () => text("id").notNull();
const createdAt = () => integer("created_at").notNull();
const method = () => text("method", { enum: ["wise", "paypal", "bank"] }).notNull();

// The terms are copied, so a later price change never reaches an order.
export const orders = sqliteTable(
  "orders",
  {
    id: id(),
    reference: text("reference").notNull(),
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
    // Who got the lessons, once the order is paid.
    studentId: text("student_id").references(() => students.id),
    // Who ordered in the student portal. Empty for orders from the website.
    orderedBy: text("ordered_by").references(() => students.id),
    createdAt: createdAt(),
    closedAt: integer("closed_at"),
  },
  (t) => [
    primaryKey({ columns: [t.id] }),
    uniqueIndex("orders_reference_unique").on(t.reference),
    index("order_state").on(t.state, t.createdAt),
    index("order_buyer").on(t.orderedBy),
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
      .references(() => orders.id),
    amountCents: integer("amount_cents").notNull(),
    currency: text("currency").notNull(),
    method: method(),
    receivedOn: text("received_on").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.id] }),
    uniqueIndex("payments_order_id_unique").on(t.orderId),
    check("payment_amount", sql`${t.amountCents}>0`),
  ],
);
export const packages = sqliteTable(
  "packages",
  {
    id: id(),
    studentId: text("student_id")
      .notNull()
      .references(() => students.id),
    orderId: text("order_id").references(() => orders.id),
    startsOn: text("starts_on").notNull(),
    lastDay: text("last_day").notNull(),
    // The first moment after the last day, in Ines's timezone when it was set.
    expiresAt: integer("expires_at").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.id] }),
    uniqueIndex("packages_order_id_unique").on(t.orderId),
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
    reason: text("reason").notNull(),
    actor: text("actor").notNull(),
    createdAt: createdAt(),
    lessonId: text("lesson_id").references(() => lessons.id),
  },
  (t) => [
    primaryKey({ columns: [t.id] }),
    index("credit_package").on(t.packageId),
    uniqueIndex("single_grant")
      .on(t.packageId)
      .where(sql`${t.kind}='grant'`),
    index("credit_lesson").on(t.lessonId),
    uniqueIndex("single_consume")
      .on(t.lessonId)
      .where(sql`${t.kind}='consume'`),
    // 0002 added the column and these checks together.
    check(
      "entry_lesson",
      sql`${t.kind} not in ('reserve','release','consume') or ${t.lessonId} is not null`,
    ),
    check(
      "entry_lessons",
      sql`(${t.kind}<>'reserve' or ${t.lessons}=-1) and (${t.kind}<>'release' or ${t.lessons}=1) and (${t.kind}<>'consume' or ${t.lessons}=0)`,
    ),
    check("credit_kind", sql`${t.kind} in ('grant','reserve','release','consume','correct')`),
    check("grant_adds", sql`${t.kind}<>'grant' or ${t.lessons}>0`),
  ],
);
export const settings = sqliteTable(
  "settings",
  {
    key: text("key").notNull(),
    value: text("value").notNull(),
  },
  (t) => [primaryKey({ columns: [t.key] })],
);
