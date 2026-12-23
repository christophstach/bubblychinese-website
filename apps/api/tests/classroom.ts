import { LessonSchema, type BookingRules, type Lesson } from "@bubblychinese/contracts";
import type { D1Database } from "@cloudflare/workers-types";
import { Schema } from "effect";
import { onTestFinished, vi } from "vitest";
import type { GoogleEvent } from "../src/calendar/google";
import { runDueJobs } from "../src/calendar/jobs";
import { creditEntry } from "../src/packages";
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
export async function classroom({ connected = true } = {}) {
  const a = await academy();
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
    pack: (id: string, from: number, to: number, lessons = 5, studentId = "s-mei") =>
      f.db.batch([
        f.db
          .prepare(
            `INSERT INTO packages (id,student_id,starts_on,last_day,expires_at,created_at)
             VALUES (?,?,?,?,?,0)`,
          )
          .bind(id, studentId, day(from), day(to), today + (to + 1) * DAY),
        creditEntry(f.env, { packageId: id, kind: "grant", lessons, reason: "", actor: "ines" }),
      ]),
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
