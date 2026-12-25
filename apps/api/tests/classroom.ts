import {
  AdminLessonSchema,
  LessonSchema,
  TodaySchema,
  type AdminLesson,
  type BookingRules,
  type Lesson,
} from "@bubblychinese/contracts";
import type { D1Database } from "@cloudflare/workers-types";
import { Schema } from "effect";
import { onTestFinished, vi } from "vitest";
import type { GoogleEvent } from "../src/calendar/google";
import { runDueJobs } from "../src/calendar/jobs";
import { openDb } from "../src/db";
import { creditEntry } from "../src/packages";
import { packages } from "../src/schema/orders";
import { academy } from "./academy";
import type { Fixture } from "./fixture";
import { connectCalendar, googleCalendar } from "./google";

export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;
export const DOWN = { status: 503 };
export const NO = { status: 403, reason: "forbidden" };
export const ZOOM = "https://zoom.example.test/ines";

export const readLesson = Schema.decodeUnknownSync(LessonSchema);
export const readList = Schema.decodeUnknownSync(Schema.Array(LessonSchema));

export const readAdminLesson = Schema.decodeUnknownSync(AdminLessonSchema);
export const readAdminList = Schema.decodeUnknownSync(Schema.Array(AdminLessonSchema));
const readToday = Schema.decodeUnknownSync(TodaySchema);

// Waits for something before each commit. Returns how to stop that.
export function holdCommits(f: Fixture, wait: () => Promise<void>): () => void {
  const batch: D1Database["batch"] = async (statements) => {
    await wait();
    return f.db.batch(statements);
  };
  // The test database is a proxy itself, so its methods can't be replaced.
  f.env.DB = new Proxy(f.db, {
    get: (db, name): unknown => (name === "batch" ? batch : Reflect.get(db, name)),
  });
  return () => {
    f.env.DB = f.db;
  };
}

// An academy that teaches from 08:00 to 20:00 UTC every day, with Mei as its student.
export async function classroom({
  connected = true,
  now,
}: { connected?: boolean; now?: number } = {}) {
  const a = await academy(now);
  const { f, mei } = a;
  const google = googleCalendar(f.env.now);
  const errors = vi.spyOn(console, "error").mockImplementation(() => {});
  onTestFinished(() => {
    errors.mockRestore();
  });
  if (connected) await connectCalendar(f, google);

  const today = Math.floor(f.env.now() / DAY) * DAY;
  const day = (days: number) => new Date(today + days * DAY).toISOString().slice(0, 10);
  const setting = (key: string, value: string) =>
    f.db
      .prepare("INSERT INTO settings (key,value) VALUES (?1,?2) ON CONFLICT DO UPDATE SET value=?2")
      .bind(key, value)
      .run();
  const rules = (change: Partial<BookingRules> = {}) => {
    const complete: BookingRules = {
      weekly: Array.from({ length: 7 }, () => [{ from: "08:00", to: "20:00" }]),
      exceptions: [],
      noticeHours: 24,
      weeksAhead: 16,
      cutoffHours: 24,
      zoomUrl: ZOOM,
      ...change,
    };
    return setting("booking", JSON.stringify(complete));
  };
  await setting("timezone", "UTC");
  await rules();

  const book = (startsAt: number, key?: string, change: object = {}) =>
    mei(
      "/member/lessons",
      "POST",
      { timezone: "Europe/Berlin", weekly: null, starts: [startsAt], ...change },
      key,
    );
  const rows = async (sql: string) => (await f.db.prepare(sql).all()).results;
  return {
    ...a,
    google,
    day,
    rules,
    rows,
    // A moment some days from now, such as at(3, "10:00").
    at: (days: number, time: string) => Date.parse(day(days) + "T" + time + ":00Z"),
    // Valid from one day up to and including another.
    pack: (id: string, from: number, to: number, lessons = 5, studentId = "s-mei") => {
      const db = openDb(f.db);
      return db.batch([
        db.insert(packages).values({
          id,
          studentId,
          startsOn: day(from),
          lastDay: day(to),
          expiresAt: today + (to + 1) * DAY,
          createdAt: 0,
        }),
        creditEntry(f.env, { packageId: id, kind: "grant", lessons, reason: "", actor: "ines" }),
      ]);
    },
    // How many lessons each package has left.
    balances: async (): Promise<unknown> =>
      Object.fromEntries(
        (
          await rows("SELECT package_id,sum(lessons) AS n FROM credit_entries GROUP BY package_id")
        ).map((row) => [row.package_id, row.n]),
      ),
    // Does something after everything was read, right before the next change is committed.
    beforeCommit: (action: () => Promise<unknown>) => {
      const stop = holdCommits(f, async () => {
        stop();
        await action();
      });
    },
    book,
    booked: async (startsAt: number): Promise<Lesson> => {
      const response = await book(startsAt);
      if (response.status !== 200) throw new Error("Booking answered " + response.status);
      const [lesson] = readList(await response.json());
      if (!lesson) throw new Error("The lesson is missing");
      return lesson;
    },
    lessons: async () => readList(await (await mei("/member/lessons")).json()),
    move: (id: string, startsAt: number, key?: string) =>
      mei("/member/lessons/" + id + "/move", "POST", { startsAt }, key),
    cancel: (id: string, acceptLate = false, key?: string) =>
      mei("/member/lessons/" + id + "/cancel", "POST", { acceptLate }, key),
    // Something in Ines's calendar that isn't a lesson.
    appointment: (id: string, from: number, to: number, change: Partial<GoogleEvent> = {}) => {
      google.put({
        id,
        start: { dateTime: new Date(from).toISOString() },
        end: { dateTime: new Date(to).toISOString() },
        ...change,
      });
    },
    // The calls about events and busy times.
    calls: () =>
      google.requests
        .filter(({ url }) => url.includes("/calendar/v3/"))
        .map(
          ({ method, url }) => method + " " + new URL(url).pathname.split("/").slice(3).join("/"),
        ),
    minutes: async (count: number) => {
      f.advance(count * MINUTE);
      await runDueJobs(f.env);
    },
  };
}
export const statuses = (answers: Response[]) =>
  answers.map(({ status }) => status).toSorted((a, b) => a - b);

