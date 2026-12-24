import type {
  AcademySettings,
  AdminBooking,
  AdminLesson,
  Attention,
  LessonsShown,
  Me,
  Range,
  Today,
  Warning,
} from "@bubblychinese/contracts";
import type { D1PreparedStatement, D1Result } from "@cloudflare/workers-types";
import { dayAt, spanOf } from "./academyTime";
import { answersTo } from "./calendar/writes";
import { requireAdmin } from "./directory";
import { Failure } from "./failure";
import { despite, openAcademy, requireAccepted, warningsAt } from "./freeTimes";
import type { ApiEnv } from "./index";
import {
  LESSON_FIELDS,
  lessonRow,
  NOTHING_OPEN,
  reserveLesson,
  shown,
  singleStart,
  timesFor,
  type LessonRow,
  type TimesQuery,
} from "./lessons";
import { replaySafe } from "./operations";
import { choosePackage, packagesOn } from "./packages";
import { readRules } from "./rules";
import { readSettings } from "./settings";

const LISTED = 100;
// Per group on the page for today, which has six.
const LISTED_TODAY = 30;

interface AdminRow extends LessonRow {
  contactId: string | null;
  name: string;
  email: string;
  suspended: number;
  goals: string | null;
  paymentMethod: AdminLesson["paymentMethod"];
}
const SELECT = `SELECT ${LESSON_FIELDS},l.contact_id AS contactId,l.goals,
  l.payment_method AS paymentMethod,coalesce(s.name,c.name) AS name,
  coalesce(s.email,c.email) AS email,coalesce(s.status='suspended',0) AS suspended
  FROM lessons l LEFT JOIN students s ON s.id=l.student_id LEFT JOIN contacts c ON c.id=l.contact_id`;

// The same as isOutstanding in lessons.ts, without lessons that Google hasn't confirmed yet.
const OUTSTANDING = `l.package_id IS NULL
  AND NOT EXISTS (SELECT 1 FROM settlements WHERE lesson_id=l.id)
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
  movingTo: number | null;
  removing: number;
  ending: number;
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
  const [lessons, toMark, unpaidTrials, outstanding, suspended, entries, concerned, doubts] =
    await env.DB.batch([
      list(
        "l.state IN ('holding','booked') AND l.starts_at>=? AND l.starts_at<?",
        day.from,
        day.to,
      ),
      list(`l.state='booked' AND l.outcome IS NULL AND l.starts_at<=? AND ${NOTHING_OPEN}`, now),
      list("l.kind='trial' AND " + OUTSTANDING),
      list("l.kind='lesson' AND " + OUTSTANDING),
      list("s.status='suspended' AND l.state IN ('holding','booked') AND l.ends_at>?", now),
      env.DB.prepare(open),
      env.DB.prepare(`${SELECT} WHERE l.id IN (SELECT lessonId FROM (${open}))`),
      env.DB.prepare(
        `SELECT id AS job,kind,lesson_id AS lessonId,payload->>'$.to.from' AS movingTo,
           payload->>'$.progress.undo' IS NOT NULL AS removing,
           coalesce(payload->>'$.progress.step','')='ending' AS ending
         FROM calendar_jobs WHERE state='unclear' ORDER BY rowid`,
      ),
    ]);
  const group = (result: D1Result | undefined): LessonsShown =>
    cut(rowsOf<AdminRow>(result), LISTED_TODAY, (row) => present(env, row, shared));
  const byId = new Map(rowsOf<AdminRow>(concerned).map((row) => [row.id, row]));
  const unclear = rowsOf<DoubtRow>(doubts);
  const describe = ({ lessonId, ...entry }: AttentionRow): Attention => {
    const lesson = lessonId === null ? undefined : byId.get(lessonId);
    return {
      ...entry,
      lesson: lesson ? present(env, lesson, shared) : null,
      doubts:
        entry.kind === "unclear-event"
          ? unclear
              .filter((doubt) => doubt.lessonId === lessonId)
              .map(({ job, kind, movingTo, removing, ending }) => ({
                job,
                kind,
                movingTo,
                answers: answersTo(kind, { removing: removing === 1, ending: ending === 1 }),
              }))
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
    attention: cut(rowsOf<AttentionRow>(entries), LISTED_TODAY, describe),
  };
}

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
  const student = await env.DB.prepare("SELECT name,email,status FROM students WHERE id=?")
    .bind(studentId)
    .first<{ name: string; email: string; status: string }>();
  if (!student) throw new Failure("NotFound");
  const request = { actor, action: "lesson.book", target: studentId, key, input };
  const booked = await replaySafe(env.DB, request, async () => {
    if (student.status === "suspended") throw new Failure("Conflict");
    const startsAt = singleStart(input);
    const academy = await openAcademy(env);
    const found = await warningsAt(env, academy, "lesson", startsAt);
    const covering = await packagesOn(env, studentId, startsAt, academy.timezone);
    const packageId = choosePackage(covering, true);
    const warnings: Warning[] = packageId === null ? [...found, "no-lesson"] : found;
    requireAccepted(warnings, input.acceptedWarnings);
    return reserveLesson(env, {
      request,
      academy,
      student,
      startsAt,
      timezone: input.timezone,
      packageId,
      rights: { allowed: "s.status<>'suspended'", uncovered: "1" },
      reason:
        "Booked by the administrator" + (warnings.length === 0 ? "" : " " + despite(warnings)),
    });
  });
  return [await adminLesson(env, actor, booked)];
}
