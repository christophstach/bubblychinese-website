import { RouterProvider } from "@tanstack/solid-router";
import { createAppRouter, type AppRouter } from "./router";

export interface AppProps {
  router?: AppRouter;
}

export default function App(props: AppProps) {
  const router = props.router ?? createAppRouter();
  return <RouterProvider router={router} />;
}
