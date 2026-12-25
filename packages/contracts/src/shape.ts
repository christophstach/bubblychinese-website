// What a value has to look like. Free of Effect, so browser code can use it. The shapes of all
// routes are generated from the schemas, see apps/api/tests/answers.test.ts.
export type Shape =
  | "string"
  | "number"
  | "boolean"
  // No body.
  | "nothing"
  // One of these words.
  | readonly string[]
  | { readonly text: TextRule }
  | { readonly number: NumberRule }
  | { readonly orNull: Shape }
  | { readonly list: Shape; readonly min?: number; readonly max?: number }
  | { readonly oneOf: readonly Shape[] }
  | { readonly fields: Readonly<Record<string, Shape | { readonly optional: Shape }>> };

interface TextRule {
  readonly min?: number;
  readonly max?: number;
  readonly pattern?: RegExp;
  // "already": spaces around it are a mistake. "later": the API removes them.
  readonly trimmed?: "already" | "later";
}
interface NumberRule {
  readonly whole?: true;
  readonly min?: number;
  readonly max?: number;
}

// The type of everything that has the shape.
export type Matching<S> = S extends "string" | { readonly text: unknown }
  ? string
  : S extends "number" | { readonly number: unknown }
    ? number
    : S extends "boolean"
      ? boolean
      : S extends "nothing"
        ? void
        : S extends readonly string[]
          ? S[number]
          : S extends { readonly orNull: infer Inner }
            ? Matching<Inner> | null
            : S extends { readonly list: infer Entry }
              ? Matching<Entry>[]
              : S extends { readonly oneOf: readonly (infer Each)[] }
                ? Matching<Each>
                : S extends { readonly fields: infer Fields }
                  ? MatchingFields<Fields>
                  : never;
interface Optional {
  readonly optional: unknown;
}
type MatchingFields<Fields> = {
  [Name in keyof Fields as Fields[Name] extends Optional ? never : Name]: Matching<Fields[Name]>;
} & {
  [Name in keyof Fields as Fields[Name] extends Optional ? Name : never]?: Fields[Name] extends {
    readonly optional: infer Inner;
  }
    ? Matching<Inner>
    : never;
};

const isWithin = (size: number, { min = -Infinity, max = Infinity }: NumberRule) =>
  size >= min && size <= max;

function matchesText(rule: TextRule, value: string): boolean {
  const text = rule.trimmed === "later" ? value.trim() : value;
  return (
    isWithin(text.length, rule) &&
    (rule.trimmed !== "already" || text === text.trim()) &&
    (rule.pattern === undefined || rule.pattern.test(text))
  );
}

export function matches(shape: Shape, value: unknown): boolean {
  if (shape === "nothing") return value === undefined;
  if (shape === "number") return Number.isFinite(value);
  if (typeof shape === "string") return typeof value === shape;
  if ("text" in shape) return typeof value === "string" && matchesText(shape.text, value);
  if ("number" in shape)
    return (
      typeof value === "number" &&
      (shape.number.whole ? Number.isSafeInteger(value) : Number.isFinite(value)) &&
      isWithin(value, shape.number)
    );
  if ("orNull" in shape) return value === null || matches(shape.orNull, value);
  if ("list" in shape)
    return (
      Array.isArray(value) &&
      isWithin(value.length, shape) &&
      value.every((entry) => matches(shape.list, entry))
    );
  if ("oneOf" in shape) return shape.oneOf.some((one) => matches(one, value));
  if ("fields" in shape) {
    if (typeof value !== "object" || value === null) return false;
    const found = new Map<string, unknown>(Object.entries(value));
    return Object.entries(shape.fields).every(([name, field]) => {
      const given = found.get(name);
      if (typeof field === "object" && "optional" in field)
        return given === undefined || matches(field.optional, given);
      return matches(field, given);
    });
  }
  return typeof value === "string" && shape.includes(value);
}

export const is =
  <const S extends Shape>(shape: S) =>
  (value: unknown): value is Matching<S> =>
    matches(shape, value);
