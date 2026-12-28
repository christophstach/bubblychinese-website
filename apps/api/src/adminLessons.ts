import type {
  AcademySettings,
  AdminBooking,
  AdminLesson,
  Attention,
  LessonPayment,
  LessonsShown,
  Me,
  PlannedDate,
  Range,
  SeriesDraft,
  Today,
  Warning,
} from "@bubblychinese/contracts";
import {
  and,
  asc,
  between,
  eq,
  gt,
  gte,
  inArray,
  isNull,
  lt,
  lte,
  ne,
  notExists,
  or,
  sql,
} from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import { Context, type Effect, Layer, Schema } from "effect";
import { dayAt, spanOf } from "./academyTime";
import { decodeJob } from "./calendar/payload";
import { answersTo } from "./calendar/writes";
import { openDb, type Db } from "./db";
import { requireAdmin } from "./directory";
import { Failure } from "./failure";
import { despite, openAcademy, requireAccepted, warningsAt, type Academy } from "./freeTimes";
import type { ApiEnv } from "./index";
import {
  lessonFields,
  lessonRow,
  nothingOpen,
  readIds,
  reserveLessons,
  shown,
  singleStart,
  timesFor,
  type TimesQuery,
} from "./lessons";
import { mailUsedUp } from "./limits";
import { replaySafe } from "./operations";
import { choosePackage, expiringSoon, openLedger, packagesOn } from "./packages";
import { readRules } from "./rules";
import { named } from "./runtime";
import { contacts, students } from "./schema/academy";
import { attention, calendarJobs, lessons, settlements } from "./schema/lessons";
import { checkDates, coverNew, planDates, readDraft, type Survey } from "./series";
import { readSettings } from "./settings";
import { isBroken, openZoom } from "./zoom/connection";

const LISTED = 100;
// Per group on the page for today, which has seven.
const LISTED_TODAY = 30;
const decodeText = Schema.decodeUnknownSync(Schema.String);
const paidSettlement = alias(settlements, "p");

const selectAdminLessons = (db: Db) =>
  db
    .select({
      ...lessonFields(db),
      contactId: lessons.contactId,
      goals: lessons.goals,
      paymentMethod: lessons.paymentMethod,
      name: sql`coalesce(${students.name}, ${contacts.name})`.mapWith(decodeText).as("name"),
      email: sql`coalesce(${students.email}, ${contacts.email})`.mapWith(decodeText).as("email"),
      studentStatus: students.status,
      amountCents: paidSettlement.amountCents,
      currency: paidSettlement.currency,
      paidWith: paidSettlement.method,
      receivedOn: paidSettlement.receivedOn,
    })
    .from(lessons)
    .leftJoin(students, eq(students.id, lessons.studentId))
    .leftJoin(contacts, eq(contacts.id, lessons.contactId))
    .leftJoin(
      paidSettlement,
      and(
        eq(paidSettlement.lessonId, lessons.id),
        eq(paidSettlement.kind, "payment"),
        isNull(paidSettlement.voidedAt),
      ),
    );
type AdminRow = Awaited<ReturnType<ReturnType<typeof selectAdminLessons>["all"]>>[number];

// The same as isOutstanding in lessons.ts, without lessons that Google hasn't confirmed yet.
const outstanding = (db: Db) =>
  and(
    isNull(lessons.packageId),
    notExists(
      db
        .select({ id: settlements.id })
        .from(settlements)
        .where(and(eq(settlements.lessonId, lessons.id), isNull(settlements.voidedAt))),
    ),
    or(
      eq(lessons.outcome, "late"),
      and(
        eq(lessons.state, "booked"),
        notExists(
          db
            .select({ id: calendarJobs.id })
            .from(calendarJobs)
            .where(
              and(
                eq(calendarJobs.lessonId, lessons.id),
                eq(calendarJobs.kind, "cancel"),
                inArray(calendarJobs.state, ["queued", "unclear"]),
              ),
            ),
        ),
      ),
    ),
  );

