import { defineConfig } from "vitest/config";
export default defineConfig(({ mode }) => ({
  // Each test gets a migrated database of its own. The mode "workerd" uses the real D1, whose
  // servers end with their test file. Otherwise the files share their modules, which load slowly.
  test: { testTimeout: 30_000, isolate: mode === "workerd" },
  ssr: { noExternal: true },
  build: {
    ssr: "src/worker.ts",
    rolldownOptions: {
      external: [/^node:/u, /^cloudflare:/u],
      // Shared chunks add exports to the entry, and workerd accepts only handlers there.
      output: { codeSplitting: false, entryFileNames: "index.js" },
    },
  },
}));
