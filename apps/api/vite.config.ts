import { defaultExclude, defineConfig } from "vitest/config";
export default defineConfig(({ mode }) => ({
  test: {
    testTimeout: 30_000,
    // D1 servers end with their test file. Other runs can share slow-loading modules.
    isolate: mode === "workerd",
    exclude:
      mode === "workerd"
        ? [...defaultExclude, "tests/**/*.unit.test.ts", "tests/weekly.exhaustive.test.ts"]
        : defaultExclude,
  },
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
