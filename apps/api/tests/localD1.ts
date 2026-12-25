import type { D1Database } from "@cloudflare/workers-types";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { setImmediate } from "node:timers/promises";
import { asDatabase } from "./asDatabase";

// D1 refuses statements with more values than this.
const MOST_VALUES = 100;
const CONSTRAINT = 19;

function toInput(value: unknown): SQLInputValue {
  if (typeof value === "boolean") return value ? 1 : 0;
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  if (value === null || typeof value === "number" || typeof value === "string") return value;
  if (value instanceof Uint8Array) return value;
  throw new Error(`D1_TYPE_ERROR: Type '${typeof value}' not supported`);
}
const toOutput = (value: unknown) => (value instanceof Uint8Array ? [...value] : value);

function d1Error(error: unknown): Error {
  if (!(error instanceof Error)) return new Error("D1_ERROR: " + String(error));
  const code = "errcode" in error && typeof error.errcode === "number" ? error.errcode % 256 : 1;
  const name = code === CONSTRAINT ? "SQLITE_CONSTRAINT" : "SQLITE_ERROR";
  const message = `${error.message}: ${name}`;
  return new Error("D1_ERROR: " + message, { cause: new Error(message) });
}

class Statement {
  constructor(
    private readonly db: DatabaseSync,
    private readonly sql: string,
    private readonly values: readonly SQLInputValue[] = [],
  ) {}

  bind(...values: unknown[]) {
    return new Statement(
      this.db,
      this.sql,
      values.map((value) => toInput(value)),
    );
  }

  // Runs at once, so a batch can't be interrupted.
  execute() {
    if (this.values.length > MOST_VALUES) throw new Error("too many SQL variables");
    const statement = this.db.prepare(this.sql);
    statement.setReturnArrays(true);
    const names = statement.columns().map(({ name }) => name);
    let rows: unknown[][] = [];
    let changes = 0;
    if (names.length === 0) changes = Number(statement.run(...this.values).changes);
    else
      rows = statement
        .all(...this.values)
        .map((row) => Object.values(row).map((value) => toOutput(value)));
    return { names, rows, changes };
  }

  // Like the real database, this answers later, so requests made together overlap.
  private async answer() {
    await setImmediate();
    try {
      return this.execute();
    } catch (error) {
      throw d1Error(error);
    }
  }

  async all() {
    return toResult(await this.answer());
  }

  run() {
    return this.all();
  }

  async raw({ columnNames = false } = {}) {
    const { names, rows } = await this.answer();
    return columnNames ? [names, ...rows] : rows;
  }

  async first(column?: string) {
    const [row] = (await this.all()).results;
    if (!row) return null;
    if (column === undefined) return row;
    if (!(column in row)) throw new Error(`D1_COLUMN_NOTFOUND: Column not found (${column})`);
    return row[column];
  }
}

const toResult = ({ names, rows, changes }: ReturnType<Statement["execute"]>) => ({
  success: true as const,
  meta: { changes },
  results: rows.map((row): Record<string, unknown> =>
    Object.fromEntries(names.map((name, index) => [name, row[index]])),
  ),
});

function unsupported(name: string): never {
  throw new Error(`The local database has no ${name}. Use pnpm test:d1 for it`);
}

// The part of D1 this API uses, on the SQLite inside Node. A query to D1 on workerd takes a
// thousand times longer from here. `pnpm test:d1` runs the same tests on the real one.
export function localD1(): D1Database {
  const db = new DatabaseSync(":memory:");
  const local = {
    prepare: (sql: string) => new Statement(db, sql),
    batch: async (statements: readonly Statement[]) => {
      await setImmediate();
      db.exec("BEGIN");
      try {
        const results = statements.map((statement) => toResult(statement.execute()));
        db.exec("COMMIT");
        return results;
      } catch (error) {
        if (db.isTransaction) db.exec("ROLLBACK");
        throw d1Error(error);
      }
    },
    exec: () => unsupported("exec"),
    withSession: () => unsupported("withSession"),
    dump: () => unsupported("dump"),
  };
  return asDatabase(local);
}
