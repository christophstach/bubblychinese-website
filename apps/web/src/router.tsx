import { createMemoryHistory, createRouter } from "@tanstack/solid-router";
import { routeTree } from "./routeTree.gen";

export function createAppRouter(options?: { url?: string; nonce?: string | undefined }) {
  const history = options?.url
    ? createMemoryHistory({
        initialEntries: [options.url],
      })
    : undefined;

  return createRouter({
    routeTree,
    ...(history ? { history } : {}),
    // The scroll script the router adds to the page is blocked without this.
    ...(options?.nonce ? { ssr: { nonce: options.nonce } } : {}),
    defaultPreload: "intent",
    scrollRestoration: true,
    // Without this, a private booking link would be kept with the scroll positions.
    // oxlint-disable-next-line eslint/no-underscore-dangle -- the name the router gives it
    getScrollRestorationKey: ({ pathname, state }) => state.__TSR_key ?? pathname,
  });
}

export type AppRouter = ReturnType<typeof createAppRouter>;

declare module "@tanstack/solid-router" {
  interface Register {
    router: AppRouter;
  }
}
