import { createMemoryHistory, createRouter } from "@tanstack/solid-router";
import { routeTree } from "./routeTree.gen";

export function createAppRouter(options?: { url?: string }) {
  const history = options?.url
    ? createMemoryHistory({
        initialEntries: [options.url],
      })
    : undefined;

  return createRouter({
    routeTree,
    ...(history ? { history } : {}),
    defaultPreload: "intent",
    // Another student, order or lesson is another page and starts empty.
    defaultRemountDeps: ({ routeId, params }) => ({ routeId, params }),
  });
}

export type AppRouter = ReturnType<typeof createAppRouter>;

declare module "@tanstack/solid-router" {
  interface Register {
    router: AppRouter;
  }
}