type Payments = Pick<AcademySettings, "wise" | "paypal" | "bank">;
interface Shared {
  zoomUrl: string;
  payments: Payments;
}
async function readShared(env: ApiEnv): Promise<Shared & { timezone: string }> {
  const [{ zoomUrl }, payments] = await Promise.all([readRules(env), readSettings(env)]);
  return { zoomUrl, payments, timezone: payments.timezone };
}

function paymentOf(row: AdminRow): LessonPayment | null {
  const { amountCents, currency, paidWith: method, receivedOn } = row;
  return amountCents === null || currency === null || method === null || receivedOn === null
    ? null
    : { amountCents, currency, method, receivedOn };
}

function present(env: ApiEnv, row: AdminRow, { zoomUrl, payments }: Shared): AdminLesson {
  const { studentId, contactId, name, email, goals, packageId, paymentMethod } = row;
  const lesson = shown(env, row, zoomUrl);
  const unpaid = lesson.outstanding && paymentMethod !== null;
  return {
    ...lesson,
    studentId,
    contactId,
    name,
    email,
    suspended: row.studentStatus === "suspended",
    goals,
    packageId,
    paymentMethod,
    instructions: unpaid ? payments[paymentMethod] : "",
    payment: paymentOf(row),
  };
}

// One more than is shown tells whether there are more.
const cut = <Row, Item>(rows: readonly Row[], limit: number, read: (row: Row) => Item) => ({
  items: rows.slice(0, limit).map((row) => read(row)),
  more: rows.length > limit,
});

export async function adminLesson(env: ApiEnv, actor: Me, id: string): Promise<AdminLesson> {
  requireAdmin(actor);
  const [row, shared] = await Promise.all([
    selectAdminLessons(openDb(env.DB)).where(eq(lessons.id, id)).get(),
    readShared(env),
  ]);
  if (!row) throw new Failure("NotFound");
  return present(env, row, shared);
}

export async function lessonsBetween(
  env: ApiEnv,
  actor: Me,
  { from, to, student }: Range & { student?: string },
): Promise<LessonsShown> {
  requireAdmin(actor);
  if (from > to) throw new Failure("Validation");
  const [rows, shared] = await Promise.all([
    selectAdminLessons(openDb(env.DB))
      .where(
        and(
          between(lessons.startsAt, from, to),
          student === undefined ? undefined : eq(lessons.studentId, student),
        ),
      )
      .orderBy(asc(lessons.startsAt), sql`"lessons"."rowid"`)
      .limit(LISTED + 1)
      .all(),
    readShared(env),
  ]);
  return cut(rows, LISTED, (row) => present(env, row, shared));
}

export async function adminTimes(
  env: ApiEnv,
  actor: Me,
  { moving, ...range }: TimesQuery,
): Promise<Range[]> {
  requireAdmin(actor);
  return timesFor(env, range, moving === undefined ? null : await lessonRow(env, moving));
}

