import solidPlugin from "@solidjs/vite-plugin";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import { nitro } from "nitro/vite";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [
    tanstackRouter({
      target: "solid",
      autoCodeSplitting: true,
    }),
    solidPlugin({
      start: {
        document: "./src/Document.tsx",
        middleware: "./src/middleware.ts",
        serverRenderSetup: "./src/server-render-setup.tsx",
      },
      ssr: true,
    }),
    nitro({
      serverEntry: false,
      preset: "cloudflare-module",
    }),
  ],
});
