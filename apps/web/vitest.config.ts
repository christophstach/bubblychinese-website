import solidPlugin from "@solidjs/vite-plugin";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import { defineConfig } from "vitest/config";
import { idProbe } from "./tests/idProbePlugin.ts";

const SOLID_INLINE_DEPS = [
  /solid-js/u,
  /@solidjs[+/]web/u,
  /@solidjs[+/]testing-library/u,
  /@tanstack[+/]solid-router/u,
  /@bubblychinese[+/]ui/u,
  /@bubblychinese[+/]portal-ui/u,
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
          exclude: ["tests/**/*.dom.test.tsx", "tests/**/*.hydrate.test.tsx"],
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
      {
        // Splits routes like the real build, because that changes the IDs.
        plugins: [
          tanstackRouter({
            target: "solid",
            autoCodeSplitting: true,
            enableRouteGeneration: false,
          }),
          // The plugin leaves hydration code out of test builds unless asked.
          idProbe(),
          solidPlugin({ ssr: true, solid: { hydratable: true } }),
        ],
        test: {
          name: "hydrate",
          // Starting the site takes seconds on a busy machine.
          testTimeout: 30_000,
          environment: "jsdom",
          include: ["tests/**/*.hydrate.test.tsx"],
          globalSetup: ["./tests/serve.ts"],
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
