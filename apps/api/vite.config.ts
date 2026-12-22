import { defineConfig } from "vitest/config";
export default defineConfig({
  // Each test starts its own workerd with a migrated D1 database.
  test: { testTimeout: 30_000 },
  ssr: { noExternal: true },
  build: {
    ssr: "src/index.ts",
    rolldownOptions: {
      external: [/^node:/u, /^cloudflare:/u],
      // Shared chunks add exports to the entry, and workerd accepts only handlers there.
      output: { codeSplitting: false },
    },
  },
});
