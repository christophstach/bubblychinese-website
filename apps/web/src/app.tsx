import { RouterProvider } from "@tanstack/solid-router";
import { SiteOriginProvider } from "./lib/site-origin";
import { createAppRouter, type AppRouter } from "./router";

export interface AppProps {
  router?: AppRouter | undefined;
  origin?: string | null | undefined;
}

const clientRouter = typeof window !== "undefined" ? createAppRouter() : undefined;

export default function App(props: AppProps) {
  const router = props.router ?? clientRouter ?? createAppRouter();
  const origin = props.origin ?? (typeof window !== "undefined" ? window.location.origin : null);

  return (
    <SiteOriginProvider origin={origin}>
      <RouterProvider router={router} />
    </SiteOriginProvider>
  );
}
