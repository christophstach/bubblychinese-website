import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";
import { contacts, students } from "./academy";
import { packages } from "./orders";

const id = () => text("id").notNull();
const createdAt = () => integer("created_at").notNull();
const startsAt = () => integer("starts_at").notNull();
const endsAt = () => integer("ends_at").notNull();
const lessonId = () => text("lesson_id").references(() => lessons.id);
const method = () => text("method", { enum: ["wise", "paypal", "bank"] });

export const lessons = sqliteTable(
  "lessons",
  {
    id: id(),
    kind: text("kind", { enum: ["call", "trial", "lesson"] }).notNull(),
    studentId: text("student_id").references(() => students.id),
    contactId: text("contact_id").references(() => contacts.id),
    startsAt: startsAt(),
    endsAt: endsAt(),
    timezone: text("timezone").notNull(),
    // The cancellation window when it was booked.
    cutoffHours: integer("cutoff_hours").notNull(),
    goals: text("goals"),
    paymentMethod: text("payment_method", { enum: ["wise", "paypal", "bank"] }),
    seriesId: text("series_id"),
    packageId: text("package_id").references(() => packages.id),
    eventId: text("event_id").notNull(),
    // The original start of this date in a repeating event.
    occurrenceAt: integer("occurrence_at"),
    state: text("state", { enum: ["holding", "booked", "cancelled", "failed"] })
      .notNull()
      .default("holding"),
    outcome: text("outcome", { enum: ["attended", "missed", "late"] }),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.id] }),
    index("lesson_time").on(t.startsAt),
    index("lesson_student").on(t.studentId, t.startsAt),
    index("lesson_contact").on(t.contactId),
    index("lesson_series").on(t.seriesId),
    index("lesson_package").on(t.packageId),
    index("lesson_event").on(t.eventId),
    check("lesson_kind", sql`${t.kind} in ('call','trial','lesson')`),
    check("lesson_person", sql`(${t.studentId} is null)<>(${t.contactId} is null)`),
    check("lesson_times", sql`${t.endsAt}>${t.startsAt}`),
    check("lesson_method", sql`${t.paymentMethod} in ('wise','paypal','bank')`),
    check("lesson_state", sql`${t.state} in ('holding','booked','cancelled','failed')`),
    check("lesson_outcome", sql`${t.outcome} in ('attended','missed','late')`),
  ],
);
// The time a lesson holds. 0002 adds two triggers by hand: slots_apart keeps lessons apart and
// slots_fixed refuses updates, so a move deletes and inserts. A generated migration that rebuilds
// this table drops both.
export const slots = sqliteTable(
  "slots",
  {
    lessonId: lessonId().notNull(),
    seriesId: text("series_id"),
    startsAt: startsAt(),
    endsAt: endsAt(),
    // Set only by a change to the rest of a series, whose new slots may overlap the old ones.
    changeId: text("change_id"),
  },
  (t) => [
    primaryKey({ columns: [t.lessonId, t.startsAt] }),
    index("slot_time").on(t.startsAt),
    // Under a day, less the gap, so slots_apart can ignore slots that started a day earlier.
    check("slot_times", sql`${t.endsAt}>${t.startsAt} and ${t.endsAt}-${t.startsAt}<=85500000`),
  ],
);
export const calendarJobs = sqliteTable(
  "calendar_jobs",
  {
    id: id(),
    kind: text("kind", { enum: ["create", "move", "cancel", "rest", "zoom"] }).notNull(),
    // The lesson that stands for the job in Ines's list. A job can concern more than this one.
    lessonId: lessonId(),
    seriesId: text("series_id"),
    payload: text("payload").notNull(),
    state: text("state", { enum: ["queued", "done", "failed", "unclear"] })
      .notNull()
      .default("queued"),
    retries: integer("retries").notNull().default(0),
    nextAttempt: integer("next_attempt").notNull(),
    leaseId: text("lease_id"),
    leaseUntil: integer("lease_until"),
    deadline: integer("deadline").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.id] }),
    index("due_job").on(t.state, t.nextAttempt),
    index("job_lesson").on(t.lessonId),
    index("job_series").on(t.seriesId),
    uniqueIndex("open_rest")
      .on(t.seriesId)
      .where(sql`${t.kind}='rest' and ${t.state} in ('queued','unclear')`),
    check("job_kind", sql`${t.kind} in ('create','move','cancel','rest','zoom')`),
    check("job_state", sql`${t.state} in ('queued','done','failed','unclear')`),
    check("job_rest_series", sql`${t.kind}<>'rest' or ${t.seriesId} is not null`),
  ],
);
export const calendarConnection = sqliteTable(
  "calendar_connection",
  {
    // Writers must bind 1. SQLite would otherwise assign the rowid, and a default is ignored.
    id: integer("id").primaryKey(),
    googleAccount: text("google_account").notNull(),
    // Chosen after connecting.
    calendarId: text("calendar_id"),
    calendarName: text("calendar_name"),
    sealedToken: text("sealed_token").notNull(),
    state: text("state", { enum: ["connected", "disconnected"] })
      .notNull()
      .default("connected"),
    checkedAt: integer("checked_at"),
    watchSince: integer("watch_since"),
    watchPage: text("watch_page"),
  },
  (t) => [
    check("single_connection", sql`${t.id}=1`),
    check("connection_state", sql`${t.state} in ('connected','disconnected')`),
  ],
);
// Ines's own Zoom app. Without a row, every booking uses the link from her booking rules.
export const zoomConnection = sqliteTable(
  "zoom_connection",
  {
    // Writers must bind 1, like in calendar_connection.
    id: integer("id").primaryKey(),
    accountId: text("account_id").notNull(),
    clientId: text("client_id").notNull(),
    sealedSecret: text("sealed_secret").notNull(),
    state: text("state", { enum: ["connected", "disconnected"] })
      .notNull()
      .default("connected"),
    // Whether new bookings share one link or each get a room of their own.
    rooms: text("rooms", { enum: ["shared", "own"] })
      .notNull()
      .default("shared"),
  },
  (t) => [
    check("single_zoom", sql`${t.id}=1`),
    check("zoom_state", sql`${t.state} in ('connected','disconnected')`),
    check("zoom_choice", sql`${t.rooms} in ('shared','own')`),
  ],
);
// A room belongs to a booking: a lesson's series or, without one, the lesson itself. No foreign key,
// because the room has to be deleted in Zoom after its lessons are gone.
export const zoomRooms = sqliteTable(
  "zoom_rooms",
  {
    bookingId: text("booking_id").notNull(),
    meetingId: integer("meeting_id").notNull(),
    joinUrl: text("join_url").notNull(),
    // Only this Zoom account can delete it.
    accountId: text("account_id").notNull(),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.bookingId] })],
);
// How a lesson without a package credit, or a trial, was paid or waived. Settling it with a package
// makes it a lesson like any other, so that writes no row.
export const settlements = sqliteTable(
  "settlements",
  {
    id: id(),
    lessonId: lessonId().notNull(),
    kind: text("kind", { enum: ["payment", "package", "waiver"] }).notNull(),
    amountCents: integer("amount_cents"),
    currency: text("currency"),
    method: method(),
    receivedOn: text("received_on"),
    reason: text("reason"),
    // Set when Ines took it back. The audit has her reason.
    voidedAt: integer("voided_at"),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.id] }),
    uniqueIndex("active_settlement")
      .on(t.lessonId)
      .where(sql`${t.voidedAt} is null`),
    check("settlement_kind", sql`${t.kind} in ('payment','package','waiver')`),
    check("settlement_method", sql`${t.method} in ('wise','paypal','bank')`),
    check("settlement_amount", sql`${t.amountCents}>0`),
    check(
      "settlement_payment",
      sql`${t.kind}<>'payment' or (${t.amountCents} is not null and ${t.currency} is not null and ${t.method} is not null and ${t.receivedOn} is not null)`,
    ),
    check("settlement_waiver", sql`${t.kind}<>'waiver' or ${t.reason} is not null`),
  ],
);
// Who has had a free call or a trial.
export const introductions = sqliteTable(
  "introductions",
  {
    emailKey: text("email_key").notNull(),
    kind: text("kind", { enum: ["call", "trial"] }).notNull(),
    lessonId: lessonId(),
  },
  (t) => [
    primaryKey({ columns: [t.emailKey, t.kind] }),
    index("introduction_lesson").on(t.lessonId),
    check("introduction_kind", sql`${t.kind} in ('call','trial')`),
  ],
);
const problems = [
  "failed-booking",
  "failed-move",
  "unclear-event",
  "paid-cancellation",
  "overlap",
  "moved-in-google",
  "deleted-in-google",
  "declined",
  "calendar-unreachable",
] as const;
// What Ines has to look at.
export const attention = sqliteTable(
  "attention",
  {
    id: id(),
    kind: text("kind", { enum: problems }).notNull(),
    lessonId: lessonId(),
    details: text("details").notNull(),
    seenAt: integer("seen_at").notNull(),
    resolvedAt: integer("resolved_at"),
  },
  (t) => [
    primaryKey({ columns: [t.id] }),
    // SQLite treats nulls as different, so a missing lesson counts as ''.
    // drizzle-kit splits this expression at its comma. The line in 0002 was fixed by hand.
    uniqueIndex("open_attention")
      .on(t.kind, sql`coalesce(${t.lessonId},'')`)
      .where(sql`${t.resolvedAt} is null`),
    check(
      "attention_kind",
      sql`${t.kind} in ('failed-booking','failed-move','unclear-event','paid-cancellation','overlap','moved-in-google','deleted-in-google','declined','calendar-unreachable')`,
    ),
  ],
);
