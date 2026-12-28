import { readFile, glob } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import {
  AcademyApi,
  Changes,
  MeSchema,
  NavigationGroup,
  type Change,
} from "@bubblychinese/contracts";
import { matches, type Shape } from "@bubblychinese/contracts/shape";
import { Context, Option, Schema, SchemaAST } from "effect";
import { HttpApiSchema } from "effect/http-api";
import { expect, test } from "vitest";
import { AUTH_ROUTES } from "../src/authRoutes";

const Bounds = Schema.Struct({ minimum: Schema.Number, maximum: Schema.Number });
const known = Schema.decodeUnknownOption(
  Schema.Struct({ id: Schema.String, payload: Schema.Unknown }),
);
const strict = { onExcessProperty: "error" } as const;
const minOf = Schema.decodeUnknownSync(Schema.Struct({ minLength: Schema.Number }), strict);
const maxOf = Schema.decodeUnknownSync(Schema.Struct({ maxLength: Schema.Number }), strict);
const boundsOf = Schema.decodeUnknownSync(Bounds, strict);
const patternOf = Schema.decodeUnknownSync(
  Schema.Struct({ source: Schema.String, flags: Schema.String }),
  strict,
);

interface Rules {
  min?: number;
  max?: number;
  pattern?: RegExp;
  trimmed?: "already" | "later";
  whole?: true;
}
const filtersOf = (check: SchemaAST.Check<never>): SchemaAST.Filter<never>[] =>
  "checks" in check ? check.checks.flatMap((each) => filtersOf(each)) : [check];
function rulesOf(ast: SchemaAST.AST): Rules {
  const rules: Rules = {};
  for (const { annotations } of (ast.checks ?? []).flatMap((check) => filtersOf(check))) {
    if (annotations?.["onlyInApi"] === true) continue;
    const { id, payload } = Option.getOrThrowWith(
      known(annotations?.representation),
      () => new Error("The browser has no check for this rule. Mark it with onlyInApi"),
    );
    switch (id.replace("effect/schema/", "")) {
      case "isMinLength":
        rules.min = Math.max(rules.min ?? 0, minOf(payload).minLength);
        break;
      case "isMaxLength":
        rules.max = Math.min(rules.max ?? Infinity, maxOf(payload).maxLength);
        break;
      case "isBetween": {
        if (rules.min !== undefined) throw new Error("A number can have only one range");
        const { minimum, maximum } = boundsOf(payload);
        Object.assign(rules, { min: minimum, max: maximum });
        break;
      }
      case "isPattern": {
        if (rules.pattern) throw new Error("A text can have only one pattern");
        const { source, flags } = patternOf(payload);
        rules.pattern = new RegExp(source, flags);
        break;
      }
      case "isTrimmed":
        rules.trimmed = "already";
        break;
      case "isInt":
        rules.whole = true;
        break;
      // Every number has to be.
      case "isFinite":
        break;
      default:
        throw new Error("The browser has no check for the rule " + id);
    }
  }
  return rules;
}
const isPlain = (rules: Rules) => Object.keys(rules).length === 0;

const isEncodedLike = (ast: SchemaAST.AST, schema: Schema.Top) =>
  ast.encoding?.length === 1 &&
  ast.encoding[0].transformation === schema.ast.encoding?.[0].transformation;
// Whether JSON holds the same value as the code. Numbers have a second form for infinity there,
// which no check lets through.
function isSameInJson(ast: SchemaAST.AST): boolean {
  // The API writes who is signed in as it is, and only looks for unknown fields when it reads that.
  if (ast.encoding === undefined || isEncodedLike(ast, MeSchema)) return true;
  if (!SchemaAST.isNumber(ast)) return false;
  const encoded = SchemaAST.toEncoded(ast);
  return [encoded, ...(SchemaAST.isUnion(encoded) ? encoded.types : [])].some((one) =>
    SchemaAST.isNumber(one),
  );
}