export async function today(env: ApiEnv, actor: Me): Promise<Today> {
  requireAdmin(actor);
  const now = env.now();
  const db = openDb(env.DB);
  const [shared, emailsUsedUp, linked] = await Promise.all([
    readShared(env),
    mailUsedUp(db, now),
    openZoom(env),
  ]);
  const { timezone } = shared;
  const day = spanOf(dayAt(now, timezone), "00:00", "24:00", timezone);
  const list = (condition: ReturnType<typeof and>) =>
    selectAdminLessons(db)
      .where(condition)
      .orderBy(asc(lessons.startsAt), sql`"lessons"."rowid"`)
      .limit(LISTED_TODAY + 1);
  const openAttention = db
    .select({
      id: attention.id,
      kind: attention.kind,
      details: attention.details,
      seenAt: attention.seenAt,
      lessonId: attention.lessonId,
    })
    .from(attention)
    .where(isNull(attention.resolvedAt))
    .orderBy(asc(attention.seenAt), sql`"attention"."rowid"`)
    .limit(LISTED_TODAY + 1);
  const openSubquery = openAttention.as("open_attention");
  const [
    dayLessons,
    toMark,
    unpaidTrials,
    outstandingLessons,
    suspended,
    entries,
    concerned,
    doubts,
    expiring,
  ] = await db.batch([
    list(
      and(
        inArray(lessons.state, ["holding", "booked"]),
        gte(lessons.startsAt, day.from),
        lt(lessons.startsAt, day.to),
      ),
    ),
    list(
      and(
        eq(lessons.state, "booked"),
        isNull(lessons.outcome),
        lte(lessons.startsAt, now),
        nothingOpen(db),
      ),
    ),
    list(and(eq(lessons.kind, "trial"), outstanding(db))),
    list(and(eq(lessons.kind, "lesson"), outstanding(db))),
    list(
      and(
        eq(students.status, "suspended"),
        inArray(lessons.state, ["holding", "booked"]),
        gt(lessons.endsAt, now),
      ),
    ),
    openAttention,
    selectAdminLessons(db).where(
      sql`${lessons.id} IN (SELECT ${openSubquery.lessonId} FROM ${openSubquery})`,
    ),
    db
      .select({
        job: calendarJobs.id,
        kind: calendarJobs.kind,
        lessonId: calendarJobs.lessonId,
        payload: calendarJobs.payload,
      })
      .from(calendarJobs)
      .where(eq(calendarJobs.state, "unclear"))
      .orderBy(sql`"calendar_jobs"."rowid"`),
    expiringSoon(env, timezone, LISTED_TODAY + 1),
  ]);
  const group = (rows: readonly AdminRow[]): LessonsShown =>
    cut(rows, LISTED_TODAY, (row) => present(env, row, shared));
  const byId = new Map(concerned.map((row) => [row.id, row]));
  const unclear = await Promise.all(
    doubts.map(async ({ job: id, kind, lessonId, payload }) => {
      const job = decodeJob(payload);
      return {
        lessonId,
        doubt: {
          job: id,
          kind,
          movingTo: job.kind === "move" ? job.to.from : null,
          answers: await answersTo(env, id, job),
        },
      };
    }),
  );
  const describe = ({ lessonId, ...entry }: (typeof entries)[number]): Attention => {
    const lesson = lessonId === null ? undefined : byId.get(lessonId);
    return {
      ...entry,
      lesson: lesson ? present(env, lesson, shared) : null,
      doubts:
        entry.kind === "unclear-event"
          ? unclear.filter((each) => each.lessonId === lessonId).map(({ doubt }) => doubt)
          : [],
    };
  };
  return {
    timezone,
    emailsUsedUp,
    zoomBroken: isBroken(linked),
    lessons: group(dayLessons),
    toMark: group(toMark),
    unpaidTrials: group(unpaidTrials),
    outstanding: group(outstandingLessons),
    suspended: group(suspended),
    expiring: cut(expiring, LISTED_TODAY, (row) => row),
    attention: cut(entries, LISTED_TODAY, describe),
  };
}

// For callers that have checked that Ines asks.
export async function adminLessonsOf(env: ApiEnv, ids: readonly string[]): Promise<AdminLesson[]> {
  if (ids.length === 0) return [];
  const [rows, shared] = await Promise.all([
    selectAdminLessons(openDb(env.DB))
      .where(sql`${lessons.id} IN (SELECT value FROM json_each(${JSON.stringify(ids)}))`)
      .orderBy(asc(lessons.startsAt), sql`"lessons"."rowid"`)
      .all(),
    readShared(env),
  ]);
  return rows.map((row) => present(env, row, shared));
}

async function bookable(env: ApiEnv, studentId: string): Promise<{ name: string; email: string }> {
  const student = await openDb(env.DB)
    .select({ name: students.name, email: students.email, status: students.status })
    .from(students)
    .where(eq(students.id, studentId))
    .get();
  if (!student) throw new Failure("NotFound");
  if (student.status === "suspended") throw new Failure("Conflict");
  return student;
}
async function surveyFor(env: ApiEnv, studentId: string, { timezone }: Academy): Promise<Survey> {
  const ledger = await openLedger(env, studentId, env.now(), timezone);
  return {
    studentId,
    mayOverrule: true,
    cover: coverNew(ledger),
    mayChoose: () => true,
  };
}

