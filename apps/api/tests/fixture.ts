import type { Portal, Role } from "@bubblychinese/contracts";
import { hashPassword } from "better-auth/crypto";
import type { D1Database } from "@cloudflare/workers-types";
import { readFile, readdir } from "node:fs/promises";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { handle } from "../src/index";
import { normalizeEmail, openDb } from "../src/db";
import { contacts, roles, students, teachers } from "../src/schema/academy";
import { account, user } from "../src/schema/auth";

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
      MEMBERS_AUTH_SECRET: "members-test-secret-members-test-secret",
      ADMIN_AUTH_SECRET: "admin-test-secret-admin-test-secret-xx",
      MAIL_SECRET: "mail-test-secret-mail-test-secret-xxxx",
      GOOGLE_CLIENT_ID: "google-test-client",
      GOOGLE_CLIENT_SECRET: "google-test-secret",
      now: () => time,
    };
    return {
      db,
      env,
      dispose,
      advance: (ms: number) => {
        time += ms;
      },
      request: (path: string, init?: RequestInit, portal: Portal = "members") => {
        const origin = env.ORIGINS[portal];
        const request = new Request(new URL(path, origin), init);
        request.headers.set("x-academy-site", portal);
        if (request.method !== "GET") request.headers.set("origin", origin);
        return handle(request, env);
      },
      seedPassword: async (userId: string, password: string) => {
        await orm
          .insert(account)
          .values({
            id: "account-" + userId,
            accountId: userId,
            providerId: "credential",
            userId,
            password: await hashPassword(password),
            updatedAt: new Date(time),
          })
          .run();
      },
      seedRole: (userId: string, role: Role) =>
        orm.insert(roles).values({ userId, role, createdAt: time }).run(),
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
      seedTeacher: (id: string, userId: string) =>
        orm.insert(teachers).values({ id, userId, name: "Test" }).run(),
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
