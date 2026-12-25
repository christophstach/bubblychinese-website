import {
  BookingRulesSchema,
  type BookingRules,
  type Hours,
  type Me,
} from "@bubblychinese/contracts";
import { eq } from "drizzle-orm";
import { Context, type Effect, Layer, Schema } from "effect";
import { commitChange } from "./batch";
import { queueZoomJobs } from "./calendar/jobs";
import { openDb } from "./db";
import { requireAdmin } from "./directory";
import { Failure } from "./failure";
import type { ApiEnv } from "./index";
import { named } from "./runtime";
import { settings } from "./schema/orders";

// Without hours, nobody can book.
const DEFAULTS: BookingRules = {
  weekly: [[], [], [], [], [], [], []],
  exceptions: [],
  noticeHours: 24,
  weeksAhead: 16,
  cutoffHours: 24,
  zoomUrl: "",
};
const decode = Schema.decodeUnknownSync(Schema.fromJsonString(BookingRulesSchema));

export async function readRules(env: ApiEnv): Promise<BookingRules> {
  const stored = await openDb(env.DB)
    .select({ value: settings.value })
    .from(settings)
    .where(eq(settings.key, "booking"))
    .get();
  return stored ? decode(stored.value) : DEFAULTS;
}

// Sorted hours of one day. Each must end after it starts and before the next one begins.
function orderly(hours: readonly Hours[]): Hours[] {
  const sorted = hours.toSorted((a, b) => a.from.localeCompare(b.from));
  const wrong = sorted.some(
    ({ from, to }, index) => from >= to || from < (sorted[index - 1]?.to ?? ""),
  );
  if (wrong) throw new Failure("Validation");
  return sorted;
}

export async function saveRules(
  env: ApiEnv,
  actor: Me,
  input: BookingRules,
): Promise<BookingRules> {
  requireAdmin(actor);
  if (input.zoomUrl !== "" && URL.parse(input.zoomUrl)?.protocol !== "https:")
    throw new Failure("Validation");
  if (new Set(input.exceptions.map(({ day }) => day)).size < input.exceptions.length)
    throw new Failure("Validation");
  const rules: BookingRules = {
    ...input,
    weekly: input.weekly.map((hours) => orderly(hours)),
    exceptions: input.exceptions
      .map(({ day, hours }) => ({ day, hours: orderly(hours) }))
      .toSorted((a, b) => a.day.localeCompare(b.day)),
  };
  const previous = await readRules(env);
  const db = openDb(env.DB);
  const value = JSON.stringify(rules);
  await commitChange(db, {
    actor,
    action: "booking.rules",
    target: "settings",
    key: crypto.randomUUID(),
    input: rules,
    reason: "Changed by the administrator",
    now: env.now(),
    writes: [
      db
        .insert(settings)
        .values({ key: "booking", value })
        .onConflictDoUpdate({ target: settings.key, set: { value } }),
    ],
    cleanup: previous.zoomUrl === rules.zoomUrl ? [] : [queueZoomJobs(env)],
  });
  return rules;
}

interface RulesOperations {
  readonly read: (actor: Me) => Effect.Effect<BookingRules, Failure>;
  readonly save: (actor: Me, input: BookingRules) => Effect.Effect<BookingRules, Failure>;
}
export class Rules extends Context.Service<Rules, RulesOperations>()("academy/Rules") {
  static layer(env: ApiEnv): Layer.Layer<Rules> {
    return Layer.succeed(Rules, {
      read: (actor) =>
        named("Rules.read", () => {
          requireAdmin(actor);
          return readRules(env);
        }),
      save: (actor, input) => named("Rules.save", () => saveRules(env, actor, input)),
    });
  }
}
