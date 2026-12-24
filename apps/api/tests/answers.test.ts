import { AcademyApi } from "@bubblychinese/contracts";
import { matches, type Shape } from "@bubblychinese/contracts/shape";
import { Schema, SchemaAST } from "effect";
import { expect, test } from "vitest";

// Anything the browser can't check yet stops here instead of passing unchecked.
function shapeOf(ast: SchemaAST.AST): Shape {
  if (SchemaAST.isString(ast)) return "string";
  if (SchemaAST.isNumber(ast)) return "number";
  if (SchemaAST.isBoolean(ast)) return "boolean";
  if (SchemaAST.isVoid(ast)) return "nothing";
  if (SchemaAST.isLiteral(ast) && typeof ast.literal === "string") return [ast.literal];
  if (SchemaAST.isUnion(ast)) {
    const others = ast.types.filter((type) => !SchemaAST.isNull(type));
    const [only] = others;
    const inner =
      others.length === 1 && only
        ? shapeOf(only)
        : others.map((type) => {
            if (SchemaAST.isLiteral(type) && typeof type.literal === "string") return type.literal;
            throw new Error("Only words can be alternatives");
          });
    return others.length < ast.types.length ? { orNull: inner } : inner;
  }
  if (SchemaAST.isArrays(ast) && ast.elements.length === 0 && ast.rest.length === 1) {
    const [entry] = ast.rest;
    if (entry) return { list: shapeOf(entry) };
  }
  if (SchemaAST.isObjects(ast) && ast.indexSignatures.length === 0)
    return {
      fields: Object.fromEntries(
        ast.propertySignatures.map(({ name, type }) => {
          if (SchemaAST.isOptional(type)) throw new Error("A field can't be optional");
          return [String(name), shapeOf(type)];
        }),
      ),
    };
  throw new Error("The browser has no check for this kind of answer");
}

interface Endpoint {
  method: string;
  path: string;
  success: ReadonlySet<Schema.Top>;
}
const groups: { endpoints: Record<string, Endpoint> }[] = Object.values(AcademyApi.groups);
const shapes = groups
  .flatMap(({ endpoints }) => Object.values(endpoints))
  .map(({ method, path, success }): [string, Shape] => {
    const [answer, ...others] = success;
    if (!answer || others.length > 0) throw new Error(path + " needs exactly one answer");
    return [method + " " + path, shapeOf(Schema.toType(answer).ast)];
  });

// Each site loads only what it can ask for.
const isGuest = (route: string) => route.includes(" /api/v1/guest/");
const isAdmin = (route: string) => route.includes(" /api/v1/admin/");
const PARTS: Record<string, (route: string) => boolean> = {
  guest: isGuest,
  portal: (route) => !isGuest(route) && !isAdmin(route),
  admin: isAdmin,
};

// Objects that occur more than once get a name, which keeps the file a third of the size.
function write(entries: [string, Shape][]): string {
  const seen = new Map<string, number>();
  const count = (shape: Shape): void => {
    if (typeof shape === "string") return;
    if ("orNull" in shape) count(shape.orNull);
    else if ("list" in shape) count(shape.list);
    else if ("fields" in shape) {
      const key = JSON.stringify(shape);
      const times = (seen.get(key) ?? 0) + 1;
      seen.set(key, times);
      if (times === 1) for (const field of Object.values(shape.fields)) count(field);
    }
  };
  for (const [, shape] of entries) count(shape);
  const names = new Map<string, string>();
  const declared: string[] = [];
  const print = (shape: Shape): string => {
    if (typeof shape === "string") return JSON.stringify(shape);
    if ("orNull" in shape) return `{ orNull: ${print(shape.orNull)} }`;
    if ("list" in shape) return `{ list: ${print(shape.list)} }`;
    if (!("fields" in shape)) return JSON.stringify(shape);
    const key = JSON.stringify(shape);
    const known = names.get(key);
    if (known !== undefined) return known;
    const fields = Object.entries(shape.fields).map(([name, field]) => `${name}: ${print(field)}`);
    const text = `{ fields: { ${fields.join(", ")} } }`;
    if (seen.get(key) === 1) return text;
    const name = "shape" + String(names.size + 1);
    names.set(key, name);
    declared.push(`const ${name} = ${text} as const;`);
    return name;
  };
  const routes = entries.map(([route, shape]) => `  ${JSON.stringify(route)}: ${print(shape)},`);
  return [
    "// Generated from the contracts by apps/api/tests/answers.test.ts. Don't edit it. Run",
    "// pnpm --filter @bubblychinese/api exec vitest run tests/answers.test.ts -u",
    'import type { Route } from "../routes";',
    'import type { Shape } from "../shape";',
    "",
    ...declared,
    "",
    "export const answers = {",
    ...routes,
    "} as const satisfies Partial<Record<Route, Shape>>;",
    "",
  ].join("\n");
}

test.each(Object.entries(PARTS))(
  "the shapes for %s are those of the contracts",
  async (name, isIn) => {
    const entries = shapes.filter(([route]) => isIn(route));
    expect(entries.length).toBeGreaterThan(0);
    await expect(write(entries)).toMatchFileSnapshot(
      `../../../packages/contracts/src/answers/${name}.gen.ts`,
    );
  },
);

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
