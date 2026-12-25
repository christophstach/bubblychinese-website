import type { AcademySettings, Me } from "@bubblychinese/contracts";
import { Context, type Effect, Layer } from "effect";
import { isTimezone } from "./academyTime";
import { commitChange } from "./batch";
import { openDb } from "./db";
import { requireAdmin } from "./directory";
import { Failure } from "./failure";
import type { ApiEnv } from "./index";
import { named } from "./runtime";
import { settings } from "./schema/orders";

const DEFAULTS: AcademySettings = { timezone: "Asia/Taipei", wise: "", paypal: "", bank: "" };

export async function readSettings(env: ApiEnv): Promise<AcademySettings> {
  const rows = await openDb(env.DB)
    .select({ key: settings.key, value: settings.value })
    .from(settings)
    .all();
  const stored = new Map(rows.map(({ key, value }) => [key, value]));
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
  const db = openDb(env.DB);
  await commitChange(db, {
    actor,
    action: "academy.settings",
    target: "settings",
    key: crypto.randomUUID(),
    input,
    reason: "Changed by the administrator",
    now: env.now(),
    writes: Object.entries(input).map(([key, value]) =>
      db
        .insert(settings)
        .values({ key, value })
        .onConflictDoUpdate({ target: settings.key, set: { value } }),
    ),
  });
  return readSettings(env);
}

interface SettingsOperations {
  readonly read: (actor: Me) => Effect.Effect<AcademySettings, Failure>;
  readonly save: (actor: Me, input: AcademySettings) => Effect.Effect<AcademySettings, Failure>;
}
export class Settings extends Context.Service<Settings, SettingsOperations>()("academy/Settings") {
  static layer(env: ApiEnv): Layer.Layer<Settings> {
    return Layer.succeed(Settings, {
      read: (actor) =>
        named("Settings.read", () => {
          requireAdmin(actor);
          return readSettings(env);
        }),
      save: (actor, input) => named("Settings.save", () => saveSettings(env, actor, input)),
    });
  }
}
