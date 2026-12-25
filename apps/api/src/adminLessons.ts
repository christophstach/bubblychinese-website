import type {
  AcademySettings,
  AdminBooking,
  AdminLesson,
  Attention,
  Expiring,
  LessonPayment,
  LessonsShown,
  Me,
  PlannedDate,
  Range,
  SeriesDraft,
  Today,
  Warning,
} from "@bubblychinese/contracts";
import type { D1PreparedStatement, D1Result } from "@cloudflare/workers-types";
import { dayAt, spanOf } from "./academyTime";
import type { Job } from "./calendar/jobs";
import { answersTo, type Progress } from "./calendar/writes";
import { requireAdmin } from "./directory";
import { Failure } from "./failure";
import { despite, openAcademy, requireAccepted, warningsAt, type Academy } from "./freeTimes";
import type { ApiEnv } from "./index";
import {
  LESSON_FIELDS,
  lessonRow,
  NOTHING_OPEN,
  readIds,
  reserveLessons,
  shown,
  singleStart,
  timesFor,
  type LessonRow,
  type TimesQuery,
} from "./lessons";
import { replaySafe } from "./operations";
import {
  choosePackage,
  legacyExpiringSoon as expiringSoon,
  openLedger,
  packagesOn,
} from "./packages";
import { readRules } from "./rules";
import { checkDates, coverNew, planDates, readDraft, type Survey } from "./series";
import { readSettings } from "./settings";

const LISTED = 100;
// Per group on the page for today, which has seven.
const LISTED_TODAY = 30;

interface AdminRow extends LessonRow {
  contactId: string | null;
  name: string;
  email: string;
  suspended: number;
  goals: string | null;
  paymentMethod: AdminLesson["paymentMethod"];
  amountCents: number | null;
  currency: string | null;
  paidWith: LessonPayment["method"] | null;
  receivedOn: string | null;
}
const SELECT = `SELECT ${LESSON_FIELDS},l.contact_id AS contactId,l.goals,
  l.payment_method AS paymentMethod,coalesce(s.name,c.name) AS name,
  coalesce(s.email,c.email) AS email,coalesce(s.status='suspended',0) AS suspended,
  p.amount_cents AS amountCents,p.currency,p.method AS paidWith,p.received_on AS receivedOn
  FROM lessons l LEFT JOIN students s ON s.id=l.student_id LEFT JOIN contacts c ON c.id=l.contact_id
  LEFT JOIN settlements p ON p.lesson_id=l.id AND p.kind='payment' AND p.voided_at IS NULL`;

// The same as isOutstanding in lessons.ts, without lessons that Google hasn't confirmed yet.
const OUTSTANDING = `l.package_id IS NULL
  AND NOT EXISTS (SELECT 1 FROM settlements WHERE lesson_id=l.id AND voided_at IS NULL)
  AND (l.outcome='late' OR (l.state='booked' AND NOT EXISTS (SELECT 1 FROM calendar_jobs
    WHERE lesson_id=l.id AND kind='cancel' AND state IN ('queued','unclear'))))`;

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
    suspended: row.suspended === 1,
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
    env.DB.prepare(SELECT + " WHERE l.id=?")
      .bind(id)
      .first<AdminRow>(),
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
  const [{ results }, shared] = await Promise.all([
    env.DB.prepare(
      `${SELECT} WHERE l.starts_at BETWEEN ?1 AND ?2 ${student === undefined ? "" : "AND l.student_id=?4"}
       ORDER BY l.starts_at,l.rowid LIMIT ?3`,
    )
      .bind(from, to, LISTED + 1, ...(student === undefined ? [] : [student]))
      .all<AdminRow>(),
    readShared(env),
  ]);
  return cut(results, LISTED, (row) => present(env, row, shared));
}

export async function adminTimes(
  env: ApiEnv,
  actor: Me,
  { moving, ...range }: TimesQuery,
): Promise<Range[]> {
  requireAdmin(actor);
  return timesFor(env, range, moving === undefined ? null : await lessonRow(env, moving));
}

interface AttentionRow extends Pick<Attention, "id" | "kind" | "details" | "seenAt"> {
  lessonId: string | null;
}
interface DoubtRow {
  job: string;
  kind: Attention["doubts"][number]["kind"];
  lessonId: string | null;
  payload: string;
}
// D1 doesn't know what each statement of a batch returns.
const rowsOf = <Row>(result: D1Result | undefined): Row[] =>
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  (result?.results ?? []) as Row[];