// Anything the browser can't check yet stops here instead of passing unchecked.
function shapeOf(ast: SchemaAST.AST): Shape {
  const trims = isEncodedLike(ast, Schema.Trim);
  if (!trims && !isSameInJson(ast)) throw new Error("The browser doesn't encode values");
  const rules = rulesOf(ast);
  if (SchemaAST.isString(ast)) {
    const text = trims ? { ...rules, trimmed: "later" as const } : rules;
    return isPlain(text) ? "string" : { text };
  }
  if (SchemaAST.isNumber(ast)) return isPlain(rules) ? "number" : { number: rules };
  if (SchemaAST.isArrays(ast) && ast.elements.length === 0 && ast.rest.length === 1) {
    const [entry] = ast.rest;
    if (entry) return { list: shapeOf(entry), ...rules };
  }
  if (!isPlain(rules)) throw new Error("The browser has no rules for this kind of value");
  if (SchemaAST.isBoolean(ast)) return "boolean";
  if (SchemaAST.isLiteral(ast) && typeof ast.literal === "string") return [ast.literal];
  if (SchemaAST.isUnion(ast)) {
    const others = ast.types.filter((type) => !SchemaAST.isNull(type));
    const inner = eitherOf(others.map((type) => shapeOf(type)));
    return others.length < ast.types.length ? { orNull: inner } : inner;
  }
  if (SchemaAST.isObjects(ast) && ast.indexSignatures.length === 0)
    return {
      fields: Object.fromEntries(
        ast.propertySignatures.map(({ name, type }) => [
          String(name),
          SchemaAST.isOptional(type) ? { optional: shapeOf(type) } : shapeOf(type),
        ]),
      ),
    };
  throw new Error("The browser has no check for this kind of value");
}
const isWords = (shape: Shape): shape is readonly string[] => Array.isArray(shape);
function eitherOf(shapes: readonly Shape[]): Shape {
  const [only, ...others] = shapes;
  if (only === undefined) throw new Error("Nothing can match");
  if (others.length === 0) return only;
  if (shapes.every((shape) => isWords(shape))) return shapes.flat();
  if (shapes.some((shape) => typeof shape === "string" || !("fields" in shape)))
    throw new Error("Only words or objects can be alternatives");
  return { oneOf: shapes };
}

interface Endpoint {
  method: string;
  path: string;
  params: Schema.Top | undefined;
  query: Schema.Top | undefined;
  headers: Schema.Top | undefined;
  payload: ReadonlyMap<
    string,
    { encoding: { contentType: string }; schemas?: readonly Schema.Top[] }
  >;
  success: ReadonlySet<Schema.Top>;
  error: ReadonlySet<Schema.Top>;
  annotations: Context.Context<never>;
}

function bodyOf({ payload, path }: Endpoint): Shape | undefined {
  const [body, ...others] = payload.values();
  if (!body) return undefined;
  if (others.length > 0 || body.encoding.contentType !== "application/json" || !body.schemas)
    throw new Error(path + " needs a body of JSON");
  return eitherOf(body.schemas.map(({ ast }) => shapeOf(ast)));
}
function keyOf({ headers, path }: Endpoint): Shape | undefined {
  if (!headers) return undefined;
  const shape = shapeOf(Schema.toType(headers).ast);
  const { "idempotency-key": key, ...others } =
    typeof shape === "object" && "fields" in shape ? shape.fields : {};
  if (!key || (typeof key === "object" && "optional" in key) || Object.keys(others).length > 0)
    throw new Error(path + " may only ask for a key");
  return key;
}

const answerOf = ({ ast }: Schema.Top): Shape =>
  HttpApiSchema.isNoContent(ast) ? "nothing" : shapeOf(ast);

