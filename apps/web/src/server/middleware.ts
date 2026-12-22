import { forward, isFetcher, privateResponse } from "@bubblychinese/site-api";
import type { StartMiddleware } from "@solidjs/vite-plugin";
import {
  applySecurityAndCacheHeaders,
  buildLegacyRouteRedirect,
  buildRobotsTxtResponse,
  buildSitemapXmlResponse,
  buildTrailingSlashRedirect,
  createCspNonce,
  readRuntimeEnv,
} from "./http";

const middleware: StartMiddleware = async (event, next) => {
  const url = new URL(event.request.url);
  const method = event.request.method.toUpperCase();
  const env = await readRuntimeEnv();

  if (url.pathname.startsWith("/api/")) {
    const response =
      isFetcher(env.API) && typeof env.SITE_URL === "string"
        ? await forward(event.request, "public", env.SITE_URL, env.API)
        : new Response(null, { status: 503 });
    return privateResponse(applySecurityAndCacheHeaders(response, method, url, env));
  }
  if (method === "GET" || method === "HEAD") {
    const legacyRedirect = buildLegacyRouteRedirect(url);
    if (legacyRedirect) {
      return applySecurityAndCacheHeaders(legacyRedirect, method, url, env);
    }

    const redirectResponse = buildTrailingSlashRedirect(url);
    if (redirectResponse) {
      return applySecurityAndCacheHeaders(redirectResponse, method, url, env);
    }

    if (url.pathname === "/robots.txt") {
      return applySecurityAndCacheHeaders(buildRobotsTxtResponse(url, env), method, url, env);
    }

    if (url.pathname === "/sitemap.xml") {
      return applySecurityAndCacheHeaders(buildSitemapXmlResponse(url, env), method, url, env);
    }
  }

  const cspNonce = createCspNonce();
  event.nonce = cspNonce;

  const response = await next();
  return applySecurityAndCacheHeaders(response, method, url, env, cspNonce);
};

export default middleware;
