import type { D1Database } from "@cloudflare/workers-types";
import { readFile, readdir } from "node:fs/promises";

export async function migrate(db: D1Database, from = 0, to?: number) {
  const folder = new URL("../migrations/", import.meta.url);
  const files = (await readdir(folder))
    .filter((name) => name.endsWith(".sql"))
    .toSorted()
    .slice(from, to);
  const migrations = await Promise.all(
    files.map((file) => readFile(new URL(file, folder), "utf8")),
  );
  await db.batch(
    migrations.flatMap((migration) =>
      migration.split("--> statement-breakpoint").map((statement) => db.prepare(statement.trim())),
    ),
  );
}
