import solidPlugin from "@solidjs/vite-plugin";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [
    tanstackRouter({
      target: "solid",
      autoCodeSplitting: true,
    }),
    solidPlugin({
      start: {
        document: "./src/document.tsx",
        middleware: "./src/server/middleware.ts",
        serverRenderSetup: "./src/server/render-setup.tsx",
      },
      ssr: true,
    }),
  ],
  environments: {
    ssr: {
      // Shared packages are TypeScript source, which Node cannot load by itself.
      resolve: { noExternal: [/^@bubblychinese\//u] },
      build: {
        rolldownOptions: {
          external: [/^cloudflare:/u],
        },
      },
    },
  },
  build: {
    assetsInlineLimit: 0,
  },
});
