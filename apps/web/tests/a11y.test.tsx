import { runInContext } from "node:vm";
import { renderToString } from "@solidjs/web";
import { RouterProvider } from "@tanstack/solid-router";
import axe, { type AxeResults, type Result, type RunOptions } from "axe-core";
import { JSDOM } from "jsdom";
import { describe, expect, it } from "vitest";
import { YouTubeFacade } from "../src/components/YouTubeFacade";
import Document from "../src/document";
import { createAppRouter } from "../src/router";

interface AxeApi {
  readonly run: (context: globalThis.Document, options?: RunOptions) => Promise<AxeResults>;
}

interface RouteA11yReport {
  readonly violations: readonly Result[];
  readonly htmlLang: string;
  readonly title: string;
  readonly h1Count: number;
  readonly mainIds: readonly string[];
  readonly hasSkipLink: boolean;
  readonly duplicateIds: readonly string[];
  readonly missingAriaLabelledByIds: readonly string[];
}

function isAxeApi(value: unknown): value is AxeApi {
  return (
    typeof value === "object" && value !== null && typeof Reflect.get(value, "run") === "function"
  );
}

function formatViolations(violations: readonly Result[]): string {
  return violations
    .map((violation) => {
      const targets = violation.nodes
        .map((node) => `  - ${node.target.join(" ")}: ${node.failureSummary ?? ""}`)
        .join("\n");
      return `[${violation.impact ?? "unknown"}] ${violation.id}: ${violation.help}\n${targets}`;
    })
    .join("\n\n");
}

async function renderRouteHtml(routePath: string): Promise<string> {
  const router = createAppRouter({ url: routePath });
  await router.load();
  const markup = renderToString(
    () => (
      <Document>
        <RouterProvider router={router} />
      </Document>
    ),
    { noScripts: true },
  );
  return markup.startsWith("<!doctype") ? markup : `<!doctype html>${markup}`;
}

async function inspectHtmlA11y(html: string, url: string): Promise<RouteA11yReport> {
  const dom = new JSDOM(html, { url, runScripts: "outside-only" });

  try {
    runInContext(axe.source, dom.getInternalVMContext());
    const rawAxe: unknown = Reflect.get(dom.window, "axe");
    if (!isAxeApi(rawAxe)) {
      throw new Error("Failed to initialize axe-core inside JSDOM context");
    }

    const results = await rawAxe.run(dom.window.document, {
      rules: {
        // jsdom does not perform CSS layout or canvas rendering for computed color contrast.
        "color-contrast": { enabled: false },
      },
    });

    const doc = dom.window.document;
    const htmlLang = doc.documentElement.getAttribute("lang") ?? "";
    const title = doc.title.trim();
    const h1Count = doc.querySelectorAll("h1").length;
    const mainIds = [...doc.querySelectorAll("main")].map((el) => el.id);
    const hasSkipLink = doc.querySelector('a#skip-to-content[href="#main-content"]') !== null;

    const seenIds = new Set<string>();
    const duplicateIds: string[] = [];
    for (const el of doc.querySelectorAll("[id]")) {
      if (el.id.length > 0) {
        if (seenIds.has(el.id)) {
          duplicateIds.push(el.id);
        } else {
          seenIds.add(el.id);
        }
      }
    }

    const missingAriaLabelledByIds: string[] = [];
    for (const el of doc.querySelectorAll("[aria-labelledby]")) {
      const attr = el.getAttribute("aria-labelledby") ?? "";
      for (const refId of attr.trim().split(/\s+/u)) {
        if (refId.length > 0 && doc.getElementById(refId) === null) {
          missingAriaLabelledByIds.push(refId);
        }
      }
    }

    return {
      violations: results.violations,
      htmlLang,
      title,
      h1Count,
      mainIds,
      hasSkipLink,
      duplicateIds,
      missingAriaLabelledByIds,
    };
  } finally {
    dom.window.close();
  }
}

const ROUTES_TO_AUDIT = [
  "/",
  "/courses",
  "/about",
  "/pricing",
  "/book",
  "/book?plan=pack-10&course=business-chinese",
  "/imprint",
  "/privacy",
  "/does-not-exist",
] as const;

describe("DOM accessibility audit (axe-core)", () => {
  for (const routePath of ROUTES_TO_AUDIT) {
    it(`passes axe-core and document landmark checks on ${routePath}`, async () => {
      const html = await renderRouteHtml(routePath);
      const report = await inspectHtmlA11y(html, `https://bubblychinese.academy${routePath}`);

      expect(report.violations, formatViolations(report.violations)).toEqual([]);
      expect(report.htmlLang).toBe("en");
      expect(report.title.length).toBeGreaterThan(0);
      expect(report.h1Count).toBe(1);
      expect(report.mainIds).toEqual(["main-content"]);
      expect(report.hasSkipLink).toBe(true);
      expect(report.duplicateIds).toEqual([]);
      expect(report.missingAriaLabelledByIds).toEqual([]);
    });
  }

  it("passes axe-core for YouTubeFacade with videoId (Play Video button)", async () => {
    const fragment = renderToString(
      () => (
        <YouTubeFacade
          idPrefix="test-video-with-id"
          videoId="dQw4w9WgXcQ"
          posterSrc="/images/og-cover.jpg"
          posterAlt="Video preview poster"
        />
      ),
      { noScripts: true },
    );
    const html = `<!doctype html><html lang="en"><head><title>Video Facade Test</title></head><body><main><h1>Video Preview</h1><section aria-label="Video showcase"><h2>Intro Video</h2>${fragment}</section></main></body></html>`;
    const report = await inspectHtmlA11y(html, "https://bubblychinese.academy/test");

    expect(report.violations, formatViolations(report.violations)).toEqual([]);
  });

  it("passes axe-core for YouTubeFacade without videoId (YouTube channel fallback link)", async () => {
    const fragment = renderToString(
      () => (
        <YouTubeFacade
          idPrefix="test-video-fallback"
          posterSrc="/images/og-cover.jpg"
          posterAlt="YouTube channel poster"
        />
      ),
      { noScripts: true },
    );
    const html = `<!doctype html><html lang="en"><head><title>Video Fallback Test</title></head><body><main><h1>Video Fallback</h1><section aria-label="Video showcase"><h2>Intro Video</h2>${fragment}</section></main></body></html>`;
    const report = await inspectHtmlA11y(html, "https://bubblychinese.academy/test");

    expect(report.violations, formatViolations(report.violations)).toEqual([]);
  });
});
