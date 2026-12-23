import type { D1Database } from "@cloudflare/workers-types";
import { drizzle } from "drizzle-orm/d1";
import * as auth from "./schema/auth";
import * as academy from "./schema/academy";
import * as orders from "./schema/orders";
import * as lessons from "./schema/lessons";
export function openDb(binding: D1Database) {
  return drizzle(binding, { schema: { ...auth, ...academy, ...orders, ...lessons } });
}
export function normalizeEmail(email: string) {
  return email.trim().toLowerCase();
}