interface Described {
  route: string;
  input: Shape;
  output: Shape;
  failure: Shape;
  changes: Change | null;
}
// The client writes these into the address as text.
const written = (schema: Schema.Top | undefined) => schema && shapeOf(Schema.toType(schema).ast);
function describe(endpoint: Endpoint): Described {
  const { method, path, params, query, success, error, annotations } = endpoint;
  const [answer, ...others] = success;
  if (!answer || others.length > 0) throw new Error(path + " needs exactly one answer");
  const parts = {
    params: written(params),
    query: written(query),
    body: bodyOf(endpoint),
    key: keyOf(endpoint),
  };
  const fields: Record<string, Shape> = {};
  for (const [name, shape] of Object.entries(parts)) if (shape) fields[name] = shape;
  const failures = [...error].map((schema) => answerOf(schema));
  return {
    route: method + " " + path,
    input: { fields },
    output: answerOf(answer),
    failure: failures.every((shape) => shape === "nothing") ? "nothing" : eitherOf(failures),
    changes: Context.get(annotations, Changes),
  };
}
const groups: { endpoints: Record<string, Endpoint> }[] = Object.values(AcademyApi.groups);
const routes = groups
  .flatMap(({ endpoints }) => Object.values(endpoints))
  .map((endpoint) => describe(endpoint));

const SIGN_IN = [
  "GET /api/auth/methods",
  "POST /api/auth/enroll/google",
  "POST /api/auth/enroll/password",
  "POST /api/auth/methods/google",
  "POST /api/auth/methods/password",
  "POST /api/auth/methods/unlink",
  "POST /api/auth/recovery/complete",
  "POST /api/auth/recovery/request",
  "POST /api/auth/sign-in/email",
  "POST /api/auth/sign-in/google",
  "POST /api/auth/sign-out",
];
test("signing in has exactly these routes, and the API opens only them and the way back", () => {
  const declared = routes.map(({ route }) => route).filter((route) => route.includes("/api/auth/"));
  expect(declared.toSorted()).toEqual(SIGN_IN);
  expect([...AUTH_ROUTES].toSorted()).toEqual(["GET /api/auth/callback/google", ...SIGN_IN]);
});

// The browser keeps its answers after a POST without a key, unless Changes says otherwise. Whether
// a new one changes something has to be decided here.
test("every POST without a key says what it changes", () => {
  const keyless = routes.flatMap(({ route, input, changes }) =>
    route.startsWith("POST ") &&
    !(typeof input === "object" && "fields" in input && "key" in input.fields)
      ? [[route, changes] as const]
      : [],
  );
  expect(Object.fromEntries(keyless)).toEqual({
    "POST /api/auth/enroll/google": null,
    "POST /api/auth/enroll/password": "data",
    "POST /api/auth/methods/google": null,
    "POST /api/auth/methods/password": "data",
    "POST /api/auth/methods/unlink": "data",
    "POST /api/auth/recovery/complete": "session",
    "POST /api/auth/recovery/request": null,
    "POST /api/auth/sign-in/email": "session",
    "POST /api/auth/sign-in/google": null,
    "POST /api/auth/sign-out": "session",
    "POST /api/v1/admin/calendar/connect": null,
    "POST /api/v1/admin/introductions": null,
    "POST /api/v1/admin/lessons/:id/rest/plan": null,
    "POST /api/v1/admin/students/:id/lessons/plan": null,
    "POST /api/v1/admin/students/:id/reset-link": null,
    "POST /api/v1/admin/zoom/link": "data",
    "POST /api/v1/admin/zoom/unlink": "data",
    "POST /api/v1/guest/booking": null,
    "POST /api/v1/guest/booking/times": null,
    "POST /api/v1/invitations/exchange": null,
    "POST /api/v1/member/lessons/plan": null,
  });
});

// Each site loads only what it can ask for.
const isGuest = (route: string) => route.includes(" /api/v1/guest/");
const isAdmin = (route: string) => route.includes(" /api/v1/admin/");
const PARTS: Record<string, (route: string) => boolean> = {
  guest: isGuest,
  portal: (route) => !isGuest(route) && !isAdmin(route),
  admin: isAdmin,
};

