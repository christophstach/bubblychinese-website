import { copyFileSync, mkdirSync, readdirSync, rmSync } from "node:fs";
import { fileURLToPath } from "node:url";

const SOURCE = fileURLToPath(new URL("../../apps/api/migrations/", import.meta.url));

// Alchemy refuses a folder that holds the journal of the stable drizzle-kit, so it
// gets a copy of the SQL files alone.
export function copyMigrations(target: string): string {
  rmSync(target, { recursive: true, force: true });
  mkdirSync(target, { recursive: true });
  for (const name of readdirSync(SOURCE))
    if (name.endsWith(".sql")) copyFileSync(SOURCE + name, `${target}/${name}`);
  return target;
}
