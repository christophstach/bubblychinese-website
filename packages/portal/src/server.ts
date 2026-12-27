import type { Portal } from "@bubblychinese/contracts";
import { forward, isFetcher, privateResponse } from "@bubblychinese/site-api";

type SiteEnv = Readonly<Record<string, unknown>>;
interface PageEvent {
  request: Request;
  nonce?: string | undefined;
}

async function workerEnv(): Promise<SiteEnv> {
  try {
    return (await import("cloudflare:workers")).env;
  } catch {
    return {};
  }
}

const createNonce = () => btoa(String.fromCodePoint(...crypto.getRandomValues(new Uint8Array(16))));

function secured(response: Response, url: URL, nonce: string): Response {
  const result = privateResponse(response);
  const https = url.protocol === "https:";
  result.headers.set(
    "permissions-policy",
    "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
  );
  if (https) result.headers.set("strict-transport-security", "max-age=31536000; includeSubDomains");
  if (result.headers.get("content-type")?.includes("text/html"))
    result.headers.set(
      "content-security-policy",
      [
        "default-src 'self'",
        `script-src 'self' 'nonce-${nonce}'`,
        "style-src 'self' 'unsafe-inline'",
        "img-src 'self' data:",
        "font-src 'self'",
        "connect-src 'self'",
        "frame-src 'none'",
        "frame-ancestors 'none'",
        "base-uri 'none'",
        "form-action 'self'",
        "object-src 'none'",
        ...(https ? ["upgrade-insecure-requests"] : []),
      ].join("; "),
    );
  return result;
}

const redirect = (status: 303 | 308, location: string) =>
  new Response(null, { status, headers: { location } });

// Serves a portal site. Every response is private and out of search engines.
export function portalMiddleware(portal: Portal, readEnv: () => Promise<SiteEnv> = workerEnv) {
  const respond = async (event: PageEvent, url: URL, next: () => Promise<Response>) => {
    if (url.pathname.startsWith("/api/")) {
      const env = await readEnv();
      return isFetcher(env.API) && typeof env.SITE_URL === "string"
        ? forward(event.request, portal, env.SITE_URL, env.API)
        : new Response(null, { status: 503 });
    }
    // A form sent before scripts loaded. Its contents are dropped, never put in an address.
    if (event.request.method !== "GET" && event.request.method !== "HEAD")
      return redirect(303, url.pathname);
    if (url.pathname === "/robots.txt")
      return new Response("User-agent: *\nDisallow: /\n", {
        headers: { "content-type": "text/plain; charset=utf-8" },
      });
    // Collapses leading slashes too, so this can never point to another host.
    const path = "/" + url.pathname.replaceAll(/^\/+|\/+$/gu, "");
    return path === url.pathname ? next() : redirect(308, path + url.search);
  };
  return async (event: PageEvent, next: () => Promise<Response>): Promise<Response> => {
    const nonce = createNonce();
    event.nonce = nonce;
    const url = new URL(event.request.url);
    return secured(await respond(event, url, next), url, nonce);
  };
}
