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

// What counts as one address when each gets only so much. Most providers deliver everything after
// a plus to the same mailbox, and Gmail / Googlemail ignore dots and treat both domains as one.
// Never to write to, or to recognise somebody by.
export function mailboxKey(email: string) {
  const address = normalizeEmail(email);
  const at = address.lastIndexOf("@");
  const local = address.slice(0, at);
  const domain = address.slice(at + 1);
  // One that begins with a plus keeps it, so that something is left.
  const plus = local.indexOf("+", 1);
  const base = plus === -1 ? local : local.slice(0, plus);
  if (domain === "gmail.com" || domain === "googlemail.com") {
    const folded = base.replaceAll(".", "");
    return `${folded === "" ? base : folded}@gmail.com`;
  }
  return `${base}@${domain}`;
}
