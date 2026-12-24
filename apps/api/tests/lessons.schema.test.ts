import { LESSON_MINUTES, STEP_MS } from "@bubblychinese/contracts/booking";
import type { D1Database } from "@cloudflare/workers-types";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { expect, onTestFinished, test } from "vitest";
import { commitOnce } from "../src/operations";
import { fixture } from "./fixture";
import { migrate } from "./migrate";

const MINUTE = 60_000;
const NOON = Date.parse("2027-01-05T12:00:00Z");

async function database() {
  const f = await fixture();
  onTestFinished(f.dispose);
  await f.seedStudent("s");
  await f.seedContact("c");
  return f.db;
}

const lesson = (db: D1Database, id: string, change: Record<string, unknown> = {}) => {
  const row = {
    id,
    kind: "lesson",
    student_id: "s",
    starts_at: NOON,
    ends_at: NOON + LESSON_MINUTES.lesson * MINUTE,
    timezone: "Europe/Berlin",
    cutoff_hours: 24,
    event_id: "event-" + id,
    created_at: 0,
    ...change,
  };
  const columns = Object.keys(row);
  return db
    .prepare(`INSERT INTO lessons (${columns.join()}) VALUES (${columns.map(() => "?").join()})`)
    .bind(...Object.values(row));
};
const slot = (
  db: D1Database,
  lessonId: string,
  startsAt: number,
  minutes: number,
  seriesId: string | null = null,
  changeId: string | null = null,
) => {
  const columns = ["lesson_id", "series_id", "starts_at", "ends_at"];
  const values = [lessonId, seriesId, startsAt, startsAt + minutes * MINUTE];
  if (changeId !== null) {
    columns.push("change_id");
    values.push(changeId);
  }
  return db
    .prepare(`INSERT INTO slots (${columns.join()}) VALUES (${columns.map(() => "?").join()})`)
    .bind(...values);
};

const lengths = [LESSON_MINUTES.call, LESSON_MINUTES.lesson];
const pairs = lengths.flatMap((first) => lengths.map((second) => ({ first, second })));

test.for(pairs)(
  "$first and $second minute lessons need 15 minutes between them",
  async ({ first, second }) => {
    const db = await database();
    await db.batch([lesson(db, "a"), lesson(db, "b")]);
    await slot(db, "a", NOON, first).run();
    const after = (gap: number) => NOON + (first + gap) * MINUTE;
    const before = (gap: number) => NOON - (second + gap) * MINUTE;
    for (const start of [after(14), before(14), NOON]) {
      // oxlint-disable-next-line no-await-in-loop -- each attempt must see the same single slot
      await expect(slot(db, "b", start, second).run()).rejects.toThrow(
        /constraint failed: slot taken/u,
      );
    }
    await slot(db, "b", after(15), second).run();
    await slot(db, "b", before(15), second).run();
  },
);

test("a moving lesson may overlap its own slot", async () => {
  const db = await database();
  await db.batch([lesson(db, "a")]);
  await slot(db, "a", NOON, 50).run();
  await slot(db, "a", NOON + STEP_MS, 50).run();
});

test("two dates of one series keep the gap, on booking and on a single move", async () => {
  const db = await database();
  await db.batch([lesson(db, "a"), lesson(db, "b")]);
  await slot(db, "a", NOON, 50, "series").run();
  const later = NOON + 120 * MINUTE;
  for (const start of [NOON, NOON + 64 * MINUTE, NOON - 64 * MINUTE]) {
    // oxlint-disable-next-line no-await-in-loop -- each attempt must see the same single slot
    await expect(slot(db, "b", start, 50, "series").run()).rejects.toThrow(/slot taken/u);
  }
  await slot(db, "b", later, 50, "series").run();
  await expect(slot(db, "b", NOON + 64 * MINUTE, 50, "series").run()).rejects.toThrow(
    /slot taken/u,
  );
});

test("a change to the rest of a series may overlap only the slots it replaces", async () => {
  const db = await database();
  await db.batch(["a", "b", "c", "d"].map((id) => lesson(db, id)));
  await slot(db, "a", NOON, 50, "series").run();
  await slot(db, "b", NOON + 180 * MINUTE, 50, "series").run();
  await slot(db, "c", NOON + 360 * MINUTE, 50, "other").run();
  await slot(db, "b", NOON + STEP_MS, 50, "series", "change").run();
  await expect(slot(db, "a", NOON + 2 * STEP_MS, 50, "series", "change").run()).rejects.toThrow(
    /slot taken/u,
  );
  await expect(slot(db, "a", NOON + 360 * MINUTE, 50, "series", "change").run()).rejects.toThrow(
    /slot taken/u,
  );
  // A later change replaces what the earlier one wrote.
  await slot(db, "a", NOON + 2 * STEP_MS, 50, "series", "next").run();
  await expect(slot(db, "d", NOON, 50, null, "change").run()).rejects.toThrow(/slot taken/u);
});

