import type { Site } from "@bubblychinese/contracts";
import { permitted } from "@bubblychinese/site-api";
export class InvalidCaller extends Error {}
export function caller(request: Request, origins: Record<Site, string>): Site {
  const site = request.headers.get("x-academy-site");
  if (
    (site !== "public" && site !== "members" && site !== "admin") ||
    !permitted(request, site, origins[site])
  )
    throw new InvalidCaller();
  return site;
}
