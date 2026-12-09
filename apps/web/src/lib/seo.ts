import { useHead } from "@solidjs/web";
import { buildPageSeoHeadTags, type PageSeoOptions } from "./seo-meta";

export {
  buildPageSeoHeadTags,
  createBreadcrumbJsonLd,
  inferImageMimeType,
  resolveOgImageUrl,
  type BreadcrumbItem,
  type PageSeoOptions,
} from "./seo-meta";

export function usePageSeo(options: PageSeoOptions): void {
  useHead(buildPageSeoHeadTags(options));
}
