import { createHash } from "node:crypto";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { copyMigrations } from "../../../infra/src/migrations";
import { migrationStatements } from "./migrate";

// The deployed D1 ledger names SQL files. Neither Kit's directory layout nor
// future changes to the test reader can change what has already been applied.
const baseline = {
  "0000_identity.sql": "287d827382d878d8d8f12293bfebe7c3915fb3cc974fa872ef5bd99d912af8f1",
  "0001_orders.sql": "d5c2c4d17f1a8a375fd6a3b6f2ee1c5e3b2a1652a75838a3959daa2140c3e1bc",
  "0002_lessons.sql": "93f84a45c4f3d365bf0820daa2a1b73a0b19f0b1bc36f4b75e16b57f3dfd010c",
  "0003_removal.sql": "13f17644b65c616a6f108861c6c1f5af22c702455b9bcd87d1db540f2b411656",
  "0004_unused.sql": "415a25e9aad8335cf70eca4416f41a4a01c9437b46da47b6704e85bdfc470231",
  "20261226061459_order_buyer.sql":
    "51710ebb258787af41239c38d433df97b89e08194bcc5b29404fbf548ec4961b",
  "20261228111425_zoom.sql": "63eb3c8f2366df0653d9dcd9a11c09fe6fe6eb8d3aa116abee84878cfa15b1bb",
};

test("existing migration history has no pending SQL", async ({ onTestFinished }) => {
  const temp = await mkdtemp(join(tmpdir(), "academy-migrations-"));
  onTestFinished(() => rm(temp, { recursive: true, force: true }));
  const copy = copyMigrations(join(temp, "sql"));
  const copiedNames = (await readdir(copy)).toSorted();
  const applied = new Set(Object.keys(baseline));
  expect(copiedNames).toEqual([...applied]);
  expect(copiedNames.filter((name) => !applied.has(name))).toEqual([]);
  const migrations = await Promise.all(
    Object.entries(baseline).map(async ([name, digest]) => {
      const bytes = await readFile(join(copy, name));
      expect(createHash("sha256").update(bytes).digest("hex")).toBe(digest);
      return bytes.toString();
    }),
  );
  const statements = migrations.flatMap((text) =>
    text.split("--> statement-breakpoint").map((sql) => sql.trim()),
  );
  expect(await migrationStatements()).toEqual(statements);
  expect(await migrationStatements(7)).toEqual([]);
});
