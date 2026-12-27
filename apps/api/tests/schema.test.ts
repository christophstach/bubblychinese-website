import { pushSchema } from "drizzle-kit/payload/sqlite";
import { getTableConfig } from "drizzle-orm/sqlite-core";
import { expect, test } from "vitest";
import * as academy from "../src/schema/academy";
import * as auth from "../src/schema/auth";
import * as lessons from "../src/schema/lessons";
import * as orders from "../src/schema/orders";
import { localD1 } from "./localD1";
import { migrationStatements } from "./migrate";

const schema = { ...academy, ...auth, ...lessons, ...orders };

// drizzle-kit compares the text of checks and index expressions. Older migrations name the table
// inside checks, and the line fixed by hand in 0002 quotes with backticks. Both mean the same.
const asDrizzleKitWrites = (statement: string) =>
  statement.startsWith("CREATE TABLE")
    ? statement.replaceAll(/"\w+"\./gu, "")
    : statement.replaceAll("`", '"');

// Always the SQLite inside Node: what it reads back doesn't depend on where the queries run.
async function migrated() {
  const statements = await migrationStatements();
  const db = localD1();
  await db.batch(statements.map((statement) => db.prepare(asDrizzleKitWrites(statement))));
  return db;
}

test("the migrations build the tables, indexes and checks of the schema", async () => {
  const db = await migrated();
  // What drizzle-kit would have to run to turn the migrated database into the schema.
  const { sqlStatements } = await pushSchema(schema, {
    query: async <T>(sql: string) => (await db.prepare(sql).all<T>()).results,
    run: async (sql) => {
      await db.prepare(sql).run();
    },
    batch: async (statements) => {
      await db.batch(statements.map((statement) => db.prepare(statement)));
    },
  });
  expect(sqlStatements).toEqual([]);
});

// drizzle-kit doesn't compare NOT NULL on primary keys, and SQLite lets a text key be null.
test("the migrations and the schema agree on which columns can be empty", async () => {
  const db = await migrated();
  const { results } = await db
    .prepare(
      `SELECT m.name AS "table", p.name AS "column", p."notnull" AS required
       FROM sqlite_master m JOIN pragma_table_info(m.name) p WHERE m.type='table'`,
    )
    .all<{ table: string; column: string; required: number }>();
  const declared = Object.values(schema).flatMap((table) => {
    const { name, columns } = getTableConfig(table);
    return columns.map((column) => `${name}.${column.name} ${String(column.notNull)}`);
  });
  expect(
    results.map((row) => `${row.table}.${row.column} ${String(row.required === 1)}`).toSorted(),
  ).toEqual(declared.toSorted());
});

// The schema can't state triggers, and a migration that rebuilds a table drops its triggers.
test("the migrations keep every trigger", async () => {
  const db = await migrated();
  const { results } = await db
    .prepare("SELECT tbl_name || '.' || name AS name FROM sqlite_master WHERE type='trigger'")
    .all<{ name: string }>();
  expect(results.map((row) => row.name).toSorted()).toEqual([
    "credit_entries.credit_entries_keep",
    "credit_entries.credit_entries_stay",
    "session.session_identity",
    "slots.slots_apart",
    "slots.slots_fixed",
  ]);
});
