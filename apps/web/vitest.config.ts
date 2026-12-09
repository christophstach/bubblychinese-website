import solidPlugin from "@solidjs/vite-plugin";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [solidPlugin({ ssr: true })],
  test: {
    environment: "node",
    server: {
      deps: {
        inline: [
          /solid-js/u,
          /@solidjs[+/]web/u,
          /@tanstack[+/]solid-router/u,
          /@bubblychinese[+/]ui/u,
        ],
      },
    },
  },
});
