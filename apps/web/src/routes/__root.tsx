import { createRootRoute, Outlet } from "@tanstack/solid-router";
import "../styles/app.css";

export const Route = createRootRoute({
  component: RootLayout,
});

function RootLayout() {
  return (
    <main>
      <Outlet />
    </main>
  );
}
