import type { AcademySettings, Me } from "@bubblychinese/contracts";
import { isTimezone } from "./academyTime";
import { requireAdmin } from "./directory";
import { Failure } from "./failure";
import type { ApiEnv } from "./index";
import { commitChange } from "./operations";

const DEFAULTS: AcademySettings = { timezone: "Asia/Taipei", wise: "", paypal: "", bank: "" };

export async function readSettings(env: ApiEnv): Promise<AcademySettings> {
  const { results } = await env.DB.prepare("SELECT key,value FROM settings").all<{
    key: string;
    value: string;
  }>();
  const stored = new Map(results.map(({ key, value }) => [key, value]));
  const value = (key: keyof AcademySettings) => stored.get(key) ?? DEFAULTS[key];
  return {
    timezone: value("timezone"),
    wise: value("wise"),
    paypal: value("paypal"),
    bank: value("bank"),
  };
}

export async function saveSettings(
  env: ApiEnv,
  actor: Me,
  input: AcademySettings,
): Promise<AcademySettings> {
  requireAdmin(actor);
  if (!isTimezone(input.timezone)) throw new Failure("Validation");
  await commitChange(env.DB, {
    actor,
    action: "academy.settings",
    target: "settings",
    key: crypto.randomUUID(),
    input,
    reason: "Changed by the administrator",
    now: env.now(),
    writes: Object.entries(input).map(([key, value]) =>
      env.DB.prepare(
        "INSERT INTO settings (key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
      ).bind(key, value),
    ),
  });
  return readSettings(env);
}
