import type { StartServerRenderSetup } from "@solidjs/vite-plugin";
import { RouterProvider } from "@tanstack/solid-router";
import { createAppRouter } from "./router";

const serverRenderSetup: StartServerRenderSetup = async (event) => {
  const requestUrl = new URL(event.request.url);
  const url = `${requestUrl.pathname}${requestUrl.search}${requestUrl.hash}`;
  const router = createAppRouter({ url });
  await router.load();
  return () => <RouterProvider router={router} />;
};

export default serverRenderSetup;
