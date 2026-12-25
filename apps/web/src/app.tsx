import { RouterProvider } from "@tanstack/solid-router";
import { runWithOwner, untrack } from "solid-js";
import { SiteOriginProvider } from "./lib/site-origin";
import { createAppRouter, type AppRouter } from "./router";

interface AppProps {
  router?: AppRouter | undefined;
  origin?: string | null | undefined;
}

let shared: AppRouter | undefined;
// Made with the first page and kept for the whole visit, so no component may own it.
function browserRouter(): AppRouter {
  // On the server, every visitor would share its history.
  if (globalThis.window === undefined) throw new Error("The server has to pass a router");
  shared ??= untrack(() => runWithOwner(null, () => createAppRouter()));
  return shared;
}

export default function App(props: AppProps) {
  // The server hands over a new one for each request.
  const router = props.router ?? browserRouter();
  const origin = props.origin ?? (typeof window !== "undefined" ? window.location.origin : null);

  return (
    <SiteOriginProvider origin={origin}>
      <RouterProvider router={router} />
    </SiteOriginProvider>
  );
}
