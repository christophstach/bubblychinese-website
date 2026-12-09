import type { StartMiddleware } from "@solidjs/vite-plugin";
import {
  applySecurityAndCacheHeaders,
  buildRobotsTxtResponse,
  buildSitemapXmlResponse,
  buildTrailingSlashRedirect,
  readRuntimeEnv,
  toInquiryRuntimeEnv,
} from "./server/http";
import { handleInquiryRequest } from "./server/inquiry";

const middleware: StartMiddleware = async (event, next) => {
  const url = new URL(event.request.url);
  const method = event.request.method.toUpperCase();
  const env = readRuntimeEnv(event.request);

  if (method === "GET" || method === "HEAD") {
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

  if (url.pathname === "/api/inquiry") {
    const response = await handleInquiryRequest(event.request, {
      env: toInquiryRuntimeEnv(env),
    });
    return applySecurityAndCacheHeaders(response, method, url, env);
  }

  const response = await next();
  return applySecurityAndCacheHeaders(response, method, url, env);
};

export default middleware;
