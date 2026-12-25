import solidPlugin from "@solidjs/vite-plugin";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import { defineConfig } from "vite";
import { prerender } from "./prerender.ts";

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
    prerender(),
  ],
  environments: {
    ssr: {
      // Workspace packages are TypeScript sources, which Node can't load by itself.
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
