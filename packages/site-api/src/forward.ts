import type { Site } from "@bubblychinese/contracts";
import { readBody, refusal } from "./body";
import { privateResponse } from "./headers";
interface Fetcher {
  fetch(request: Request): Promise<Response>;
}
export function isFetcher(value: unknown): value is Fetcher {
  return (
    typeof value === "object" &&
    value !== null &&
    "fetch" in value &&
    typeof value.fetch === "function"
  );
}
export function permitted(request: Request, site: Site, origin: string): boolean {
  const url = new URL(request.url);
  const host = request.headers.get("host");
  if (url.origin !== origin || (host !== null && host !== url.host)) return false;
  const path = url.pathname;
  if (
    request.method !== "GET" &&
    request.method !== "HEAD" &&
    path !== "/api/auth/callback/google" &&
    request.headers.get("origin") !== origin
  )
    return false;
  if (site === "public") return path.startsWith("/api/v1/guest/");
  return (
    path.startsWith("/api/auth/") ||
    path === "/api/v1/me" ||
    path.startsWith("/api/v1/invitations/") ||
    path.startsWith(site === "members" ? "/api/v1/member/" : "/api/v1/admin/")
  );
}

function allowedLocation(location: string, request: Request, origin: string): boolean {
  const url = URL.parse(location, request.url);
  return url !== null && !url.username && !url.password && url.origin === origin;
}

export async function forward(
  request: Request,
  site: Site,
  origin: string,
  api: Fetcher,
): Promise<Response> {
  if (!permitted(request, site, origin))
    return privateResponse(new Response(null, { status: 403 }));
  const headers = new Headers({ "x-academy-site": site });
  for (const name of [
    "accept",
    "content-type",
    "idempotency-key",
    "origin",
    "sec-fetch-site",
    "sec-fetch-mode",
    "user-agent",
  ]) {
    const value = request.headers.get(name);
    if (value !== null) headers.set(name, value);
  }
  const source = request.headers.get("cf-connecting-ip");
  if (source !== null) headers.set("x-academy-source", source);
  if (site !== "public") {
    const cookies = request.headers
      .get("cookie")
      ?.split(";")
      .map((part) => part.trim())
      .filter((part) => part.startsWith("__Host-" + site + "."))
      .join("; ");
    if (cookies) headers.set("cookie", cookies);
  }
  try {
    // Read completely first. The API may answer without reading it, and Cloudflare reports an error
    // if the rest is only read after the answer.
    const body = await readBody(request, site);
    if (body === "too-large") return refusal(request, "Validation");
    const response = await api.fetch(
      new Request(request.url, { method: request.method, headers, body, redirect: "manual" }),
    );
    const location = response.headers.get("location");
    if (location !== null && !allowedLocation(location, request, origin))
      return privateResponse(new Response(null, { status: 403 }));
    return privateResponse(response);
  } catch {
    return privateResponse(new Response(null, { status: 503 }));
  }
}
