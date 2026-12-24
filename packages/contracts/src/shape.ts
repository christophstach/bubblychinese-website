// What an answer has to look like. Free of Effect, so browser code can use it. The shapes of all
// answers are generated from the schemas, see apps/api/tests/answers.test.ts.
export type Shape =
  | "string"
  | "number"
  | "boolean"
  // An answer without a body.
  | "nothing"
  // One of these words.
  | readonly string[]
  | { readonly orNull: Shape }
  | { readonly list: Shape }
  | { readonly fields: Readonly<Record<string, Shape>> };

export function matches(shape: Shape, value: unknown): boolean {
  if (shape === "nothing") return true;
  if (typeof shape === "string") return typeof value === shape;
  if ("orNull" in shape) return value === null || matches(shape.orNull, value);
  if ("list" in shape)
    return Array.isArray(value) && value.every((entry) => matches(shape.list, entry));
  if ("fields" in shape) {
    if (typeof value !== "object" || value === null) return false;
    const found = new Map<string, unknown>(Object.entries(value));
    return Object.entries(shape.fields).every(([name, field]) => matches(field, found.get(name)));
  }
  return typeof value === "string" && shape.includes(value);
}
