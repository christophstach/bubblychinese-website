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
  });
}

export type AppRouter = ReturnType<typeof createAppRouter>;

declare module "@tanstack/solid-router" {
  interface Register {
    router: AppRouter;
  }
}