export async function today(env: ApiEnv, actor: Me): Promise<Today> {
  requireAdmin(actor);
  const shared = await readShared(env);
  const { timezone } = shared;
  const now = env.now();
  const day = spanOf(dayAt(now, timezone), "00:00", "24:00", timezone);
  const list = (where: string, ...values: number[]): D1PreparedStatement =>
    env.DB.prepare(`${SELECT} WHERE ${where} ORDER BY l.starts_at,l.rowid LIMIT ?`).bind(
      ...values,
      LISTED_TODAY + 1,
    );
  const open = `SELECT id,kind,details,seen_at AS seenAt,lesson_id AS lessonId FROM attention
    WHERE resolved_at IS NULL ORDER BY seen_at,rowid LIMIT ${LISTED_TODAY + 1}`;
  const [
    lessons,
    toMark,
    unpaidTrials,
    outstanding,
    suspended,
    entries,
    concerned,
    doubts,
    expiring,
  ] = await env.DB.batch([
    list("l.state IN ('holding','booked') AND l.starts_at>=? AND l.starts_at<?", day.from, day.to),
    list(`l.state='booked' AND l.outcome IS NULL AND l.starts_at<=? AND ${NOTHING_OPEN}`, now),
    list("l.kind='trial' AND " + OUTSTANDING),
    list("l.kind='lesson' AND " + OUTSTANDING),
    list("s.status='suspended' AND l.state IN ('holding','booked') AND l.ends_at>?", now),
    env.DB.prepare(open),
    env.DB.prepare(`${SELECT} WHERE l.id IN (SELECT lessonId FROM (${open}))`),
    env.DB.prepare(
      `SELECT id AS job,kind,lesson_id AS lessonId,payload
       FROM calendar_jobs WHERE state='unclear' ORDER BY rowid`,
    ),
    expiringSoon(env, timezone, LISTED_TODAY + 1),
  ]);
  const group = (result: D1Result | undefined): LessonsShown =>
    cut(rowsOf<AdminRow>(result), LISTED_TODAY, (row) => present(env, row, shared));
  const byId = new Map(rowsOf<AdminRow>(concerned).map((row) => [row.id, row]));
  const unclear = await Promise.all(
    rowsOf<DoubtRow>(doubts).map(async ({ job: id, kind, lessonId, payload }) => {
      // Only jobs.ts writes it.
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion
      const job = JSON.parse(payload) as Job & { progress?: Progress };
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
  const describe = ({ lessonId, ...entry }: AttentionRow): Attention => {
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
    lessons: group(lessons),
    toMark: group(toMark),
    unpaidTrials: group(unpaidTrials),
    outstanding: group(outstanding),
    suspended: group(suspended),
    expiring: cut(rowsOf<Expiring>(expiring), LISTED_TODAY, (row) => row),
    attention: cut(rowsOf<AttentionRow>(entries), LISTED_TODAY, describe),
  };
}

// For callers that have checked that Ines asks.
export async function adminLessonsOf(env: ApiEnv, ids: readonly string[]): Promise<AdminLesson[]> {
  const [{ results }, shared] = await Promise.all([
    env.DB.prepare(
      SELECT + " WHERE l.id IN (SELECT value FROM json_each(?)) ORDER BY l.starts_at,l.rowid",
    )
      .bind(JSON.stringify(ids))
      .all<AdminRow>(),
    readShared(env),
  ]);
  return results.map((row) => present(env, row, shared));
}

async function bookable(env: ApiEnv, studentId: string): Promise<{ name: string; email: string }> {
  const student = await env.DB.prepare("SELECT name,email,status FROM students WHERE id=?")
    .bind(studentId)
    .first<{ name: string; email: string; status: string }>();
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
      rights: { allowed: "s.status<>'suspended'", uncovered: "1" },
    };
    if (weekly !== null) {
      const draft = readDraft({ weekly, timezone, starts });
      const academy = await openAcademy(env);
      const survey = await surveyFor(env, studentId, academy);
      const { lessons, warnings } = await checkDates(env, academy, survey, draft, acceptedWarnings);
      return reserveLessons(
        env,
        { ...request, reason: withDespite("Booked weekly by the administrator", warnings) },
        { ...shared, academy, lessons, series: { ...draft, id: crypto.randomUUID() } },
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
