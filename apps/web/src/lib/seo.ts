import { type HeadTag, useHead } from "@solidjs/web";
import { SITE_META } from "../data/content";
import { getSiteOrigin } from "./env";

export interface PageSeoOptions {
  title: string;
  description: string;
  path: string;
  ogType?: "website" | "article";
  jsonLd?: Record<string, unknown> | readonly Record<string, unknown>[];
  jsonLdKey?: string;
}

export function usePageSeo(options: PageSeoOptions): void {
  const origin = getSiteOrigin();
  const normalizedPath = options.path === "/" ? "/" : `/${options.path.replace(/^\/+/, "")}`;
  const canonicalUrl = `${origin}${normalizedPath}`;
  const ogImageUrl = `${origin}/images/taipei-tea-story.jpg`;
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
    { tag: "link", props: { rel: "canonical", href: canonicalUrl }, key: "canonical" },
    {
      tag: "meta",
      props: { property: "og:site_name", content: SITE_META.name },
      key: "og:site_name",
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
    { tag: "meta", props: { property: "og:url", content: canonicalUrl }, key: "og:url" },
    { tag: "meta", props: { property: "og:image", content: ogImageUrl }, key: "og:image" },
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
  ];

  if (options.jsonLd) {
    tags.push({
      tag: "script",
      props: {
        type: "application/ld+json",
        children: JSON.stringify(options.jsonLd),
      },
      key: options.jsonLdKey ?? `jsonld:${normalizedPath}`,
    });
  }

  useHead(tags);
}
