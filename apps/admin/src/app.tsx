import { followLinks } from "@bubblychinese/portal-ui/navigation";
import { RouterProvider } from "@tanstack/solid-router";
import { onSettled, runWithOwner, untrack } from "solid-js";
import { createAppRouter, type AppRouter } from "./router";

let shared: AppRouter | undefined;
// Made with the first page and kept for the whole visit, so no component may own it.
function browserRouter(): AppRouter {
  // On the server, every visitor would share its history.
  if (globalThis.window === undefined) throw new Error("The server has to pass a router");
  shared ??= untrack(() => runWithOwner(null, () => createAppRouter()));
  return shared;
}

// Runs in the browser only.
function connect(router: AppRouter) {
  let isNew = false;
  const stopLinks = followLinks({
    open: (href) => {
      isNew = true;
      router.history.push(href);
    },
    preload: (path) => {
      void router.preloadRoute({ to: path });
    },
  });
  // Starts at the top of the new page, as after loading it, so that a screen reader reads it.
  const stopFocus = router.subscribe("onResolved", ({ fromLocation, pathChanged }) => {
    if (!fromLocation || !pathChanged) return;
    document.getElementById("main-content")?.focus({ preventScroll: true });
    // The browser itself scrolls when somebody goes back. The router's own way would leave the
    // addresses of private pages in the browser's storage.
    if (isNew) window.scrollTo(0, 0);
    isNew = false;
  });
  return () => {
    stopLinks();
    stopFocus();
  };
}

export default function App(props: { router?: AppRouter | undefined }) {
  // The server hands over a new one for each request.
  const router = props.router ?? browserRouter();
  onSettled(() => connect(router));
  return <RouterProvider router={router} />;
}