test("a slot lasts less than a day, and the longest one still keeps the gap", async () => {
  const db = await database();
  await db.batch([lesson(db, "a"), lesson(db, "b")]);
  const longest = 24 * 60 - 15;
  await expect(slot(db, "a", NOON, longest + 1).run()).rejects.toThrow(/slot_times/u);
  await slot(db, "a", NOON, longest).run();
  await expect(slot(db, "b", NOON + (longest + 14) * MINUTE, 50).run()).rejects.toThrow(
    /slot taken/u,
  );
  await slot(db, "b", NOON + (longest + 15) * MINUTE, 50).run();
});

test("one change to the rest of a series runs at a time", async () => {
  const db = await database();
  const job = (id: string, kind = "rest", seriesId: string | null = "series") =>
    db
      .prepare(
        `INSERT INTO calendar_jobs (id,kind,series_id,payload,next_attempt,deadline,created_at)
         VALUES (?,?,?,'{}',0,0,0)`,
      )
      .bind(id, kind, seriesId)
      .run();
  await expect(job("missing-series", "rest", null)).rejects.toThrow(/job_rest_series/u);
  await job("first");
  await job("create", "create", null);
  await job("elsewhere", "rest", "other");
  await expect(job("second")).rejects.toThrow(/UNIQUE constraint failed/u);
  await db.prepare("UPDATE calendar_jobs SET state='unclear' WHERE id='first'").run();
  await expect(job("second")).rejects.toThrow(/UNIQUE constraint failed/u);
  await db.prepare("UPDATE calendar_jobs SET state='done' WHERE id='first'").run();
  await job("second");
});

test("a settlement is complete, and only one is active per lesson", async () => {
  const db = await database();
  await db.batch([lesson(db, "a"), lesson(db, "b")]);
  const settle = (lessonId: string, change: Record<string, unknown>) => {
    const row = { id: crypto.randomUUID(), lesson_id: lessonId, created_at: 0, ...change };
    const columns = Object.keys(row);
    return db
      .prepare(
        `INSERT INTO settlements (${columns.join()}) VALUES (${columns.map(() => "?").join()})`,
      )
      .bind(...Object.values(row))
      .run();
  };
  const paid = {
    kind: "payment",
    amount_cents: 2000,
    currency: "USD",
    method: "wise",
    received_on: "2027-01-05",
  };
  for (const missing of ["amount_cents", "currency", "method", "received_on"]) {
    // oxlint-disable-next-line no-await-in-loop -- entries share one database
    await expect(settle("a", { ...paid, [missing]: null })).rejects.toThrow(/settlement_payment/u);
  }
  await expect(settle("a", { kind: "waiver" })).rejects.toThrow(/settlement_waiver/u);
  await expect(settle("a", { ...paid, voided_at: 1 })).rejects.toThrow(/settlement_void/u);
  await expect(settle("a", { ...paid, void_reason: "Entered twice" })).rejects.toThrow(
    /settlement_void/u,
  );
  await settle("a", { ...paid, id: "first-settlement" });
  await expect(settle("a", { kind: "package" })).rejects.toThrow(/UNIQUE constraint failed/u);
  await expect(
    db.prepare("UPDATE settlements SET voided_at=1 WHERE id='first-settlement'").run(),
  ).rejects.toThrow(/settlement_void/u);
  await db
    .prepare("UPDATE settlements SET voided_at=1,void_reason='Wrong lesson' WHERE id=?")
    .bind("first-settlement")
    .run();
  await settle("a", { kind: "waiver", reason: "Resettled" });
  await expect(settle("a", { kind: "package" })).rejects.toThrow(/UNIQUE constraint failed/u);
  await settle("b", { kind: "waiver", reason: "Teacher was late" });
});

test("an email address has each introduction once", async () => {
  const db = await database();
  const introduce = (kind: string, email = "a@example.test") =>
    db.prepare("INSERT INTO introductions (email_key,kind) VALUES (?,?)").bind(email, kind).run();
  await introduce("call");
  await introduce("trial");
  await introduce("call", "b@example.test");
  await expect(introduce("call")).rejects.toThrow(/UNIQUE constraint failed/u);
});

test("a taken slot answers a repeat-safe write with a conflict", async () => {
  const db = await database();
  await db.batch([lesson(db, "a"), lesson(db, "b"), slot(db, "a", NOON, 50)]);
  const op = { actor: "mei", action: "book", target: "b", key: "key", fingerprint: "digest" };
  await expect(commitOnce(db, op, [slot(db, "b", NOON, 50)], "b")).rejects.toMatchObject({
    tag: "Conflict",
  });
});

test("a held slot can't be changed, only removed and held again", async () => {
  const db = await database();
  await db.batch([lesson(db, "a"), slot(db, "a", NOON, 50)]);
  await expect(
    db.prepare("UPDATE slots SET starts_at=starts_at+1,ends_at=ends_at+1").run(),
  ).rejects.toThrow(/immutable slot/u);
  expect(await db.prepare("SELECT starts_at,ends_at FROM slots").first()).toEqual({
    starts_at: NOON,
    ends_at: NOON + 50 * MINUTE,
  });
  await db.batch([db.prepare("DELETE FROM slots"), slot(db, "a", NOON + STEP_MS, 50)]);
});

