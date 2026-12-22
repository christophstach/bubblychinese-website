import type { StartServerRenderSetup } from "@solidjs/vite-plugin";
import App from "../app";
import { createAppRouter } from "../router";

const serverRenderSetup: StartServerRenderSetup = async (event) => {
  const requestUrl = new URL(event.request.url);
  const url = `${requestUrl.pathname}${requestUrl.search}${requestUrl.hash}`;
  const nonce = typeof event.nonce === "string" ? event.nonce : undefined;
  const router = createAppRouter({ url, nonce });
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

  return () => <App router={router} origin={requestUrl.origin} />;
};

export default serverRenderSetup;
