import type { D1Database } from "@cloudflare/workers-types";
import { drizzle } from "drizzle-orm/d1";
import * as auth from "./schema/auth";
import * as academy from "./schema/academy";
import * as orders from "./schema/orders";
export function openDb(binding: D1Database) {
  return drizzle(binding, { schema: { ...auth, ...academy, ...orders } });
}
export function normalizeEmail(email: string) {
  return email.trim().toLowerCase();
}
