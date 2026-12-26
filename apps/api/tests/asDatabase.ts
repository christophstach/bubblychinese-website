import type { D1Database } from "@cloudflare/workers-types";

const METHODS = ["prepare", "batch", "exec", "withSession", "dump"];

function isDatabase(value: unknown): value is D1Database {
  return (
    typeof value === "object" &&
    value !== null &&
    METHODS.every((name) => typeof Reflect.get(value, name) === "function")
  );
}

// Miniflare and the database inside Node don't have the type that Workers use, so the shape is
// looked at instead of claimed.
export function asDatabase(value: unknown): D1Database {
  if (!isDatabase(value)) throw new TypeError("This is not a D1 database");
  return value;
}
