import {
  PlannedDateSchema,
  RestPlanSchema,
  type AdminLesson,
  type Lesson,
  type PlannedDate,
  type RestPlan,
  type Weekly,
} from "@bubblychinese/contracts";
import type { D1PreparedStatement } from "@cloudflare/workers-types";
import { Schema } from "effect";
import { office, readAdminList, readList } from "./classroom";

const readPlan = Schema.decodeUnknownSync(Schema.Array(PlannedDateSchema));
const readRestPlan = Schema.decodeUnknownSync(RestPlanSchema);

export type Planner = Awaited<ReturnType<typeof planner>>;
type Starts = readonly number[] | null;
type SeenLesson = Pick<RestPlan["lessons"][number], "id" | "startsAt" | "becomes">;

async function expectOk(answer: Response): Promise<unknown> {
  if (answer.status !== 200) throw new Error("Answered " + answer.status);
  const body: unknown = await answer.json();
  return body;
}

export function nth<T>(list: readonly T[], index: number): T {
  const item = list[index];
  if (item === undefined) throw new Error("Nothing at " + index);
  return item;
}
type Tuple<N extends number, R extends number[] = []> = number extends N
  ? number[]
  : R["length"] extends N
    ? R
    : Tuple<N, [...R, number]>;
const hasLength = <N extends number>(starts: number[], count: N): starts is Tuple<N> & number[] =>
  starts.length === count;

// Counts what one run asks the database. The free plan allows 50, and a batch counts once.
export async function queriesOf(
  { f }: Pick<Planner, "f">,
  run: () => Promise<unknown>,
): Promise<number> {
  let count = 0;
  const statements = new WeakMap<object, D1PreparedStatement>();
  const counted = (statement: D1PreparedStatement): D1PreparedStatement => {
    const proxy = new Proxy(statement, {
      get: (target, name): unknown => {
        if (name === "bind") return (...values: unknown[]) => counted(target.bind(...values));
        const member: unknown = Reflect.get(target, name);
        if (typeof member !== "function") return member;
        return (...values: unknown[]): unknown => {
          count += 1;
          return Reflect.apply(member, target, values);
        };
      },
    });
    statements.set(proxy, statement);
    return proxy;
  };
  f.env.DB = new Proxy(f.db, {
    get: (db, name): unknown => {
      if (name === "prepare") return (sql: string) => counted(db.prepare(sql));
      if (name !== "batch") return Reflect.get(db, name);
      return (batch: D1PreparedStatement[]) => {
        count += 1;
        return db.batch(batch.map((each) => statements.get(each) ?? each));
      };
    },
  });
  try {
    await run();
  } finally {
    f.env.DB = f.db;
  }
  return count;
}

