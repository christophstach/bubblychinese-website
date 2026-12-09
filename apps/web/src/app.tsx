import { RouterProvider } from "@tanstack/solid-router";
import { createAppRouter, type AppRouter } from "./router";

export interface AppProps {
  router?: AppRouter;
}

const clientRouter = typeof window !== "undefined" ? createAppRouter() : undefined;

export default function App(props: AppProps) {
  const router = props.router ?? clientRouter ?? createAppRouter();
  return <RouterProvider router={router} />;
}
