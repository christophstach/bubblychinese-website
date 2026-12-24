import {
  BookingRulesSchema,
  type BookingRules,
  type Hours,
  type Me,
} from "@bubblychinese/contracts";
import { Schema } from "effect";
import { queueZoomJobs } from "./calendar/jobs";
import { requireAdmin } from "./directory";
import { Failure } from "./failure";
import type { ApiEnv } from "./index";
import { commitChange } from "./operations";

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
  const stored = await env.DB.prepare("SELECT value FROM settings WHERE key='booking'").first<{
    value: string;
  }>();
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
  await commitChange(env.DB, {
    actor,
    action: "booking.rules",
    target: "settings",
    key: crypto.randomUUID(),
    input: rules,
    reason: "Changed by the administrator",
    now: env.now(),
    writes: [
      env.DB.prepare(
        "INSERT INTO settings (key,value) VALUES ('booking',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
      ).bind(JSON.stringify(rules)),
    ],
    cleanup: previous.zoomUrl === rules.zoomUrl ? [] : [queueZoomJobs(env)],
  });
  return rules;
}