// The office with weekly rules. Unless a test needs clocks, the student's timezone is UTC.
export async function planner(now?: number) {
  const c = await office(now);
  const { mei, day, at, post } = c;
  const weekday = (days: number) => new Date(day(days)).getUTCDay() || 7;
  // Every week from a day on.
  const rule = (
    days: number,
    time: string,
    count: number,
    change: Partial<Weekly> = {},
  ): Weekly => ({
    weekdays: [weekday(days)],
    time,
    firstDay: day(days),
    end: { count },
    ...change,
  });
  const plan = (weekly: Weekly, starts: Starts = null, timezone = "UTC") =>
    mei("/member/lessons/plan", "POST", { timezone, weekly, starts });
  const bookWeekly = (
    weekly: Weekly,
    starts: readonly number[],
    { key, timezone = "UTC" }: { key?: string; timezone?: string } = {},
  ) => mei("/member/lessons", "POST", { timezone, weekly, starts }, key);
  const planRest = (id: string, weekly: Weekly, starts: Starts = null, timezone = "UTC") =>
    post("/lessons/" + id + "/rest/plan", { timezone, weekly, starts });
  // What the preview of a change shows, for sending it back. Empty if there is no preview.
  const seenRest = (
    ...input: [id: string, weekly: Weekly, starts: Starts, timezone?: string]
  ): Promise<SeenLesson[]> =>
    c.google.aside(async () => {
      const answer = await planRest(...input);
      if (!answer.ok) return [];
      const { lessons } = readRestPlan(await answer.json());
      return lessons.map(({ id, startsAt, becomes }) => ({ id, startsAt, becomes }));
    });
  return {
    ...c,
    weekday,
    rule,
    // The starts of a weekly rule, such as weeks(3, "10:00", 4).
    weeks: <N extends number>(days: number, time: string, count: N): Tuple<N> => {
      const starts = Array.from({ length: count }, (_, index) => at(days + 7 * index, time));
      if (!hasLength(starts, count)) throw new Error("The rule has another length");
      return starts;
    },
    plan,
    planned: async (...input: Parameters<typeof plan>): Promise<readonly PlannedDate[]> =>
      readPlan(await expectOk(await plan(...input))),
    bookWeekly,
    bookedWeekly: async (...input: Parameters<typeof bookWeekly>): Promise<readonly Lesson[]> =>
      readList(await expectOk(await bookWeekly(...input))),
    plannedFor: async (weekly: Weekly): Promise<readonly PlannedDate[]> =>
      readPlan(
        await expectOk(
          await post("/students/s-mei/lessons/plan", { timezone: "UTC", weekly, starts: null }),
        ),
      ),
    bookWeeklyFor: (weekly: Weekly, starts: readonly number[], acceptedWarnings: string[] = []) =>
      post("/students/s-mei/lessons", {
        timezone: "UTC",
        weekly,
        starts,
        acceptedWarnings,
      }),
    planRest,
    seenRest,
    plannedRest: async (...input: Parameters<typeof planRest>): Promise<RestPlan> =>
      readRestPlan(await expectOk(await planRest(...input))),
    // Confirms the preview as it is now, unless another one is given.
    rest: async (
      id: string,
      weekly: Weekly,
      starts: readonly number[],
      {
        accepted = [],
        key,
        timezone = "UTC",
        seen,
      }: {
        accepted?: string[];
        key?: string;
        timezone?: string;
        seen?: readonly SeenLesson[];
      } = {},
    ) =>
      post(
        "/lessons/" + id + "/rest",
        {
          timezone,
          weekly,
          starts,
          lessons: seen ?? (await seenRest(id, weekly, starts, timezone)),
          acceptedWarnings: accepted,
          reason: "New job",
        },
        key,
      ),
    // Lesson and start of everything that is held.
    held: async () =>
      (await c.rows("SELECT lesson_id,starts_at FROM slots ORDER BY starts_at,rowid")).map(
        (slot) => [slot.lesson_id, slot.starts_at],
      ),
    // The events that students would see, with their recurrence.
    events: () =>
      c.google
        .all()
        .filter(({ status, id }) => status !== "cancelled" && !id.includes("_"))
        .map(({ start, recurrence }) => {
          const startsAt = Date.parse(start?.dateTime ?? "");
          return recurrence === undefined ? [startsAt] : [startsAt, recurrence];
        }),
    // When Google's calendar has something, one entry for each date.
    inGoogle: () => c.google.busyStarts(),
    // Everything in the database that a plan or a refused change must not touch.
    snapshot: async (): Promise<unknown> =>
      Object.fromEntries(
        await Promise.all(
          [
            "lessons",
            "slots",
            "credit_entries",
            "calendar_jobs",
            "attention",
            "audit",
            "operations",
          ].map(
            async (table) =>
              [table, await c.rows(`SELECT * FROM ${table} ORDER BY rowid`)] as const,
          ),
        ),
      ),
  };
}
export const adminLessonsIn = async (answer: Response): Promise<readonly AdminLesson[]> =>
  readAdminList(await expectOk(answer));
