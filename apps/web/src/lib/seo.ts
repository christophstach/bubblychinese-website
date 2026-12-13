import { useHead } from "@solidjs/web";
import { buildPageSeoHeadTags, type PageSeoOptions } from "./seo-meta";
import { useSiteOrigin } from "./site-origin";

export { createBreadcrumbJsonLd } from "./seo-meta";

export function usePageSeo(options: PageSeoOptions): void {
  const origin = useSiteOrigin();
  useHead(buildPageSeoHeadTags(options, origin));
}