// Status and warnings of an answer.
export async function verdict(answer: Response): Promise<unknown[]> {
  const body: unknown = answer.ok ? {} : await answer.json();
  const warned = typeof body === "object" && body !== null && "warnings" in body;
  return warned ? [answer.status, body.warnings] : [answer.status];
}

// The classroom from Ines's side.
export async function office(now?: number) {
  const c = await classroom(now === undefined ? {} : { now });
  const { ines } = c;
  const post = (path: string, body: object, key?: string) =>
    ines("/admin" + path, "POST", body, key);
  const run = (sql: string, ...values: (string | number | null)[]) =>
    c.f.db
      .prepare(sql)
      .bind(...values)
      .run();
  // A lesson as Task 8 or an earlier day would have left it, without its event.
  const put = async (
    id: string,
    startsAt: number,
    {
      kind = "lesson",
      who = "s-mei",
      state = "booked",
      outcome = null,
    }: { kind?: string; who?: string; state?: string; outcome?: string | null } = {},
  ) => {
    const length = (kind === "call" ? 30 : 50) * MINUTE;
    const student = who.startsWith("s-");
    await run(
      `INSERT INTO lessons (id,kind,student_id,contact_id,starts_at,ends_at,timezone,cutoff_hours,
         payment_method,goals,event_id,state,outcome,created_at)
       VALUES (?,?,?,?,?,?,'Europe/Berlin',24,?,?,?,?,?,0)`,
      id,
      kind,
      student ? who : null,
      student ? null : who,
      startsAt,
      startsAt + length,
      kind === "trial" ? "wise" : null,
      student ? null : "Order food",
      "event" + id,
      state,
      outcome,
    );
    if (state === "booked" || state === "holding")
      await run(
        "INSERT INTO slots (lesson_id,starts_at,ends_at) VALUES (?,?,?)",
        id,
        startsAt,
        startsAt + length,
      );
  };
  return {
    ...c,
    post,
    run,
    put,
    get: (path: string) => ines("/admin" + path),
    // Lets time pass, but not for the sessions. Ines's wouldn't last a day.
    until: async (moment: number) => {
      c.f.advance(moment - c.f.env.now());
      // Sessions can't be changed, so each is replaced by a younger one with the same token.
      const sessions = await c.rows("SELECT * FROM session");
      await c.f.db.batch([
        c.f.db.prepare("DELETE FROM session"),
        ...sessions.map((session) =>
          c.f.db
            .prepare(
              `INSERT INTO session (id,expires_at,token,created_at,updated_at,user_id,audience)
               VALUES (?,?,?,?,?,?,?)`,
            )
            .bind(
              ...["id", "expires_at", "token"].map((column) => session[column]),
              moment,
              ...["updated_at", "user_id", "audience"].map((column) => session[column]),
            ),
        ),
      ]);
    },
    bookFor: (startsAt: number, acceptedWarnings: string[] = [], student = "s-mei", key?: string) =>
      post(
        "/students/" + student + "/lessons",
        { timezone: "Europe/Berlin", weekly: null, starts: [startsAt], acceptedWarnings },
        key,
      ),
    moveFor: (
      id: string,
      startsAt: number,
      acceptedWarnings: string[] = [],
      reason: string | null = null,
      key?: string,
    ) => post("/lessons/" + id + "/move", { startsAt, acceptedWarnings, reason }, key),
    cancelFor: (id: string, useLesson = false, key?: string) =>
      post("/lessons/" + id + "/cancel", { reason: "Agreed by phone", useLesson }, key),
    mark: (id: string, outcome: string, key?: string) =>
      post("/lessons/" + id + "/mark", { outcome }, key),
    settle: (id: string, settlement: object, key?: string) =>
      post("/lessons/" + id + "/settle", settlement, key),
    undo: (id: string, reason = "Wrong amount", key?: string) =>
      post("/lessons/" + id + "/settle/undo", { reason }, key),
    resolve: (id: string, doubt: { job: string; answer: string } | null = null, key?: string) =>
      post("/attention/" + id + "/resolve", { doubt }, key),
    lessonOf: async (id: string): Promise<AdminLesson> =>
      readAdminLesson(await (await ines("/admin/lessons/" + id)).json()),
    today: async () => readToday(await (await ines("/admin/today")).json()),
    entries: () =>
      c.rows(
        "SELECT package_id,kind,lessons FROM credit_entries WHERE kind<>'grant' ORDER BY rowid",
      ),
    concerns: () => c.rows("SELECT kind,lesson_id FROM attention WHERE resolved_at IS NULL"),
  };
}
export const firstLesson = async (answer: Response): Promise<AdminLesson> => {
  if (answer.status !== 200) throw new Error("Booking answered " + answer.status);
  const [lesson] = readAdminList(await answer.json());
  if (!lesson) throw new Error("The lesson is missing");
  return lesson;
};
export const PAYMENT = {
  kind: "payment",
  amountCents: 4500,
  currency: "USD",
  method: "wise",
  receivedOn: "2027-01-04",
};
export const WAIVER = { kind: "waiver", reason: "Ines was ill last time" };
