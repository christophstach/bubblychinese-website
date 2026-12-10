import type { HeadTag } from "@solidjs/web";
import { SITE_META } from "../data/content";
import { ogCoverUrl } from "./assets";
import { getSiteOrigin } from "./env";

export interface PageSeoOptions {
  title: string;
  description: string;
  path: string;
  ogType?: "website" | "article";
  noindex?: boolean;
  ogImage?: string;
  ogImageType?: string;
  ogImageAlt?: string;
  ogImageWidth?: number;
  ogImageHeight?: number;
  jsonLd?: Record<string, unknown> | readonly Record<string, unknown>[];
  jsonLdKey?: string;
}

export interface BreadcrumbItem {
  readonly name: string;
  readonly path: string;
}

export function createBreadcrumbJsonLd(
  origin: string,
  items: readonly BreadcrumbItem[],
): Record<string, unknown> {
  return {
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, index) => {
      const normalized = item.path === "/" ? "/" : `/${item.path.replace(/^\/+/u, "")}`;
      return {
        "@type": "ListItem",
        position: index + 1,
        name: item.name,
        item: `${origin}${normalized}`,
      };
    }),
  };
}

export function resolveOgImageUrl(origin: string, ogImage?: string): string {
  const normalizedOrigin = origin.replace(/\/+$/u, "");
  if (!ogImage) {
    return resolveOgImageUrl(normalizedOrigin, ogCoverUrl);
  }
  if (ogImage.startsWith("http://") || ogImage.startsWith("https://")) {
    return ogImage;
  }
  const normalizedPath = ogImage.startsWith("/") ? ogImage : `/${ogImage}`;
  return `${normalizedOrigin}${normalizedPath}`;
}

export function inferImageMimeType(imageUrl: string): string {
  const cleanUrl = imageUrl.split(/[?#]/u)[0]?.toLowerCase() ?? "";
  if (cleanUrl.endsWith(".png")) {
    return "image/png";
  }
  if (cleanUrl.endsWith(".webp")) {
    return "image/webp";
  }
  return "image/jpeg";
}

export function buildPageSeoHeadTags(options: PageSeoOptions, origin = getSiteOrigin()): HeadTag[] {
  const normalizedOrigin = origin.replace(/\/+$/u, "");
  const normalizedPath = options.path === "/" ? "/" : `/${options.path.replace(/^\/+/u, "")}`;
  const canonicalUrl = `${normalizedOrigin}${normalizedPath}`;
  const ogImageUrl = resolveOgImageUrl(normalizedOrigin, options.ogImage);
  const ogImageType = options.ogImageType ?? inferImageMimeType(ogImageUrl);
  const ogImageAlt =
    options.ogImageAlt ?? "Bubbly Chinese — 1-on-1 Mandarin Chinese coaching with Ines from Taiwan";
  const ogImageWidth = String(options.ogImageWidth ?? 1200);
  const ogImageHeight = String(options.ogImageHeight ?? 630);
  const fullTitle = options.title.includes(SITE_META.name)
    ? options.title
    : `${options.title} | ${SITE_META.name}`;

  const tags: HeadTag[] = [
    { tag: "title", props: { children: fullTitle } },
    {
      tag: "meta",
      props: { name: "description", content: options.description },
      key: "description",
    },
    {
      tag: "meta",
      props: { property: "og:site_name", content: SITE_META.name },
      key: "og:site_name",
    },
    {
      tag: "meta",
      props: { property: "og:locale", content: "en_US" },
      key: "og:locale",
    },
    {
      tag: "meta",
      props: { property: "og:type", content: options.ogType ?? "website" },
      key: "og:type",
    },
    { tag: "meta", props: { property: "og:title", content: fullTitle }, key: "og:title" },
    {
      tag: "meta",
      props: { property: "og:description", content: options.description },
      key: "og:description",
    },
    { tag: "meta", props: { property: "og:image", content: ogImageUrl }, key: "og:image" },
    ...(ogImageUrl.startsWith("https://")
      ? [
          {
            tag: "meta" as const,
            props: { property: "og:image:secure_url", content: ogImageUrl },
            key: "og:image:secure_url",
          },
        ]
      : []),
    {
      tag: "meta",
      props: { property: "og:image:type", content: ogImageType },
      key: "og:image:type",
    },
    {
      tag: "meta",
      props: { property: "og:image:width", content: ogImageWidth },
      key: "og:image:w",
    },
    {
      tag: "meta",
      props: { property: "og:image:height", content: ogImageHeight },
      key: "og:image:h",
    },
    { tag: "meta", props: { property: "og:image:alt", content: ogImageAlt }, key: "og:image:alt" },
    {
      tag: "meta",
      props: { name: "twitter:card", content: "summary_large_image" },
      key: "twitter:card",
    },
    { tag: "meta", props: { name: "twitter:title", content: fullTitle }, key: "twitter:title" },
    {
      tag: "meta",
      props: { name: "twitter:description", content: options.description },
      key: "twitter:description",
    },
    { tag: "meta", props: { name: "twitter:image", content: ogImageUrl }, key: "twitter:image" },
    {
      tag: "meta",
      props: { name: "twitter:image:alt", content: ogImageAlt },
      key: "twitter:image:alt",
    },
  ];

  if (options.noindex) {
    tags.push({
      tag: "meta",
      props: { name: "robots", content: "noindex, nofollow" },
      key: "robots",
    });
  } else {
    tags.push(
      { tag: "link", props: { rel: "canonical", href: canonicalUrl }, key: "canonical" },
      { tag: "meta", props: { property: "og:url", content: canonicalUrl }, key: "og:url" },
    );
  }

  if (options.jsonLd) {
    const payload = Array.isArray(options.jsonLd)
      ? { "@context": "https://schema.org", "@graph": options.jsonLd }
      : options.jsonLd;

    tags.push({
      tag: "script",
      props: {
        type: "application/ld+json",
        children: JSON.stringify(payload),
      },
      key: options.jsonLdKey ?? `jsonld:${normalizedPath}`,
    });
  }

  return tags;
}
