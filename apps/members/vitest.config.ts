import solidPlugin from "@solidjs/vite-plugin";
import { defineConfig } from "vitest/config";

const SOLID_INLINE_DEPS = [
  /solid-js/u,
  /@solidjs[+/]web/u,
  /@solidjs[+/]testing-library/u,
  /@tanstack[+/]solid-router/u,
  /@bubblychinese[+/](?:portal-)?ui/u,
];

export default defineConfig({
  test: {
    projects: [
      {
        plugins: [solidPlugin({ ssr: true })],
        test: {
          name: "ssr",
          environment: "node",
          include: ["tests/**/*.test.{ts,tsx}"],
          exclude: ["tests/**/*.dom.test.tsx"],
          server: {
            deps: {
              inline: SOLID_INLINE_DEPS,
            },
          },
        },
      },
      {
        plugins: [solidPlugin({ ssr: false })],
        test: {
          name: "dom",
          environment: "jsdom",
          include: ["tests/**/*.dom.test.tsx"],
          setupFiles: ["./tests/setup-dom.ts"],
          server: {
            deps: {
              inline: SOLID_INLINE_DEPS,
            },
          },
        },
      },
    ],
  },
});