export async function planForStudent(
  env: ApiEnv,
  actor: Me,
  studentId: string,
  draft: SeriesDraft,
): Promise<PlannedDate[]> {
  requireAdmin(actor);
  await bookable(env, studentId);
  const read = readDraft(draft);
  const academy = await openAcademy(env);
  return planDates(env, academy, await surveyFor(env, studentId, academy), read);
}

export const withDespite = (reason: string, warnings: readonly Warning[]): string =>
  reason + (warnings.length === 0 ? "" : " " + despite(warnings));

// Ines books against her own rules if she accepts each warning, and also for students without a
// lesson left or without an account yet.
export async function bookForStudent(
  env: ApiEnv,
  actor: Me,
  studentId: string,
  input: AdminBooking,
  key: string,
): Promise<AdminLesson[]> {
  requireAdmin(actor);
  const request = { actor, action: "lesson.book", target: studentId, key, input };
  const booked = await replaySafe(env.DB, request, async () => {
    const student = await bookable(env, studentId);
    const { weekly, timezone, starts, acceptedWarnings } = input;
    const shared = {
      student,
      timezone,
      rights: { allowed: ne(students.status, "suspended"), uncovered: true },
    };
    if (weekly !== null) {
      const draft = readDraft({ weekly, timezone, starts });
      const academy = await openAcademy(env);
      const survey = await surveyFor(env, studentId, academy);
      const { lessons: planned, warnings } = await checkDates(
        env,
        academy,
        survey,
        draft,
        acceptedWarnings,
      );
      return reserveLessons(
        env,
        { ...request, reason: withDespite("Booked weekly by the administrator", warnings) },
        { ...shared, academy, lessons: planned, series: { ...draft, id: crypto.randomUUID() } },
      );
    }
    const startsAt = singleStart(input);
    const academy = await openAcademy(env);
    const found = await warningsAt(env, academy, "lesson", startsAt);
    const covering = await packagesOn(env, studentId, startsAt, academy.timezone);
    const packageId = choosePackage(covering, true);
    const warnings: Warning[] = packageId === null ? [...found, "no-lesson"] : found;
    requireAccepted(warnings, acceptedWarnings);
    return reserveLessons(
      env,
      { ...request, reason: withDespite("Booked by the administrator", warnings) },
      { ...shared, academy, lessons: [{ startsAt, packageId }], series: null },
    );
  });
  return adminLessonsOf(env, readIds(booked));
}

interface AdminLessonsOperations {
  readonly today: (actor: Me) => Effect.Effect<Today, Failure>;
  readonly list: (
    actor: Me,
    query: Range & { student?: string },
  ) => Effect.Effect<LessonsShown, Failure>;
  readonly read: (actor: Me, id: string) => Effect.Effect<AdminLesson, Failure>;
  readonly times: (actor: Me, query: TimesQuery) => Effect.Effect<Range[], Failure>;
  readonly book: (
    actor: Me,
    studentId: string,
    input: AdminBooking,
    key: string,
  ) => Effect.Effect<AdminLesson[], Failure>;
  readonly plan: (
    actor: Me,
    studentId: string,
    draft: SeriesDraft,
  ) => Effect.Effect<PlannedDate[], Failure>;
}
export class AdminLessons extends Context.Service<AdminLessons, AdminLessonsOperations>()(
  "academy/AdminLessons",
) {
  static layer(env: ApiEnv): Layer.Layer<AdminLessons> {
    return Layer.succeed(AdminLessons, {
      today: (actor) => named("AdminLessons.today", () => today(env, actor)),
      list: (actor, query) => named("AdminLessons.list", () => lessonsBetween(env, actor, query)),
      read: (actor, id) => named("AdminLessons.read", () => adminLesson(env, actor, id)),
      times: (actor, query) => named("AdminLessons.times", () => adminTimes(env, actor, query)),
      book: (actor, studentId, input, key) =>
        named("AdminLessons.book", () => bookForStudent(env, actor, studentId, input, key)),
      plan: (actor, studentId, draft) =>
        named("AdminLessons.plan", () => planForStudent(env, actor, studentId, draft)),
    });
  }
}