test("a lesson belongs to exactly one student or contact", async () => {
  const db = await database();
  await expect(lesson(db, "both", { contact_id: "c" }).run()).rejects.toThrow(/lesson_person/u);
  await expect(lesson(db, "neither", { student_id: null }).run()).rejects.toThrow(/lesson_person/u);
  await lesson(db, "guest", { student_id: null, contact_id: "c", kind: "call" }).run();
  expect(await db.prepare("SELECT state,outcome FROM lessons").first()).toEqual({
    state: "holding",
    outcome: null,
  });
});

async function packaged() {
  const db = await database();
  await db.batch([
    lesson(db, "a"),
    db.prepare(
      `INSERT INTO packages (id,student_id,starts_on,last_day,expires_at,created_at)
       VALUES ('p','s','2027-01-01','2027-02-01',0,0)`,
    ),
  ]);
  const entry = (kind: string, lessons: number, lessonId: string | null) =>
    db
      .prepare(
        `INSERT INTO credit_entries (id,package_id,kind,lessons,lesson_id,reason,actor,created_at)
         VALUES (?,'p',?,?,?,'','ines',0)`,
      )
      .bind(crypto.randomUUID(), kind, lessons, lessonId)
      .run();
  return { db, entry };
}

test("lesson entries name their lesson, use fixed deltas, and consume once", async () => {
  const { entry } = await packaged();
  await entry("grant", 5, null);
  await entry("correct", -1, null);
  for (const [kind, delta] of [
    ["reserve", -1],
    ["release", 1],
    ["consume", 0],
  ] as const) {
    // oxlint-disable-next-line no-await-in-loop -- entries share one database
    await expect(entry(kind, delta, null)).rejects.toThrow(/entry_lesson/u);
    // oxlint-disable-next-line no-await-in-loop -- entries share one database
    await expect(entry(kind, delta + 1, "a")).rejects.toThrow(/entry_lessons/u);
  }
  await expect(entry("reserve", -1, "nobody")).rejects.toThrow(/FOREIGN KEY/u);
  // A move to another package releases and reserves again.
  await entry("reserve", -1, "a");
  await entry("release", 1, "a");
  await entry("reserve", -1, "a");
  await entry("consume", 0, "a");
  await expect(entry("consume", 0, "a")).rejects.toThrow(/UNIQUE constraint failed/u);
});

test("one problem of a kind stays open per lesson, also without a lesson", async () => {
  const db = await database();
  await db.batch([lesson(db, "a"), lesson(db, "b")]);
  const raise = (kind: string, lessonId: string | null) =>
    db
      .prepare("INSERT INTO attention (id,kind,lesson_id,details,seen_at) VALUES (?,?,?,'',0)")
      .bind(crypto.randomUUID(), kind, lessonId)
      .run();
  await raise("overlap", "a");
  await raise("overlap", "b");
  await raise("declined", "a");
  await raise("calendar-unreachable", null);
  await expect(raise("overlap", "a")).rejects.toThrow(/UNIQUE constraint failed/u);
  await expect(raise("calendar-unreachable", null)).rejects.toThrow(/UNIQUE constraint failed/u);
  await db.prepare("UPDATE attention SET resolved_at=1").run();
  await raise("overlap", "a");
  await raise("calendar-unreachable", null);
});

test("there is at most one calendar connection", async () => {
  const db = await database();
  const connect = (id: number) =>
    db
      .prepare(
        "INSERT INTO calendar_connection (id,google_account,sealed_token) VALUES (?,'ines','x')",
      )
      .bind(id)
      .run();
  await connect(1);
  await expect(connect(1)).rejects.toThrow(/UNIQUE constraint failed/u);
  await expect(connect(2)).rejects.toThrow(/single_connection/u);
});

test("adding the lesson tables keeps packages and their entries", async () => {
  const mf = new Miniflare(
    convertV4MiniflareOptions({
      modules: true,
      script: "export default {}",
      d1Databases: ["DB"],
      compatibilityDate: "2026-12-01",
    }),
  );
  onTestFinished(() => mf.dispose());
  // oxlint-disable-next-line typescript/no-unsafe-class-instance-assignment
  const db: D1Database = await mf.getD1Database("DB");
  await migrate(db, 0, 2);
  await db.batch(
    [
      "INSERT INTO students (id,name,email,created_at) VALUES ('s','Mei','mei@example.test',0)",
      `INSERT INTO packages (id,student_id,starts_on,last_day,expires_at,created_at)
       VALUES ('p','s','2027-01-01','2027-02-01',0,0)`,
      `INSERT INTO credit_entries (id,package_id,kind,lessons,reason,actor,created_at)
       VALUES ('g','p','grant',5,'Opening','ines',0)`,
    ].map((statement) => db.prepare(statement)),
  );
  await migrate(db, 2);
  expect(await db.prepare("SELECT id FROM packages").first("id")).toBe("p");
  expect(await db.prepare("SELECT * FROM credit_entries").first()).toMatchObject({
    id: "g",
    lessons: 5,
    lesson_id: null,
  });
  await expect(db.prepare("DELETE FROM credit_entries").run()).rejects.toThrow(/immutable/u);
});
