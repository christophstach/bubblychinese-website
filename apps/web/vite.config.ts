import solidPlugin from "@solidjs/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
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
        serverRenderSetup: "./src/server-render-setup.tsx",
      },
      ssr: true,
    }),
    tailwindcss(),
    nitro({
      serverEntry: false,
      preset: "cloudflare-module",
    }),
  ],
});
