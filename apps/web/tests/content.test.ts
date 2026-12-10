import { statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  APP_MENTION,
  CLASS_TOPICS,
  FAQS,
  HOME_FEATURES,
  HOME_PATHWAYS,
  INES_PROFILE,
  PRICING_TIERS,
  SITE_META,
  TESTIMONIALS,
} from "../src/data/content";

const APP_ROOT = path.resolve(import.meta.dirname, "..");

describe("site content data", () => {
  it("provides expected site metadata, Ines profile expectations, home pathways, and 5 homepage features", () => {
    expect(SITE_META.name).toBe("Bubbly Chinese");
    expect(SITE_META.defaultAppUrl).toBe("https://app.bubblychinese.academy");
    expect(SITE_META.instagramHandle).toBe("@bubbly.chinese");
    expect(SITE_META.youtubeHandle).toBe("@bubblychinese");
    expect(SITE_META.calendlyIntroUrl).toContain("calendly.com");
    expect(SITE_META.calendlyClassUrl).toContain("calendly.com");
    expect(INES_PROFILE.origin).toBe("Taiwan");
    expect(INES_PROFILE.approach.trim().length).toBeGreaterThan(0);
    expect(INES_PROFILE.expectations).toHaveLength(3);

    expect(HOME_FEATURES).toHaveLength(5);
    expect(HOME_FEATURES.map((item) => item.id)).toEqual([
      "courses",
      "reading-app",
      "beginner-package",
      "resources",
      "student-login",
    ]);
    for (const feature of HOME_FEATURES) {
      expect(feature.title.trim().length).toBeGreaterThan(0);
      expect(feature.subtitle.trim().length).toBeGreaterThan(0);
      const targetModes = [
        feature.to !== undefined,
        feature.externalKind !== undefined,
        feature.comingSoon === true,
      ].filter(Boolean);
      expect(targetModes).toHaveLength(1);
    }

    expect(HOME_PATHWAYS).toHaveLength(3);
    expect(HOME_PATHWAYS.map((item) => item.to)).toEqual(["/courses", "/pricing", "/about"]);
    for (const pathway of HOME_PATHWAYS) {
      expect(pathway.id.trim().length).toBeGreaterThan(0);
      expect(pathway.step.trim().length).toBeGreaterThan(0);
      expect(pathway.title.trim().length).toBeGreaterThan(0);
      expect(pathway.description.trim().length).toBeGreaterThan(0);
      expect(pathway.ctaLabel.trim().length).toBeGreaterThan(0);
    }
  });

  it("provides 5 illustrated class topics, companion app mention, 4 portrait testimonials, and 4 FAQs", () => {
    expect(CLASS_TOPICS).toHaveLength(5);
    for (const topic of CLASS_TOPICS) {
      expect(topic.id.trim().length).toBeGreaterThan(0);
      expect(topic.title.trim().length).toBeGreaterThan(0);
      expect(topic.levelSummary.trim().length).toBeGreaterThan(0);
      expect(topic.summary.trim().length).toBeGreaterThan(0);
      expect(topic.imageAlt.trim().length).toBeGreaterThan(0);

      for (const relPath of [topic.imageWebp, topic.imageJpg]) {
        expect(relPath.startsWith("/"), `${relPath} should be root-relative`).toBe(true);
        expect(relPath.startsWith("data:"), `${relPath} must not be data URI`).toBe(false);
        const cleanRelPath = (relPath.split(/[?#]/u)[0] ?? relPath).replace(/^\/+/u, "");
        const stats = statSync(path.join(APP_ROOT, cleanRelPath));
        expect(stats.isFile(), `${relPath} should exist`).toBe(true);
        expect(stats.size, `${relPath} should be non-empty`).toBeGreaterThan(0);
      }
    }

    expect(APP_MENTION.name).toBe("Bubbly Chinese Academy");
    expect(APP_MENTION.ctaLabel.trim().length).toBeGreaterThan(0);
    expect(APP_MENTION.url).toBe(SITE_META.defaultAppUrl);

    expect(TESTIMONIALS).toHaveLength(4);
    for (const item of TESTIMONIALS) {
      expect(item.id.trim().length).toBeGreaterThan(0);
      expect(item.quote.trim().length).toBeGreaterThan(0);
      expect(item.author.trim().length).toBeGreaterThan(0);
      expect(item.role.trim().length).toBeGreaterThan(0);
      expect(item.detail.trim().length).toBeGreaterThan(0);
      expect(item.avatarAlt.trim().length).toBeGreaterThan(0);

      for (const relPath of [item.avatarWebp, item.avatarJpg]) {
        expect(relPath.startsWith("/"), `${relPath} should be root-relative`).toBe(true);
        expect(relPath.startsWith("data:"), `${relPath} must not be data URI`).toBe(false);
        const cleanRelPath = (relPath.split(/[?#]/u)[0] ?? relPath).replace(/^\/+/u, "");
        const stats = statSync(path.join(APP_ROOT, cleanRelPath));
        expect(stats.isFile(), `${relPath} should exist`).toBe(true);
        expect(stats.size, `${relPath} should be non-empty`).toBeGreaterThan(0);
      }
    }

    expect(FAQS).toHaveLength(4);
  });

  it("keeps pricing tier totals and highlighted tier consistent", () => {
    expect(PRICING_TIERS).toHaveLength(5);

    const highlighted = PRICING_TIERS.filter((tier) => tier.highlighted);
    expect(highlighted).toHaveLength(1);
    expect(highlighted[0]?.id).toBe("pack-10");

    const pack6 = PRICING_TIERS.find((tier) => tier.id === "pack-6");
    const pack10 = PRICING_TIERS.find((tier) => tier.id === "pack-10");
    const pack24 = PRICING_TIERS.find((tier) => tier.id === "pack-24");
    expect(pack6?.totalUsd).toBe(38 * 6);
    expect(pack10?.totalUsd).toBe(35 * 10);
    expect(pack24?.totalUsd).toBe(30 * 24);
  });
});
