import { type HeadTag, useHead } from "@solidjs/web";
import { SITE_META } from "../data/content";
import { getSiteOrigin } from "./env";

export interface PageSeoOptions {
  title: string;
  description: string;
  path: string;
  ogType?: "website" | "article";
  noindex?: boolean;
  ogImage?: string;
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
      const normalized = item.path === "/" ? "/" : `/${item.path.replace(/^\/+/, "")}`;
      return {
        "@type": "ListItem",
        position: index + 1,
        name: item.name,
        item: `${origin}${normalized}`,
      };
    }),
  };
}

export function usePageSeo(options: PageSeoOptions): void {
  const origin = getSiteOrigin();
  const normalizedPath = options.path === "/" ? "/" : `/${options.path.replace(/^\/+/, "")}`;
  const canonicalUrl = `${origin}${normalizedPath}`;
  const ogImageUrl = options.ogImage ?? `${origin}/images/og-cover.jpg`;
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

  useHead(tags);
}
