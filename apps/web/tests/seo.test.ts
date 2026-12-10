import { statSync } from "node:fs";
import path from "node:path";
import type { HeadTag } from "@solidjs/web";
import { describe, expect, it } from "vitest";
import { ogCoverUrl } from "../src/lib/assets";
import { buildPageSeoHeadTags, inferImageMimeType, resolveOgImageUrl } from "../src/lib/seo-meta";

const PUBLIC_DIR = path.resolve(import.meta.dirname, "../public");
const IMAGES_DIR = path.resolve(import.meta.dirname, "../src/assets/images");

function findMetaContent(tags: readonly HeadTag[], key: string): unknown {
  return tags.find((tag) => tag.key === key)?.props.content;
}

describe("SEO & social preview metadata", () => {
  it("resolves default, relative, and absolute OG image URLs", () => {
    expect(ogCoverUrl.startsWith("data:")).toBe(false);
    expect(resolveOgImageUrl("https://bubblychinese.academy/")).toBe(
      `https://bubblychinese.academy${ogCoverUrl}`,
    );
    expect(resolveOgImageUrl("https://bubblychinese.academy", "/images/og-classes.jpg")).toBe(
      "https://bubblychinese.academy/images/og-classes.jpg",
    );
    expect(resolveOgImageUrl("https://bubblychinese.academy", "images/og-about.jpg")).toBe(
      "https://bubblychinese.academy/images/og-about.jpg",
    );
    expect(
      resolveOgImageUrl("https://bubblychinese.academy", "https://cdn.example.com/custom.png"),
    ).toBe("https://cdn.example.com/custom.png");
  });

  it("infers MIME types cleanly from image extensions and ignores query strings", () => {
    expect(inferImageMimeType("https://bubblychinese.academy/images/og-cover.jpg")).toBe(
      "image/jpeg",
    );
    expect(inferImageMimeType("https://bubblychinese.academy/images/og-cover.JPEG?v=2")).toBe(
      "image/jpeg",
    );
    expect(inferImageMimeType("https://bubblychinese.academy/icon-512.png")).toBe("image/png");
    expect(inferImageMimeType("https://bubblychinese.academy/images/poster.webp#top")).toBe(
      "image/webp",
    );
  });

  it("emits complete default Open Graph and Twitter card tags", () => {
    const tags = buildPageSeoHeadTags(
      {
        title: "1-on-1 Mandarin Classes",
        description: "Explore 1-on-1 Mandarin classes with Ines.",
        path: "/",
      },
      "https://bubblychinese.academy",
    );

    const titleTag = tags.find((tag) => tag.tag === "title");
    expect(titleTag?.props.children).toBe("1-on-1 Mandarin Classes | Bubbly Chinese");
    expect(findMetaContent(tags, "og:image")).toBe(`https://bubblychinese.academy${ogCoverUrl}`);
    expect(findMetaContent(tags, "og:image:secure_url")).toBe(
      `https://bubblychinese.academy${ogCoverUrl}`,
    );
    expect(findMetaContent(tags, "og:image:type")).toBe("image/jpeg");
    expect(findMetaContent(tags, "og:image:w")).toBe("1200");
    expect(findMetaContent(tags, "og:image:h")).toBe("630");
    expect(findMetaContent(tags, "og:image:alt")).toBe(
      "Bubbly Chinese — 1-on-1 Mandarin Chinese coaching with Ines from Taiwan",
    );
    expect(findMetaContent(tags, "twitter:card")).toBe("summary_large_image");
    expect(findMetaContent(tags, "twitter:image")).toBe(
      `https://bubblychinese.academy${ogCoverUrl}`,
    );
    expect(findMetaContent(tags, "twitter:image:alt")).toBe(
      "Bubbly Chinese — 1-on-1 Mandarin Chinese coaching with Ines from Taiwan",
    );
    expect(findMetaContent(tags, "og:url")).toBe("https://bubblychinese.academy/");

    const canonicalTag = tags.find((tag) => tag.key === "canonical");
    expect(canonicalTag?.props.href).toBe("https://bubblychinese.academy/");
  });

  it("resolves relative route OG images and emits og:image:secure_url only for HTTPS", () => {
    const classesTags = buildPageSeoHeadTags(
      {
        title: "1-on-1 Mandarin Classes",
        description: "5 tailored Mandarin focus areas.",
        path: "classes",
        ogImage: "/images/og-classes.jpg",
        ogImageAlt: "Bubbly Chinese 1-on-1 Mandarin classes",
      },
      "https://bubblychinese.academy/",
    );

    expect(findMetaContent(classesTags, "og:image")).toBe(
      "https://bubblychinese.academy/images/og-classes.jpg",
    );
    expect(findMetaContent(classesTags, "og:image:secure_url")).toBe(
      "https://bubblychinese.academy/images/og-classes.jpg",
    );
    expect(findMetaContent(classesTags, "og:image:type")).toBe("image/jpeg");
    expect(findMetaContent(classesTags, "twitter:image")).toBe(
      "https://bubblychinese.academy/images/og-classes.jpg",
    );
    expect(findMetaContent(classesTags, "og:image:alt")).toBe(
      "Bubbly Chinese 1-on-1 Mandarin classes",
    );
    expect(findMetaContent(classesTags, "twitter:image:alt")).toBe(
      "Bubbly Chinese 1-on-1 Mandarin classes",
    );
    expect(findMetaContent(classesTags, "og:url")).toBe("https://bubblychinese.academy/classes");

    const httpTags = buildPageSeoHeadTags(
      {
        title: "Local Preview",
        description: "HTTP origin preview",
        path: "/local",
        ogImage: "/images/og-cover.jpg",
      },
      "http://localhost:3000",
    );
    expect(findMetaContent(httpTags, "og:image")).toBe("http://localhost:3000/images/og-cover.jpg");
    expect(findMetaContent(httpTags, "og:image:secure_url")).toBeUndefined();

    const pngTags = buildPageSeoHeadTags(
      {
        title: "Custom PNG",
        description: "PNG preview",
        path: "/custom",
        ogImage: "/images/custom-card.png",
      },
      "https://bubblychinese.academy",
    );
    expect(findMetaContent(pngTags, "og:image:type")).toBe("image/png");

    const webpOverrideTags = buildPageSeoHeadTags(
      {
        title: "Custom WebP",
        description: "WebP preview",
        path: "/custom-webp",
        ogImage: "https://cdn.bubblychinese.academy/share-image",
        ogImageType: "image/webp",
      },
      "https://bubblychinese.academy",
    );
    expect(findMetaContent(webpOverrideTags, "og:image")).toBe(
      "https://cdn.bubblychinese.academy/share-image",
    );
    expect(findMetaContent(webpOverrideTags, "og:image:secure_url")).toBe(
      "https://cdn.bubblychinese.academy/share-image",
    );
    expect(findMetaContent(webpOverrideTags, "og:image:type")).toBe("image/webp");
  });

  it("omits canonical and og:url while adding robots noindex on noindex pages", () => {
    const tags = buildPageSeoHeadTags(
      {
        title: "Page Not Found",
        description: "Missing page",
        path: "/404",
        noindex: true,
      },
      "https://bubblychinese.academy",
    );

    expect(findMetaContent(tags, "robots")).toBe("noindex, nofollow");
    expect(tags.find((tag) => tag.key === "canonical")).toBeUndefined();
    expect(tags.find((tag) => tag.key === "og:url")).toBeUndefined();
  });

  it("includes all public favicons, manifest assets, and source Open Graph cards with non-zero size", () => {
    const requiredPublicAssets = [
      "favicon.ico",
      "favicon.svg",
      "favicon-32x32.png",
      "apple-touch-icon.png",
      "icon-192.png",
      "icon-512.png",
      "manifest.webmanifest",
    ] as const;

    for (const assetPath of requiredPublicAssets) {
      const fullPath = path.join(PUBLIC_DIR, assetPath);
      const stats = statSync(fullPath);
      expect(stats.isFile(), `${assetPath} should exist as a regular file`).toBe(true);
      expect(stats.size, `${assetPath} should be non-empty`).toBeGreaterThan(0);
    }

    const requiredOgSourceAssets = [
      "og-cover.jpg",
      "og-classes.jpg",
      "og-about.jpg",
      "og-pricing.jpg",
    ] as const;

    for (const assetPath of requiredOgSourceAssets) {
      const fullPath = path.join(IMAGES_DIR, assetPath);
      const stats = statSync(fullPath);
      expect(stats.isFile(), `${assetPath} should exist as a regular file`).toBe(true);
      expect(stats.size, `${assetPath} should be non-empty`).toBeGreaterThan(0);
    }
  });
});