const isTree = (value: unknown): value is object =>
  typeof value === "object" && value !== null && !(value instanceof RegExp);
const inFull = (value: unknown): string => {
  if (!isTree(value)) return value instanceof RegExp ? String(value) : JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map((entry) => inFull(entry)).join(", ")}]`;
  const fields = Object.entries(value).map(([name, field]) => `${name}: ${inFull(field)}`);
  return fields.length === 0 ? "{}" : `{ ${fields.join(", ")} }`;
};

// What occurs more than once gets a name, which keeps the file small.
function write(entries: Described[]): string {
  const seen = new Map<string, number>();
  const count = (value: unknown): void => {
    if (!isTree(value)) return;
    const key = inFull(value);
    const times = (seen.get(key) ?? 0) + 1;
    seen.set(key, times);
    if (times === 1) for (const part of Object.values(value)) count(part);
  };
  for (const { input, output, failure } of entries) {
    count(input);
    count(output);
    count(failure);
  }
  const names = new Map<string, string>();
  const declared: string[] = [];
  const print = (value: unknown): string => {
    if (!isTree(value)) return inFull(value);
    const key = inFull(value);
    const name = names.get(key);
    if (name !== undefined) return name;
    const parts = Array.isArray(value)
      ? value.map((entry) => print(entry))
      : Object.entries(value).map(([part, field]) => `${part}: ${print(field)}`);
    const [open, close] = Array.isArray(value) ? ["[", "]"] : ["{ ", " }"];
    const text = parts.length === 0 ? key : open + parts.join(", ") + close;
    if (seen.get(key) === 1 || key.length < 40) return text;
    const fresh = "shape" + String(names.size + 1);
    names.set(key, fresh);
    declared.push(`const ${fresh} = ${text} as const;`);
    return fresh;
  };
  const checks = entries.map(({ route, input, output, failure, changes }) =>
    [
      `  ${JSON.stringify(route)}: {`,
      `    input: is(${print(input)}),`,
      `    output: is(${print(output)}),`,
      `    failure: is(${print(failure)}),`,
      ...(changes === null ? [] : [`    changes: ${JSON.stringify(changes)},`]),
      "  },",
    ].join("\n"),
  );
  return [
    "// Generated from the contracts by apps/api/tests/answers.test.ts. Don't edit it. Run",
    "// pnpm --filter @bubblychinese/api exec vitest run tests/answers.test.ts -u",
    'import type { Checks, Route } from "../routes";',
    'import { is } from "../shape";',
    "",
    ...declared,
    "",
    "export const answers = {",
    ...checks,
    "} as const satisfies Partial<Checks<Route>>;",
    "",
  ].join("\n");
}

test.each(Object.entries(PARTS))(
  "the checks for %s are those of the contracts",
  async (name, isIn) => {
    const entries = routes.filter(({ route }) => isIn(route));
    expect(entries.length).toBeGreaterThan(0);
    await expect(write(entries)).toMatchFileSnapshot(
      `../../../packages/contracts/src/answers/${name}.gen.ts`,
    );
  },
);

test.each([
  ["a rule without a check", Schema.String.check(Schema.makeFilter((text) => text !== "x"))],
  ["a value with another encoding", Schema.FiniteFromString],
  ["a field that can be undefined", Schema.Struct({ a: Schema.optional(Schema.String) })],
  ["any key", Schema.Record(Schema.String, Schema.String)],
  ["different alternatives", Schema.Union([Schema.String, Schema.Boolean])],
  ["an unknown value", Schema.Unknown],
  ["a number as a word", Schema.Literal(1)],
  ["a pair", Schema.Tuple([Schema.String, Schema.String])],
])("%s stops the generation", (_, { ast }) => {
  expect(() => shapeOf(ast)).toThrow();
});

// Only createRequest may ask the API, because it checks what is sent and what comes back.
test("no page asks the API past the contracts", async () => {
  const root = fileURLToPath(new URL("../../../", import.meta.url));
  const declared = new Set(routes.map(({ route }) => route));
  const wrong: string[] = [];
  const asked = new Set<string>();
  for await (const file of glob(
    ["apps/{web,admin,members}/src/**/*.{ts,tsx}", "packages/{portal,ui}/src/**/*.{ts,tsx}"],
    { cwd: root, exclude: ["**/server/**", "**/server.ts"] },
  )) {
    const source = await readFile(root + file, "utf8");
    if (/\b(?:fetch|sendBeacon|XMLHttpRequest)\(/u.test(source)) asked.add(file);
    for (const [, literal = ""] of source.matchAll(/["'`]([^"'`\n]*\/api\/[^"'`\n]*)["'`]/gu))
      if (!declared.has(literal) && literal !== "/api/") wrong.push(file + ": " + literal);
  }
  expect(wrong).toEqual([]);
  expect([...asked]).toEqual(["packages/portal/src/client.ts"]);
});

test("the ways back from Google are no routes for code", () => {
  const { googleReturn, calendarReturn } = NavigationGroup.endpoints;
  for (const { method, path } of [googleReturn, calendarReturn])
    expect(routes.map(({ route }) => route)).not.toContain(method + " " + path);
});

test("an answer matches only with every field, and more fields don't matter", () => {
  const shape: Shape = {
    fields: {
      id: "string",
      state: ["open", "paid"],
      at: { orNull: "number" },
      tags: { list: "string" },
    },
  };
  const good = { id: "a", state: "open", at: null, tags: ["x"] };
  expect(matches(shape, { ...good, more: 1 })).toBe(true);
  expect(matches(shape, { ...good, at: 5 })).toBe(true);
  for (const wrong of [
    { id: 1 },
    { state: "other" },
    { at: "5" },
    { at: undefined },
    { tags: [1] },
    { tags: "x" },
  ])
    expect(matches(shape, { ...good, ...wrong })).toBe(false);
  expect(matches(shape, null)).toBe(false);
  expect(matches(shape, [])).toBe(false);
});

test("optional fields, rules and alternatives are checked", () => {
  const optional: Shape = { fields: { name: { optional: "string" } } };
  expect([{}, { name: undefined }, { name: "a" }].every((v) => matches(optional, v))).toBe(true);
  expect(matches(optional, { name: null })).toBe(false);
  expect([undefined].every((v) => matches("nothing", v))).toBe(true);
  expect(matches("nothing", {})).toBe(false);
  expect(matches("number", Number.NaN)).toBe(false);
  const later: Shape = { text: { min: 2, max: 3, pattern: /^a/u, trimmed: "later" } };
  expect(["ab", " abc "].every((v) => matches(later, v))).toBe(true);
  expect(["a ", "abcd", "ba", 12].some((v) => matches(later, v))).toBe(false);
  expect(matches({ text: { trimmed: "already" } }, "a ")).toBe(false);
  const whole: Shape = { number: { whole: true, min: 1, max: 3 } };
  expect([1, 3].every((v) => matches(whole, v))).toBe(true);
  expect([0, 1.5, 4, "1"].some((v) => matches(whole, v))).toBe(false);
  const few: Shape = { list: "string", min: 1, max: 2 };
  expect(matches(few, ["a"])).toBe(true);
  expect([[], ["a", "b", "c"], [1]].some((v) => matches(few, v))).toBe(false);
  const either: Shape = {
    oneOf: [{ fields: { a: ["x"] } }, { fields: { a: ["y"], b: "number" } }],
  };
  expect([{ a: "x" }, { a: "y", b: 1 }].every((v) => matches(either, v))).toBe(true);
  expect([{ a: "y" }, { a: "z" }].some((v) => matches(either, v))).toBe(false);
});
