import { RouterProvider } from "@tanstack/solid-router";
import { createAppRouter, type AppRouter } from "./router";

const clientRouter = typeof window !== "undefined" ? createAppRouter() : undefined;

export default function App(props: { router?: AppRouter | undefined }) {
  const router = props.router ?? clientRouter ?? createAppRouter();
  return <RouterProvider router={router} />;
}
