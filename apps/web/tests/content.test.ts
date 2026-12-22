import { statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  APP_MENTION,
  CLASS_TOPICS,
  HOME_PATHWAYS,
  PRICING_TIERS,
  SITE_META,
  TESTIMONIALS,
} from "../src/data/content";

const APP_ROOT = path.resolve(import.meta.dirname, "..");

function checkImage(relPath: string) {
  expect(relPath.startsWith("/"), `${relPath} should be root-relative`).toBe(true);
  const cleanRelPath = (relPath.split(/[?#]/u)[0] ?? relPath).replace(/^\/+/u, "");
  const stats = statSync(path.join(APP_ROOT, cleanRelPath));
  expect(stats.isFile(), `${relPath} should exist`).toBe(true);
  expect(stats.size, `${relPath} should be non-empty`).toBeGreaterThan(0);
}

describe("site content data", () => {
  it("provides booking links and complete home pathways", () => {
    expect(SITE_META.calendlyIntroUrl).toContain("calendly.com");
    expect(SITE_META.calendlyClassUrl).toContain("calendly.com");

    expect(HOME_PATHWAYS.map((item) => item.to)).toEqual(["/classes", "/pricing", "/about"]);
    for (const pathway of HOME_PATHWAYS) {
      expect(pathway.id.trim().length).toBeGreaterThan(0);
      expect(pathway.step.trim().length).toBeGreaterThan(0);
      expect(pathway.title.trim().length).toBeGreaterThan(0);
      expect(pathway.description.trim().length).toBeGreaterThan(0);
      expect(pathway.ctaLabel.trim().length).toBeGreaterThan(0);
    }
  });

  it("provides complete topics, app links and testimonials with valid images", () => {
    expect(CLASS_TOPICS).toHaveLength(5);
    for (const topic of CLASS_TOPICS) {
      expect(topic.id.trim().length).toBeGreaterThan(0);
      expect(topic.title.trim().length).toBeGreaterThan(0);
      expect(topic.levelSummary.trim().length).toBeGreaterThan(0);
      expect(topic.summary.trim().length).toBeGreaterThan(0);
      expect(topic.imageAlt.trim().length).toBeGreaterThan(0);

      for (const relPath of [topic.imageWebp, topic.imageJpg]) {
        checkImage(relPath);
      }
    }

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
        checkImage(relPath);
      }
    }
  });

  it("offers a free 30-minute consultation and a $20 trial class", () => {
    expect(PRICING_TIERS.find((tier) => tier.id === "consultation")).toMatchObject({
      priceUsd: 0,
      duration: "30 mins",
    });
    expect(PRICING_TIERS.find((tier) => tier.id === "trial")).toMatchObject({ priceUsd: 20 });
  });

  it("keeps package rates, totals and highlighted tier consistent", () => {
    expect(PRICING_TIERS.filter((tier) => tier.highlighted).map((tier) => tier.id)).toEqual([
      "pack-10",
    ]);
    for (const [count, price] of [
      [6, 45],
      [10, 40],
      [24, 35],
    ] as const) {
      expect(PRICING_TIERS.find((tier) => tier.id === `pack-${count}`)).toMatchObject({
        priceUsd: price,
        totalUsd: price * count,
      });
    }
  });
});
