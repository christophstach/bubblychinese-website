import type { StartServerRenderSetup } from "@solidjs/vite-plugin";
import { RouterProvider } from "@tanstack/solid-router";
import { createAppRouter } from "../router";

const serverRenderSetup: StartServerRenderSetup = async (event) => {
  const requestUrl = new URL(event.request.url);
  const url = `${requestUrl.pathname}${requestUrl.search}${requestUrl.hash}`;
  const router = createAppRouter({ url });
  await router.load();

  const hasNotFound = router.state.matches.some((match) => {
    const candidate = match as {
      status?: string;
      _notFound?: boolean;
      globalNotFound?: boolean;
    };
    return (
      candidate.status === "notFound" ||
      Boolean(candidate._notFound) ||
      Boolean(candidate.globalNotFound)
    );
  });

  if (hasNotFound) {
    event.response.status = 404;
  }

  return () => <RouterProvider router={router} />;
};

export default serverRenderSetup;
