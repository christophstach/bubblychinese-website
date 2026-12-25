import type { D1Database } from "@cloudflare/workers-types";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { afterAll } from "vitest";
import { localD1 } from "./localD1";
import { migrate, migrationStatements } from "./migrate";

// Starting workerd is slow, so a test file shares one with many databases. Each is used once.
const DATABASES = 100;

// Migrates inside workerd. From here, every prepared statement would be a slow call into it.
const MIGRATE = `export default { async fetch(request, env) {
  const { name, statements } = await request.json();
  await env[name].batch(statements.map((statement) => env[name].prepare(statement)));
  return new Response(null, { status: 204 });
} }`;

const servers: Miniflare[] = [];
let used = 0;
afterAll(async () => {
  used = 0;
  await Promise.all(servers.splice(0).map((server) => server.dispose()));
});

function nextDatabase() {
  const name = "DB" + (used % DATABASES);
  if (used % DATABASES === 0)
    servers.push(
      new Miniflare(
        convertV4MiniflareOptions({
          modules: true,
          script: MIGRATE,
          d1Databases: Array.from({ length: DATABASES }, (_, index) => "DB" + index),
          compatibilityDate: "2026-12-01",
        }),
      ),
    );
  used += 1;
  const server = servers.at(-1);
  if (!server) throw new Error("No Miniflare is running");
  return { server, name };
}

async function onWorkerd(): Promise<D1Database> {
  const { server, name } = nextDatabase();
  const response = await server.dispatchFetch("http://migrate.test/", {
    method: "POST",
    body: JSON.stringify({ name, statements: await migrationStatements() }),
  });
  if (response.status !== 204) throw new Error("Migration failed: " + (await response.text()));
  // Miniflare exposes a workerd proxy for the D1 binding.
  // oxlint-disable-next-line typescript/no-unsafe-class-instance-assignment
  const db: D1Database = await server.getD1Database(name);
  return db;
}

async function inProcess(): Promise<D1Database> {
  const db = localD1();
  await migrate(db);
  return db;
}

// An empty database with every migration applied, which no other test has seen.
export async function emptyDatabase() {
  const d1 = await (process.env.MODE === "workerd" ? onWorkerd() : inProcess());
  // A test that has ended must not keep working, for example towards the next test's Google.
  const { proxy: db, revoke } = Proxy.revocable(d1, {});
  return {
    db,
    close: () => {
      revoke();
      return Promise.resolve();
    },
  };
}
