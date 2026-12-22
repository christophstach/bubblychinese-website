import type { D1Database } from "@cloudflare/workers-types";
import { readFile, readdir } from "node:fs/promises";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { handle } from "../src/index";
import { normalizeEmail, openDb } from "../src/db";
import { contacts, students } from "../src/schema/academy";
import { user } from "../src/schema/auth";

export type Fixture = Awaited<ReturnType<typeof fixture>>;
export async function fixture(nowMs = Date.now()) {
  const mf = new Miniflare(
    convertV4MiniflareOptions({
      modules: true,
      script: "export default {}",
      d1Databases: ["DB"],
      compatibilityDate: "2026-12-01",
    }),
  );
  const dispose = () => mf.dispose();
  try {
    // Miniflare exposes a workerd proxy for the D1 binding.
    // oxlint-disable-next-line typescript/no-unsafe-class-instance-assignment
    const db: D1Database = await mf.getD1Database("DB");
    const folder = new URL("../migrations/", import.meta.url);
    const files = (await readdir(folder)).filter((name) => name.endsWith(".sql")).toSorted();
    const migrations = await Promise.all(
      files.map((file) => readFile(new URL(file, folder), "utf8")),
    );
    await db.batch(
      migrations.flatMap((migration) =>
        migration
          .split("--> statement-breakpoint")
          .map((statement) => db.prepare(statement.trim())),
      ),
    );
    const orm = openDb(db);
    let time = nowMs;
    const env = {
      STAGE: "test",
      ORIGINS: {
        members: "https://members.example.test",
        admin: "https://admin.example.test",
        public: "https://public.example.test",
      },
      DB: db,
      now: () => time,
    };
    return {
      db,
      env,
      dispose,
      advance: (ms: number) => {
        time += ms;
      },
      request: (path: string, init?: RequestInit) => {
        const request = new Request(new URL(path, env.ORIGINS.members), init);
        request.headers.set("x-academy-site", "members");
        return handle(request, env);
      },
      seedUser: (id: string, email = id + "@example.test") =>
        orm
          .insert(user)
          .values({
            id,
            email: normalizeEmail(email),
            name: "Test",
            emailVerified: true,
            createdAt: new Date(time),
            updatedAt: new Date(time),
          })
          .run(),
      seedStudent: (id: string, userId: string | null = null) =>
        orm
          .insert(students)
          .values({
            id,
            userId,
            name: "Test",
            email: id + "@example.test",
            createdAt: time,
            status: userId ? "active" : "pending",
          })
          .run(),
      seedContact: (id: string, email = id + "@example.test") =>
        orm
          .insert(contacts)
          .values({ id, email, emailKey: normalizeEmail(email), name: "Test", createdAt: time })
          .run(),
    };
  } catch (error) {
    await dispose();
    throw error;
  }
}
