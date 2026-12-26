// Oxlint JS plugin: default-stack rules that no built-in rule covers.
const propertyName = (node) =>
  node.computed ? node.property.value : node.property.name;

const noRawD1 = {
  create: (context) => ({
    CallExpression(node) {
      const { callee } = node;
      if (callee.type === "MemberExpression" && propertyName(callee) === "prepare") {
        context.report({ node, message: "No raw D1 SQL. Use the Drizzle query builder." });
      }
    },
  }),
};

const noTypedSql = {
  create: (context) => ({
    TaggedTemplateExpression(node) {
      const isSql = node.tag.type === "Identifier" && node.tag.name === "sql";
      if (isSql && (node.typeArguments ?? node.typeParameters)) {
        context.report({
          node,
          message: "sql<T> is an unchecked claim. Decode with .mapWith() or effect/Schema.",
        });
      }
    },
  }),
};

export default {
  meta: { name: "stack" },
  rules: { "no-raw-d1": noRawD1, "no-typed-sql": noTypedSql },
};
