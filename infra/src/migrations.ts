import { copyFileSync, mkdirSync, readdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const SOURCE = fileURLToPath(new URL("../../apps/api/migrations/", import.meta.url));

// Kit v1 groups each migration with its snapshot. Alchemy must still see the
// flat SQL filenames recorded on deployed databases, even after new migrations.
const deployed = new Map([
  ["20261223054026_identity", "0000_identity.sql"],
  ["20261223094700_orders", "0001_orders.sql"],
  ["20261223113850_lessons", "0002_lessons.sql"],
  ["20261225053529_removal", "0003_removal.sql"],
  ["20261225133100_unused", "0004_unused.sql"],
]);

export function migrationFiles() {
  return readdirSync(SOURCE, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map(({ name }) => ({
      name: deployed.get(name) ?? name + ".sql",
      path: join(SOURCE, name, "migration.sql"),
    }))
    .toSorted((a, b) => a.name.localeCompare(b.name));
}

export function copyMigrations(target: string): string {
  rmSync(target, { recursive: true, force: true });
  mkdirSync(target, { recursive: true });
  for (const { name, path } of migrationFiles()) copyFileSync(path, join(target, name));
  return target;
}
