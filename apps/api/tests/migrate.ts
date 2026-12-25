import type { D1Database } from "@cloudflare/workers-types";
import { readFile } from "node:fs/promises";
import { migrationFiles } from "../../../infra/src/migrations";

export async function migrationStatements(from = 0, to?: number) {
  const files = migrationFiles().slice(from, to);
  const migrations = await Promise.all(files.map(({ path }) => readFile(path, "utf8")));
  return migrations.flatMap((migration) =>
    migration.split("--> statement-breakpoint").map((statement) => statement.trim()),
  );
}

export async function migrate(db: D1Database, from = 0, to?: number) {
  const statements = await migrationStatements(from, to);
  await db.batch(statements.map((statement) => db.prepare(statement)));
}
