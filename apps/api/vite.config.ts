import { defineConfig } from "vitest/config";
export default defineConfig({
  // Each test gets a migrated D1 database of its own on workerd.
  test: { testTimeout: 30_000 },
  ssr: { noExternal: true },
  build: {
    ssr: "src/worker.ts",
    rolldownOptions: {
      external: [/^node:/u, /^cloudflare:/u],
      // Shared chunks add exports to the entry, and workerd accepts only handlers there.
      output: { codeSplitting: false, entryFileNames: "index.js" },
    },
  },
});
