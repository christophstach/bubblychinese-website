import { defineConfig } from "vite";
export default defineConfig({
  ssr: { noExternal: true },
  build: { ssr: "src/index.ts", rolldownOptions: { external: [/^node:/u, /^cloudflare:/u] } },
});
