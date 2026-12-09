/**
 * Generate branded Open Graph social share images, multi-size favicon.ico,
 * and the Bubbly Chinese social media brand kit using headless Chrome + sharp.
 *
 * Run from the repository root:
 *     pnpm generate:social
 */

import { spawnSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import sharp from "sharp";

const REPO_ROOT = path.resolve(import.meta.dirname, "..");
const WEB_PUBLIC_DIR = path.join(REPO_ROOT, "apps", "web", "public");
const WEB_IMAGES_DIR = path.join(WEB_PUBLIC_DIR, "images");
const SOCIAL_KIT_DIR = path.join(REPO_ROOT, "assets", "social");

const FONTS_FRAUNCES_DIR = path.join(
  REPO_ROOT,
  "apps",
  "web",
  "node_modules",
  "@fontsource-variable",
  "fraunces",
  "files",
);
const FONTS_JAKARTA_DIR = path.join(
  REPO_ROOT,
  "apps",
  "web",
  "node_modules",
  "@fontsource-variable",
  "plus-jakarta-sans",
  "files",
);
const SPRITE_PATH = path.join(
  REPO_ROOT,
  "packages",
  "ui",
  "src",
  "assets",
  "boba-mascot-sprite.svg",
);

const CHROME_BINARY = process.env["CHROME_BIN"] ?? "/usr/bin/google-chrome";

type BobaSymbolKey = "boba-waving" | "boba-curious" | "boba-happy" | "boba-studying";
type OutputFormat = "JPEG" | "PNG";

interface AssetContext {
  readonly frauncesLatin: string;
  readonly frauncesLatinExt: string;
  readonly jakartaLatin: string;
  readonly jakartaLatinExt: string;
  readonly taipeiTeaUri: string;
  readonly inesPortraitUri: string;
  readonly boba: Record<BobaSymbolKey, string>;
}

interface RenderJob {
  readonly targetPath: string;
  readonly width: number;
  readonly height: number;
  readonly format: OutputFormat;
  readonly html: string;
}

async function fileToDataUri(filePath: string, mimeType: string): Promise<string> {
  const data = await readFile(filePath);
  return `data:${mimeType};base64,${data.toString("base64")}`;
}

async function loadBobaSymbols(spritePath: string): Promise<Record<BobaSymbolKey, string>> {
  const content = await readFile(spritePath, "utf8");
  const extracted = new Map<string, string>();
  const symbolRegex = /<symbol\s+id="(boba-[a-z]+)"\s+viewBox="([^"]+)">([\s\S]*?)<\/symbol>/gu;

  for (const match of content.matchAll(symbolRegex)) {
    const [, symbolId, viewBox, inner] = match;
    if (symbolId && viewBox && inner !== undefined) {
      extracted.set(
        symbolId,
        `<svg viewBox="${viewBox}" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">${inner.trim()}</svg>`,
      );
    }
  }

  const getSymbol = (key: BobaSymbolKey): string => {
    const svg = extracted.get(key);
    if (!svg) {
      throw new Error(`Missing Boba mascot symbol "${key}" in ${spritePath}`);
    }
    return svg;
  };

  return {
    "boba-waving": getSymbol("boba-waving"),
    "boba-curious": getSymbol("boba-curious"),
    "boba-happy": getSymbol("boba-happy"),
    "boba-studying": getSymbol("boba-studying"),
  };
}

async function loadAssetContext(): Promise<AssetContext> {
  const [
    frauncesLatin,
    frauncesLatinExt,
    jakartaLatin,
    jakartaLatinExt,
    taipeiTeaUri,
    inesPortraitUri,
    boba,
  ] = await Promise.all([
    fileToDataUri(path.join(FONTS_FRAUNCES_DIR, "fraunces-latin-wght-normal.woff2"), "font/woff2"),
    fileToDataUri(
      path.join(FONTS_FRAUNCES_DIR, "fraunces-latin-ext-wght-normal.woff2"),
      "font/woff2",
    ),
    fileToDataUri(
      path.join(FONTS_JAKARTA_DIR, "plus-jakarta-sans-latin-wght-normal.woff2"),
      "font/woff2",
    ),
    fileToDataUri(
      path.join(FONTS_JAKARTA_DIR, "plus-jakarta-sans-latin-ext-wght-normal.woff2"),
      "font/woff2",
    ),
    fileToDataUri(path.join(WEB_IMAGES_DIR, "taipei-tea-story.jpg"), "image/jpeg"),
    fileToDataUri(path.join(WEB_IMAGES_DIR, "ines-portrait.jpg"), "image/jpeg"),
    loadBobaSymbols(SPRITE_PATH),
  ]);

  return {
    frauncesLatin,
    frauncesLatinExt,
    jakartaLatin,
    jakartaLatinExt,
    taipeiTeaUri,
    inesPortraitUri,
    boba,
  };
}

function buildBaseCss(ctx: AssetContext, width: number, height: number): string {
  return `
@font-face {
  font-family: "Fraunces Variable";
  font-style: normal;
  font-weight: 100 900;
  font-display: block;
  src: url("${ctx.frauncesLatinExt}") format("woff2-variations");
  unicode-range:
    U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329,
    U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C0, U+2113, U+2C60-2C7F,
    U+A720-A7FF;
}

@font-face {
  font-family: "Fraunces Variable";
  font-style: normal;
  font-weight: 100 900;
  font-display: block;
  src: url("${ctx.frauncesLatin}") format("woff2-variations");
  unicode-range:
    U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329,
    U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD;
}

@font-face {
  font-family: "Plus Jakarta Sans Variable";
  font-style: normal;
  font-weight: 200 800;
  font-display: block;
  src: url("${ctx.jakartaLatinExt}") format("woff2-variations");
  unicode-range:
    U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329,
    U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C0, U+2113, U+2C60-2C7F,
    U+A720-A7FF;
}

@font-face {
  font-family: "Plus Jakarta Sans Variable";
  font-style: normal;
  font-weight: 200 800;
  font-display: block;
  src: url("${ctx.jakartaLatin}") format("woff2-variations");
  unicode-range:
    U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329,
    U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD;
}

:root {
  --color-cream: #FAF6EE;
  --color-cream-muted: #F3EBDC;
  --color-surface: #FFFDF9;
  --color-surface-tint: #F8F2E7;
  --color-border: #E8DEC9;
  --color-border-strong: #D4C3A6;
  --color-ink: #3A2618;
  --color-ink-secondary: #6B5442;
  --color-ink-muted: #6D5746;
  --color-caramel: #A9753E;
  --color-caramel-dark: #8C5E2E;
  --color-caramel-ink: #734C24;
  --color-caramel-soft: #F4E6D3;
  --color-coral: #E0483E;
  --color-coral-dark: #C7372E;
  --color-coral-ink: #A62820;
  --color-coral-soft: #FDECEB;
  --color-success: #2F6B47;
  --color-success-soft: #EAF5EE;

  --font-serif: "Fraunces Variable", Georgia, serif;
  --font-sans: "Plus Jakarta Sans Variable", system-ui, -apple-system, sans-serif;
  --font-cjk: "Noto Sans CJK TC", "Noto Sans TC", sans-serif;
}

*, *::before, *::after {
  box-sizing: border-box;
}

html, body {
  margin: 0;
  padding: 0;
  width: ${width}px;
  height: ${height}px;
  overflow: hidden;
  background-color: var(--color-cream);
  color: var(--color-ink);
  font-family: var(--font-sans);
  -webkit-font-smoothing: antialiased;
  text-rendering: optimizeLegibility;
}

.cjk {
  font-family: var(--font-cjk);
}

.serif {
  font-family: var(--font-serif);
}

.brand-lockup {
  display: inline-flex;
  align-items: center;
  gap: 12px;
}

.domain-dot {
  width: 8px;
  height: 8px;
  border-radius: 9999px;
  background: var(--color-coral);
  flex-shrink: 0;
}
`;
}

function wrapHtml(css: string, body: string): string {
  return [
    "<!doctype html>",
    '<html lang="en">',
    "<head>",
    '  <meta charset="utf-8" />',
    `  <style>${css}</style>`,
    "</head>",
    "<body>",
    body,
    "</body>",
    "</html>",
    "",
  ].join("\n");
}

function renderOgShell(
  ctx: AssetContext,
  options: {
    readonly mascotKey: BobaSymbolKey;
    readonly gridColumns: string;
    readonly extraCss: string;
    readonly leftBodyHtml: string;
    readonly rightHtml: string;
  },
): string {
  const baseCss = buildBaseCss(ctx, 1200, 630);
  const posterCss = `
.og-poster-canvas {
  position: relative;
  width: 1200px;
  height: 630px;
  padding: 46px 56px 52px;
  display: grid;
  grid-template-columns: ${options.gridColumns};
  align-items: center;
  gap: 38px;
  background:
    radial-gradient(circle at 92% 10%, rgba(224, 72, 62, 0.11) 0%, transparent 44%),
    radial-gradient(circle at 8% 92%, rgba(169, 117, 62, 0.14) 0%, transparent 48%),
    linear-gradient(155deg, #FAF6EE 0%, #F3EADF 100%);
}

.og-poster-canvas::after {
  content: "";
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  height: 8px;
  background: linear-gradient(90deg, var(--color-caramel) 0%, var(--color-coral) 55%, var(--color-caramel) 100%);
}

.og-poster-left {
  height: 100%;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  padding-block: 6px;
  min-width: 0;
}

.og-poster-right {
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  min-width: 0;
}

.poster-lockup {
  display: inline-flex;
  align-items: center;
  gap: 15px;
}

.poster-avatar {
  width: 58px;
  height: 58px;
  border-radius: 9999px;
  background: var(--color-surface);
  border: 2px solid var(--color-border-strong);
  box-shadow: 0 4px 10px rgba(58, 38, 24, 0.09);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 5px;
  flex-shrink: 0;
}

.poster-avatar svg {
  width: 44px;
  height: 44px;
}

.poster-brand {
  font-family: var(--font-serif);
  font-size: 31px;
  font-weight: 600;
  letter-spacing: -0.02em;
  color: var(--color-ink);
}

.poster-copy {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.poster-headline {
  margin: 0;
  font-family: var(--font-serif);
  font-size: 64px;
  font-weight: 600;
  line-height: 1.04;
  letter-spacing: -0.025em;
  color: var(--color-ink);
}

.poster-subline {
  margin: 0;
  font-size: 27px;
  font-weight: 600;
  line-height: 1.3;
  color: var(--color-ink-secondary);
}

.poster-pills {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
}

.poster-cta {
  display: inline-flex;
  align-items: center;
  align-self: flex-start;
  padding: 17px 34px;
  border-radius: 9999px;
  background: var(--color-coral-dark);
  color: var(--color-surface);
  font-size: 26px;
  font-weight: 700;
  letter-spacing: -0.01em;
  box-shadow: 0 10px 24px -8px rgba(199, 55, 46, 0.55);
}

.poster-pill-coral {
  display: inline-flex;
  align-items: center;
  padding: 12px 22px;
  border-radius: 9999px;
  background: var(--color-coral-soft);
  border: 2px solid #F2B5B0;
  color: var(--color-coral-ink);
  font-size: 24px;
  font-weight: 700;
}

.poster-pill-caramel {
  display: inline-flex;
  align-items: center;
  padding: 12px 22px;
  border-radius: 9999px;
  background: var(--color-caramel-soft);
  border: 2px solid #E4CAA6;
  color: var(--color-caramel-ink);
  font-size: 24px;
  font-weight: 700;
}

.poster-pill-surface {
  display: inline-flex;
  align-items: center;
  padding: 12px 22px;
  border-radius: 9999px;
  background: var(--color-surface);
  border: 2px solid var(--color-border-strong);
  color: var(--color-ink);
  font-size: 24px;
  font-weight: 700;
}

.poster-card {
  background: var(--color-surface);
  border: 2px solid var(--color-border);
  border-radius: 28px;
  box-shadow:
    0 4px 10px rgba(58, 38, 24, 0.06),
    0 22px 46px -18px rgba(58, 38, 24, 0.20);
}
`;
  const fullCss = `${baseCss}${posterCss}\n${options.extraCss}`;
  const body = `
<div class="og-poster-canvas">
  <section class="og-poster-left">
    <div class="poster-lockup">
      <div class="poster-avatar">${ctx.boba[options.mascotKey]}</div>
      <span class="poster-brand">Bubbly Chinese</span>
    </div>
    ${options.leftBodyHtml}
  </section>

  <section class="og-poster-right">
    ${options.rightHtml}
  </section>
</div>
`;
  return wrapHtml(fullCss, body);
}

function templateOgCover(ctx: AssetContext): string {
  const extraCss = `
.home-poster-frame {
  position: relative;
  width: 100%;
  padding: 12px;
}

.home-poster-art {
  width: 100%;
  aspect-ratio: 4 / 3;
  border-radius: 20px;
  overflow: hidden;
  border: 1.5px solid var(--color-border);
  background: var(--color-cream-muted);
}

.home-poster-art img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: center center;
  display: block;
}

.home-cjk-badge {
  position: absolute;
  top: 26px;
  right: 26px;
  padding: 10px 20px;
  border-radius: 16px;
  background: rgba(255, 253, 249, 0.96);
  border: 2px solid #F2B5B0;
  box-shadow: 0 10px 22px -10px rgba(58, 38, 24, 0.35);
  color: var(--color-coral-ink);
  font-size: 32px;
  font-weight: 700;
  line-height: 1.1;
}
`;
  const leftBodyHtml = `
<div class="poster-copy">
  <h1 class="poster-headline">Real-life Chinese with Ines.</h1>
  <p class="poster-subline">1-on-1 Mandarin from Taiwan</p>
</div>
<div class="poster-cta">Free 30-Min Call</div>
`;
  const rightHtml = `
<div class="poster-card home-poster-frame">
  <div class="home-poster-art">
    <img src="${ctx.taipeiTeaUri}" alt="Taipei tea street illustration" />
  </div>
  <div class="home-cjk-badge cjk">珍珠奶茶</div>
</div>
`;
  return renderOgShell(ctx, {
    mascotKey: "boba-waving",
    gridColumns: "0.94fr 1.06fr",
    extraCss,
    leftBodyHtml,
    rightHtml,
  });
}

function templateOgCourses(ctx: AssetContext): string {
  const extraCss = `
.courses-poster-card {
  position: relative;
  width: 100%;
  height: 492px;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 28px;
  background:
    radial-gradient(circle at 50% 54%, #FAF0E2 0%, #FFFDF9 70%);
}

.courses-poster-mascot {
  width: 340px;
  height: 360px;
  display: flex;
  align-items: center;
  justify-content: center;
}

.courses-poster-mascot svg {
  width: 330px;
  height: 355px;
}

.courses-cjk-badge {
  position: absolute;
  top: 24px;
  right: 24px;
  padding: 10px 22px;
  border-radius: 16px;
  background: var(--color-coral-soft);
  border: 2px solid #F2B5B0;
  color: var(--color-coral-ink);
  font-size: 34px;
  font-weight: 700;
  line-height: 1.1;
}
`;
  const leftBodyHtml = `
<div class="poster-copy">
  <h1 class="poster-headline">5 Mandarin Courses.</h1>
  <p class="poster-subline">1-on-1 live classes on Zoom</p>
</div>
<div class="poster-pills">
  <span class="poster-pill-coral">Travel &amp; Daily Life</span>
  <span class="poster-pill-caramel">Decode Hanzi</span>
  <span class="poster-pill-surface">Business</span>
</div>
`;
  const rightHtml = `
<div class="poster-card courses-poster-card">
  <span class="courses-cjk-badge cjk">中文</span>
  <div class="courses-poster-mascot">${ctx.boba["boba-studying"]}</div>
</div>
`;
  return renderOgShell(ctx, {
    mascotKey: "boba-studying",
    gridColumns: "1.18fr 0.82fr",
    extraCss,
    leftBodyHtml,
    rightHtml,
  });
}

function templateOgAbout(ctx: AssetContext): string {
  const extraCss = `
.about-poster-frame {
  width: 446px;
  height: 520px;
  padding: 12px;
  margin-left: auto;
}

.about-poster-photo {
  width: 100%;
  height: 100%;
  border-radius: 20px;
  overflow: hidden;
  border: 1.5px solid var(--color-border);
  background: var(--color-cream-muted);
}

.about-poster-photo img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: center 14%;
  display: block;
}
`;
  const leftBodyHtml = `
<div class="poster-copy">
  <h1 class="poster-headline">Meet Ines from Taiwan.</h1>
  <p class="poster-subline">Students from 15+ countries</p>
</div>
<div class="poster-pills">
  <span class="poster-pill-caramel"><span class="cjk">台灣</span>&nbsp;· 4+ Years Teaching</span>
</div>
`;
  const rightHtml = `
<div class="poster-card about-poster-frame">
  <div class="about-poster-photo">
    <img src="${ctx.inesPortraitUri}" alt="Ines portrait" />
  </div>
</div>
`;
  return renderOgShell(ctx, {
    mascotKey: "boba-waving",
    gridColumns: "1.12fr 0.88fr",
    extraCss,
    leftBodyHtml,
    rightHtml,
  });
}

function templateOgPricing(ctx: AssetContext): string {
  const extraCss = `
.pricing-poster-stack {
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.pricing-poster-top {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 20px;
}

.price-tile {
  padding: 28px 26px;
  border-radius: 24px;
  background: var(--color-surface);
  border: 2px solid var(--color-border);
  box-shadow: 0 10px 26px -14px rgba(58, 38, 24, 0.14);
}

.price-tile__num {
  font-family: var(--font-serif);
  font-size: 56px;
  font-weight: 700;
  line-height: 1;
  color: var(--color-ink);
}

.price-tile__num--free {
  color: var(--color-success);
}

.price-tile__label {
  margin-top: 12px;
  font-size: 25px;
  font-weight: 700;
  color: var(--color-ink-secondary);
}

.price-highlight {
  padding: 28px 30px;
  border-radius: 26px;
  background: linear-gradient(135deg, #FFFDF9 0%, #FAF0E2 100%);
  border: 2.5px solid var(--color-caramel);
  box-shadow: 0 16px 34px -14px rgba(169, 117, 62, 0.36);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}

.price-highlight__tag {
  font-size: 24px;
  font-weight: 700;
  color: var(--color-caramel-ink);
  margin-bottom: 6px;
}

.price-highlight__main {
  display: flex;
  align-items: baseline;
  gap: 8px;
}

.price-highlight__num {
  font-family: var(--font-serif);
  font-size: 58px;
  font-weight: 700;
  line-height: 1;
  color: var(--color-ink);
}

.price-highlight__per {
  font-size: 26px;
  font-weight: 700;
  color: var(--color-ink-secondary);
}

.price-highlight__mascot {
  width: 112px;
  height: 112px;
  flex-shrink: 0;
}

.price-highlight__mascot svg {
  width: 112px;
  height: 112px;
}
`;
  const leftBodyHtml = `
<div class="poster-copy">
  <h1 class="poster-headline">Simple, Flexible Pricing.</h1>
</div>
<div class="poster-pills">
  <span class="poster-pill-coral">No Subscriptions</span>
</div>
`;
  const rightHtml = `
<div class="pricing-poster-stack">
  <div class="pricing-poster-top">
    <div class="price-tile">
      <div class="price-tile__num price-tile__num--free">Free</div>
      <div class="price-tile__label">30-Min Call</div>
    </div>
    <div class="price-tile">
      <div class="price-tile__num">$20</div>
      <div class="price-tile__label">Trial Class</div>
    </div>
  </div>

  <div class="price-highlight">
    <div>
      <div class="price-highlight__tag">Lesson Packs</div>
      <div class="price-highlight__main">
        <span class="price-highlight__num">From $30</span>
        <span class="price-highlight__per">/ class</span>
      </div>
    </div>
    <div class="price-highlight__mascot">${ctx.boba["boba-happy"]}</div>
  </div>
</div>
`;
  return renderOgShell(ctx, {
    mascotKey: "boba-happy",
    gridColumns: "0.92fr 1.08fr",
    extraCss,
    leftBodyHtml,
    rightHtml,
  });
}

function templateOgBook(ctx: AssetContext): string {
  const extraCss = `
.book-poster-card {
  width: 100%;
  height: 492px;
  padding: 34px 28px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 26px;
}

.book-poster-visual {
  position: relative;
  width: 296px;
  height: 296px;
}

.book-poster-circle {
  width: 296px;
  height: 296px;
  border-radius: 9999px;
  overflow: hidden;
  border: 6px solid var(--color-border-strong);
  box-shadow: 0 14px 32px -14px rgba(58, 38, 24, 0.25);
}

.book-poster-circle img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: center 14%;
  display: block;
}

.book-poster-boba {
  position: absolute;
  right: -12px;
  bottom: -6px;
  width: 106px;
  height: 106px;
  border-radius: 9999px;
  background: var(--color-surface);
  border: 4px solid var(--color-border-strong);
  box-shadow: 0 10px 22px -8px rgba(58, 38, 24, 0.28);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 10px;
}

.book-poster-boba svg {
  width: 80px;
  height: 80px;
}

.book-poster-caption {
  font-family: var(--font-serif);
  font-size: 30px;
  font-weight: 600;
  color: var(--color-ink);
  text-align: center;
}
`;
  const leftBodyHtml = `
<div class="poster-copy">
  <h1 class="poster-headline">Book Your Free <span style="white-space: nowrap;">30-Min</span> Call.</h1>
</div>
<div class="poster-cta">Schedule on Zoom →</div>
`;
  const rightHtml = `
<div class="poster-card book-poster-card">
  <div class="book-poster-visual">
    <div class="book-poster-circle">
      <img src="${ctx.inesPortraitUri}" alt="Ines portrait" />
    </div>
    <div class="book-poster-boba">${ctx.boba["boba-waving"]}</div>
  </div>
  <div class="book-poster-caption">Chat 1-on-1 with Ines</div>
</div>
`;
  return renderOgShell(ctx, {
    mascotKey: "boba-waving",
    gridColumns: "1.12fr 0.88fr",
    extraCss,
    leftBodyHtml,
    rightHtml,
  });
}

function templateProfileAvatarBoba(ctx: AssetContext): string {
  const css = `${buildBaseCss(ctx, 1080, 1080)}
.avatar-stage {
  width: 1080px;
  height: 1080px;
  display: flex;
  align-items: center;
  justify-content: center;
  background:
    radial-gradient(circle at 50% 42%, #FFFDF9 0%, #FAF6EE 54%, #EFE3D0 100%);
}

.avatar-medallion {
  width: 860px;
  height: 860px;
  border-radius: 9999px;
  background: #FFFDF9;
  border: 14px solid #E5D4BA;
  box-shadow:
    inset 0 0 0 6px #FAF6EE,
    0 24px 60px -20px rgba(58, 38, 24, 0.22);
  display: flex;
  align-items: center;
  justify-content: center;
  padding-top: 10px;
}

.avatar-medallion svg {
  width: 630px;
  height: 708px;
}
`;
  const body = `
<div class="avatar-stage">
  <div class="avatar-medallion">
    ${ctx.boba["boba-waving"]}
  </div>
</div>
`;
  return wrapHtml(css, body);
}

function templateProfileAvatarInes(ctx: AssetContext): string {
  const css = `${buildBaseCss(ctx, 1080, 1080)}
.ines-avatar-stage {
  position: relative;
  width: 1080px;
  height: 1080px;
  display: flex;
  align-items: center;
  justify-content: center;
  background:
    radial-gradient(circle at 30% 20%, rgba(224, 72, 62, 0.10) 0%, transparent 48%),
    radial-gradient(circle at 80% 85%, rgba(169, 117, 62, 0.16) 0%, transparent 52%),
    linear-gradient(155deg, #FAF6EE 0%, #EFE4D2 100%);
}

.ines-circle-frame {
  width: 960px;
  height: 960px;
  border-radius: 9999px;
  padding: 16px;
  background: #FFFDF9;
  border: 10px solid #DECBB0;
  box-shadow: 0 24px 60px -20px rgba(58, 38, 24, 0.26);
}

.ines-photo-mask {
  width: 100%;
  height: 100%;
  border-radius: 9999px;
  overflow: hidden;
  border: 4px solid var(--color-border);
}

.ines-photo-mask img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: center 12%;
  display: block;
}

.ines-boba-pin {
  position: absolute;
  left: 720px;
  top: 730px;
  width: 186px;
  height: 186px;
  border-radius: 9999px;
  background: #FFFDF9;
  border: 8px solid #DECBB0;
  box-shadow: 0 14px 32px -10px rgba(58, 38, 24, 0.30);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
}

.ines-boba-pin svg {
  width: 132px;
  height: 132px;
}
`;
  const body = `
<div class="ines-avatar-stage">
  <div class="ines-circle-frame">
    <div class="ines-photo-mask">
      <img src="${ctx.inesPortraitUri}" alt="Ines portrait" />
    </div>
  </div>
  <div class="ines-boba-pin">
    ${ctx.boba["boba-waving"]}
  </div>
</div>
`;
  return wrapHtml(css, body);
}

function templateYoutubeBanner(ctx: AssetContext): string {
  const css = `${buildBaseCss(ctx, 2560, 1440)}
.yt-canvas {
  position: relative;
  width: 2560px;
  height: 1440px;
  background:
    radial-gradient(circle at 82% 24%, rgba(224, 72, 62, 0.12) 0%, transparent 40%),
    radial-gradient(circle at 18% 78%, rgba(169, 117, 62, 0.16) 0%, transparent 44%),
    linear-gradient(155deg, #FAF6EE 0%, #F1E6D4 100%);
}

/* Subtle decorative framing spanning TV & desktop zones without interfering with text */
.yt-desktop-band {
  position: absolute;
  left: 0;
  right: 0;
  top: 508px;
  height: 424px;
  background: rgba(255, 253, 249, 0.48);
  border-top: 2px solid rgba(212, 195, 166, 0.65);
  border-bottom: 2px solid rgba(212, 195, 166, 0.65);
}

.yt-watermark-left,
.yt-watermark-right {
  position: absolute;
  top: 545px;
  font-family: var(--font-cjk);
  font-size: 240px;
  font-weight: 700;
  line-height: 1;
  color: rgba(169, 117, 62, 0.08);
  user-select: none;
}

.yt-watermark-left {
  left: 110px;
}

.yt-watermark-right {
  right: 110px;
}

/* Official all-device safe zone: 1546x423 centered at (507..2053, 508.5..931.5) */
.yt-safe-zone {
  position: absolute;
  left: 507px;
  top: 509px;
  width: 1546px;
  height: 422px;
  padding: 28px 64px;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 54px;
}

.yt-mascot-ring {
  width: 274px;
  height: 274px;
  border-radius: 9999px;
  background: var(--color-surface);
  border: 6px solid var(--color-border-strong);
  box-shadow: 0 18px 42px -14px rgba(58, 38, 24, 0.18);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 18px;
  flex-shrink: 0;
}

.yt-mascot-ring svg {
  width: 210px;
  height: 210px;
}

.yt-copy {
  display: flex;
  flex-direction: column;
  justify-content: center;
  min-width: 0;
}

.yt-eyebrow {
  margin: 0 0 10px;
  font-size: 21px;
  font-weight: 700;
  letter-spacing: 0.16em;
  text-transform: uppercase;
  color: var(--color-caramel-dark);
}

.yt-title {
  margin: 0 0 10px;
  font-family: var(--font-serif);
  font-size: 92px;
  font-weight: 600;
  line-height: 1.02;
  letter-spacing: -0.025em;
  color: var(--color-ink);
}

.yt-tagline {
  margin: 0 0 24px;
  font-size: 30px;
  font-weight: 500;
  color: var(--color-ink-secondary);
}

.yt-pills {
  display: flex;
  align-items: center;
  gap: 14px;
}

.yt-pill-coral {
  padding: 12px 26px;
  border-radius: 9999px;
  background: var(--color-coral-dark);
  color: var(--color-surface);
  font-size: 22px;
  font-weight: 700;
}

.yt-pill-surface {
  padding: 11px 24px;
  border-radius: 9999px;
  background: var(--color-surface);
  border: 2px solid var(--color-border-strong);
  color: var(--color-ink);
  font-size: 22px;
  font-weight: 600;
}

.yt-pill-soft {
  padding: 11px 24px;
  border-radius: 9999px;
  background: var(--color-caramel-soft);
  border: 2px solid #E2C6A0;
  color: var(--color-caramel-ink);
  font-size: 21px;
  font-weight: 700;
}
`;
  const body = `
<div class="yt-canvas">
  <div class="yt-desktop-band"></div>
  <div class="yt-watermark-left cjk">珍珠</div>
  <div class="yt-watermark-right cjk">奶茶</div>

  <div class="yt-safe-zone">
    <div class="yt-mascot-ring">
      ${ctx.boba["boba-waving"]}
    </div>
    <div class="yt-copy">
      <p class="yt-eyebrow">1-on-1 Mandarin Coaching · From Taiwan</p>
      <h1 class="yt-title">Bubbly Chinese</h1>
      <p class="yt-tagline">Learn real-life Chinese, fun and fast with Ines.</p>
      <div class="yt-pills">
        <span class="yt-pill-coral">@bubblychinese</span>
        <span class="yt-pill-surface">bubblychinese.academy</span>
        <span class="yt-pill-soft">Zoom Coaching &amp; App</span>
      </div>
    </div>
  </div>
</div>
`;
  return wrapHtml(css, body);
}

function templateLinkedinBanner(ctx: AssetContext): string {
  const css = `${buildBaseCss(ctx, 1584, 396)}
.li-canvas {
  position: relative;
  width: 1584px;
  height: 396px;
  background:
    radial-gradient(circle at 92% 18%, rgba(224, 72, 62, 0.11) 0%, transparent 38%),
    radial-gradient(circle at 22% 84%, rgba(169, 117, 62, 0.15) 0%, transparent 46%),
    linear-gradient(155deg, #FAF6EE 0%, #F2E7D5 100%);
  display: flex;
  align-items: center;
  padding: 32px 64px 32px 430px;
}

.li-canvas::after {
  content: "";
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  height: 6px;
  background: linear-gradient(90deg, var(--color-caramel) 0%, var(--color-coral) 55%, var(--color-caramel) 100%);
}

.li-content {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 38px;
}

.li-mascot {
  width: 196px;
  height: 196px;
  border-radius: 9999px;
  background: var(--color-surface);
  border: 3px solid var(--color-border-strong);
  box-shadow: 0 14px 30px -12px rgba(58, 38, 24, 0.18);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 14px;
  flex-shrink: 0;
}

.li-mascot svg {
  width: 154px;
  height: 154px;
}

.li-eyebrow {
  margin: 0 0 8px;
  font-size: 15px;
  font-weight: 700;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: var(--color-caramel-dark);
}

.li-title {
  margin: 0 0 6px;
  font-family: var(--font-serif);
  font-size: 56px;
  font-weight: 600;
  line-height: 1.04;
  letter-spacing: -0.025em;
  color: var(--color-ink);
}

.li-sub {
  margin: 0 0 18px;
  font-size: 22px;
  font-weight: 500;
  color: var(--color-ink-secondary);
}

.li-pills {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.li-pill-coral {
  padding: 8px 18px;
  border-radius: 9999px;
  background: var(--color-coral-dark);
  color: var(--color-surface);
  font-size: 15px;
  font-weight: 700;
}

.li-pill-outline {
  padding: 7px 16px;
  border-radius: 9999px;
  background: var(--color-surface);
  border: 1.5px solid var(--color-border-strong);
  color: var(--color-ink);
  font-size: 15px;
  font-weight: 600;
}
`;
  const body = `
<div class="li-canvas">
  <div class="li-content">
    <div class="li-mascot">
      ${ctx.boba["boba-waving"]}
    </div>
    <div>
      <p class="li-eyebrow">1-on-1 Mandarin Coaching · Entrepreneurs &amp; Professionals</p>
      <h1 class="li-title">Bubbly Chinese</h1>
      <p class="li-sub">Learn real-life Chinese, fun and fast with Ines from Taiwan.</p>
      <div class="li-pills">
        <span class="li-pill-coral">bubblychinese.academy</span>
        <span class="li-pill-outline">Business &amp; Everyday Mandarin</span>
        <span class="li-pill-outline">Traditional &amp; Simplified</span>
      </div>
    </div>
  </div>
</div>
`;
  return wrapHtml(css, body);
}

function templateInstagramPostIntro(ctx: AssetContext): string {
  const css = `${buildBaseCss(ctx, 1080, 1080)}
.ig-post {
  position: relative;
  width: 1080px;
  height: 1080px;
  padding: 54px 56px 50px;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  background:
    radial-gradient(circle at 90% 10%, rgba(224, 72, 62, 0.11) 0%, transparent 42%),
    radial-gradient(circle at 12% 88%, rgba(169, 117, 62, 0.14) 0%, transparent 48%),
    linear-gradient(155deg, #FAF6EE 0%, #F4ECE0 100%);
}

.ig-post::after {
  content: "";
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  height: 8px;
  background: linear-gradient(90deg, var(--color-caramel) 0%, var(--color-coral) 55%, var(--color-caramel) 100%);
}

.ig-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.ig-brand-avatar {
  width: 54px;
  height: 54px;
  border-radius: 9999px;
  background: var(--color-surface);
  border: 2px solid var(--color-border-strong);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 5px;
}

.ig-brand-avatar svg {
  width: 42px;
  height: 42px;
}

.ig-brand-name {
  font-family: var(--font-serif);
  font-size: 31px;
  font-weight: 600;
  letter-spacing: -0.02em;
}

.ig-handle-pill {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 10px 18px;
  border-radius: 9999px;
  background: var(--color-surface);
  border: 1.5px solid var(--color-border);
  font-size: 16px;
  font-weight: 600;
  color: var(--color-ink-secondary);
}

.ig-hero-copy {
  margin-top: 8px;
}

.ig-eyebrow {
  margin: 0 0 12px;
  font-size: 15px;
  font-weight: 700;
  letter-spacing: 0.15em;
  text-transform: uppercase;
  color: var(--color-caramel-dark);
}

.ig-title {
  margin: 0 0 14px;
  font-family: var(--font-serif);
  font-size: 56px;
  font-weight: 600;
  line-height: 1.07;
  letter-spacing: -0.025em;
  color: var(--color-ink);
}

.ig-sub {
  margin: 0;
  font-size: 22px;
  line-height: 1.45;
  color: var(--color-ink-secondary);
}

.ig-feature-card {
  padding: 18px;
  border-radius: 26px;
  background: var(--color-surface);
  border: 2px solid var(--color-border);
  box-shadow: 0 22px 44px -18px rgba(58, 38, 24, 0.18);
  display: grid;
  grid-template-columns: 560px 1fr;
  gap: 20px;
  align-items: center;
}

.ig-art-wrap {
  width: 560px;
  height: 420px;
  border-radius: 18px;
  overflow: hidden;
  border: 1px solid var(--color-border);
}

.ig-art-wrap img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.ig-phrase-panel {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 8px 6px;
}

.ig-phrase-tag {
  align-self: flex-start;
  padding: 5px 12px;
  border-radius: 9999px;
  background: var(--color-caramel-soft);
  color: var(--color-caramel-ink);
  font-size: 13px;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
}

.ig-phrase-sentence {
  font-size: 28px;
  color: var(--color-ink-secondary);
  line-height: 1.45;
}

.ig-phrase-chip {
  display: inline-block;
  margin-top: 6px;
  padding: 6px 14px;
  border-radius: 12px;
  background: var(--color-coral-soft);
  border: 2px solid #F2B5B0;
  color: var(--color-coral-ink);
  font-size: 38px;
  font-weight: 700;
}

.ig-phrase-pinyin {
  font-size: 24px;
  font-weight: 700;
  color: var(--color-ink);
}

.ig-phrase-meaning {
  font-size: 18px;
  color: var(--color-ink-secondary);
}

.ig-phrase-script {
  margin-top: 6px;
  padding-top: 12px;
  border-top: 1px solid var(--color-border);
  font-size: 14.5px;
  font-weight: 600;
  color: var(--color-ink-muted);
}

.ig-bottom {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}

.ig-cta {
  padding: 15px 30px;
  border-radius: 9999px;
  background: var(--color-coral-dark);
  color: var(--color-surface);
  font-size: 20px;
  font-weight: 700;
  box-shadow: 0 8px 20px -6px rgba(199, 55, 46, 0.5);
}

.ig-domain {
  font-family: var(--font-serif);
  font-size: 24px;
  font-weight: 600;
  color: var(--color-ink);
}
`;
  const body = `
<div class="ig-post">
  <header class="ig-top">
    <div class="brand-lockup">
      <div class="ig-brand-avatar">${ctx.boba["boba-waving"]}</div>
      <span class="ig-brand-name">Bubbly Chinese</span>
    </div>
    <div class="ig-handle-pill">
      <span class="domain-dot"></span>
      <span>@bubbly.chinese</span>
    </div>
  </header>

  <section class="ig-hero-copy">
    <p class="ig-eyebrow">1-on-1 Mandarin Coaching · From Taiwan</p>
    <h1 class="ig-title">Learn real-life Chinese, fun and fast with Ines.</h1>
    <p class="ig-sub">Warm 1-on-1 Zoom classes paired with our calm story-driven reading app.</p>
  </section>

  <section class="ig-feature-card">
    <div class="ig-art-wrap">
      <img src="${ctx.taipeiTeaUri}" alt="Taipei tea street illustration" />
    </div>
    <div class="ig-phrase-panel">
      <span class="ig-phrase-tag">Tap to Explore</span>
      <div class="ig-phrase-sentence cjk">
        今天喝<br />
        <span class="ig-phrase-chip">珍珠奶茶</span>
      </div>
      <div>
        <div class="ig-phrase-pinyin">zhēnzhū nǎichá</div>
        <div class="ig-phrase-meaning">bubble tea · boba milk tea</div>
      </div>
      <div class="ig-phrase-script">Traditional &amp; Simplified Chinese</div>
    </div>
  </section>

  <footer class="ig-bottom">
    <span class="ig-cta">Book Free 30-Min Call</span>
    <span class="ig-domain">bubblychinese.academy</span>
  </footer>
</div>
`;
  return wrapHtml(css, body);
}

function templateInstagramStoryIntro(ctx: AssetContext): string {
  const css = `${buildBaseCss(ctx, 1080, 1920)}
.story-canvas {
  position: relative;
  width: 1080px;
  height: 1920px;
  /* Keep top 250px and bottom 280px UI overlays free of essential text/logos */
  padding: 265px 68px 295px;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  background:
    radial-gradient(circle at 86% 18%, rgba(224, 72, 62, 0.13) 0%, transparent 40%),
    radial-gradient(circle at 14% 82%, rgba(169, 117, 62, 0.16) 0%, transparent 44%),
    linear-gradient(160deg, #FAF6EE 0%, #F2E7D5 100%);
}

.story-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.story-avatar {
  width: 74px;
  height: 74px;
  border-radius: 9999px;
  background: var(--color-surface);
  border: 2.5px solid var(--color-border-strong);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 7px;
}

.story-avatar svg {
  width: 56px;
  height: 56px;
}

.story-brand-name {
  font-family: var(--font-serif);
  font-size: 40px;
  font-weight: 600;
  letter-spacing: -0.02em;
}

.story-handle {
  padding: 12px 22px;
  border-radius: 9999px;
  background: var(--color-surface);
  border: 2px solid var(--color-border);
  font-size: 20px;
  font-weight: 600;
  color: var(--color-ink-secondary);
}

.story-hero {
  margin-top: 8px;
}

.story-eyebrow {
  margin: 0 0 14px;
  font-size: 19px;
  font-weight: 700;
  letter-spacing: 0.15em;
  text-transform: uppercase;
  color: var(--color-caramel-dark);
}

.story-title {
  margin: 0;
  font-family: var(--font-serif);
  font-size: 68px;
  font-weight: 600;
  line-height: 1.08;
  letter-spacing: -0.025em;
  color: var(--color-ink);
}

.story-card {
  padding: 22px;
  border-radius: 32px;
  background: var(--color-surface);
  border: 2px solid var(--color-border);
  box-shadow: 0 24px 50px -20px rgba(58, 38, 24, 0.20);
  display: grid;
  grid-template-columns: 440px 1fr;
  gap: 26px;
  align-items: center;
}

.story-photo-wrap {
  width: 440px;
  height: 556px;
  border-radius: 22px;
  overflow: hidden;
  border: 1px solid var(--color-border);
}

.story-photo-wrap img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: center 12%;
  display: block;
}

.story-bio-col {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 18px;
  padding: 8px 6px;
  height: 100%;
}

.story-cjk-pill {
  align-self: flex-start;
  padding: 9px 18px;
  border-radius: 14px;
  background: var(--color-coral-soft);
  border: 1.5px solid #F2B5B0;
  color: var(--color-coral-ink);
  font-size: 24px;
  font-weight: 700;
}

.story-caption-title {
  font-family: var(--font-serif);
  font-size: 38px;
  font-weight: 600;
  line-height: 1.12;
  color: var(--color-ink);
  margin: 0 0 12px;
}

.story-caption-sub {
  font-size: 22px;
  line-height: 1.45;
  color: var(--color-ink-secondary);
  margin: 0;
}

.story-mascot-note {
  padding-top: 16px;
  border-top: 1.5px solid var(--color-border);
  display: flex;
  align-items: center;
  gap: 14px;
}

.story-mascot-note svg {
  width: 58px;
  height: 58px;
  flex-shrink: 0;
}

.story-mascot-text {
  font-size: 18px;
  font-weight: 600;
  line-height: 1.35;
  color: var(--color-ink-muted);
}

.story-points {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.story-point {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 18px 22px;
  border-radius: 20px;
  background: var(--color-surface);
  border: 1.5px solid var(--color-border);
  font-size: 24px;
  font-weight: 600;
  color: var(--color-ink);
}

.story-point-dot {
  width: 14px;
  height: 14px;
  border-radius: 9999px;
  background: var(--color-coral);
  flex-shrink: 0;
}

.story-footer {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
}

.story-cta {
  width: 100%;
  text-align: center;
  padding: 22px 32px;
  border-radius: 9999px;
  background: var(--color-coral-dark);
  color: var(--color-surface);
  font-size: 27px;
  font-weight: 700;
  box-shadow: 0 12px 26px -8px rgba(199, 55, 46, 0.48);
}

.story-domain {
  font-size: 22px;
  font-weight: 600;
  color: var(--color-ink-secondary);
}
`;
  const body = `
<div class="story-canvas">
  <header class="story-header">
    <div class="brand-lockup" style="gap: 16px;">
      <div class="story-avatar">${ctx.boba["boba-waving"]}</div>
      <span class="story-brand-name">Bubbly Chinese</span>
    </div>
    <span class="story-handle">@bubbly.chinese</span>
  </header>

  <section class="story-hero">
    <p class="story-eyebrow">1-on-1 Mandarin Coaching · From Taiwan</p>
    <h1 class="story-title">Learn real-life Chinese, fun &amp; fast with Ines.</h1>
  </section>

  <section class="story-card">
    <div class="story-photo-wrap">
      <img src="${ctx.inesPortraitUri}" alt="Ines portrait" />
    </div>
    <div class="story-bio-col">
      <span class="story-cjk-pill cjk">台灣華語</span>
      <div>
        <h2 class="story-caption-title">Meet Ines from Taiwan</h2>
        <p class="story-caption-sub">4+ years helping learners across 15+ countries speak natural everyday Mandarin.</p>
      </div>
      <div class="story-mascot-note">
        ${ctx.boba["boba-waving"]}
        <span class="story-mascot-text">Real phrases beyond stiff textbooks</span>
      </div>
    </div>
  </section>

  <section class="story-points">
    <div class="story-point">
      <span class="story-point-dot"></span>
      <span>Warm 1-on-1 Zoom classes tailored to your pace</span>
    </div>
    <div class="story-point">
      <span class="story-point-dot"></span>
      <span>Traditional &amp; Simplified Chinese reading app</span>
    </div>
  </section>

  <footer class="story-footer">
    <div class="story-cta">Book Your Free 30-Min Call</div>
    <div class="story-domain">bubblychinese.academy</div>
  </footer>
</div>
`;
  return wrapHtml(css, body);
}

async function fileExists(targetPath: string): Promise<boolean> {
  try {
    await stat(targetPath);
    return true;
  } catch {
    return false;
  }
}

async function renderWithChrome(job: RenderJob): Promise<void> {
  const scaleFactor = job.width <= 1600 && job.height <= 900 ? 2 : 1;
  const tmpDir = await mkdtemp(path.join(os.tmpdir(), "bc-social-render-"));

  try {
    const htmlFile = path.join(tmpDir, "canvas.html");
    const rawPng = path.join(tmpDir, "raw.png");
    const userDataDir = path.join(tmpDir, "chrome-profile");

    await writeFile(htmlFile, job.html, "utf8");

    const env: NodeJS.ProcessEnv = {
      ...process.env,
      DBUS_SESSION_BUS_ADDRESS: "/dev/null",
    };

    const result = spawnSync(
      CHROME_BINARY,
      [
        "--headless=new",
        "--no-sandbox",
        "--disable-gpu",
        "--disable-dev-shm-usage",
        "--hide-scrollbars",
        `--user-data-dir=${userDataDir}`,
        `--window-size=${String(job.width)},${String(job.height)}`,
        `--force-device-scale-factor=${String(scaleFactor)}`,
        "--virtual-time-budget=3000",
        `--screenshot=${rawPng}`,
        pathToFileURL(htmlFile).href,
      ],
      { env, encoding: "utf8" },
    );

    if (result.status !== 0 || !(await fileExists(rawPng))) {
      throw new Error(
        `Chrome screenshot failed for ${job.targetPath} (exit ${String(result.status)}):\n` +
          `STDOUT: ${result.stdout}\nSTDERR: ${result.stderr}`,
      );
    }

    await mkdir(path.dirname(job.targetPath), { recursive: true });

    const metadata = await sharp(rawPng).metadata();
    const srcW = metadata.width;
    const srcH = metadata.height;
    if (!srcW || !srcH) {
      throw new Error(`Unable to read PNG dimensions from ${rawPng}`);
    }

    const expectedRatio = job.width / job.height;
    const actualRatio = srcW / srcH;
    if (Math.abs(actualRatio - expectedRatio) > 0.02) {
      throw new Error(
        `Unexpected aspect ratio for ${path.basename(job.targetPath)}: ` +
          `captured ${String(srcW)}x${String(srcH)}, expected ratio matching ${String(job.width)}x${String(job.height)}`,
      );
    }

    let pipeline = sharp(rawPng);
    if (srcW !== job.width || srcH !== job.height) {
      pipeline = pipeline.resize(job.width, job.height, { kernel: "lanczos3" });
    }

    if (job.format === "JPEG") {
      await pipeline
        .removeAlpha()
        .jpeg({ quality: 92, progressive: true, mozjpeg: true })
        .toFile(job.targetPath);
    } else {
      await pipeline.removeAlpha().png({ compressionLevel: 9 }).toFile(job.targetPath);
    }

    console.log(
      `Generated ${path.relative(REPO_ROOT, job.targetPath)} (${String(job.width)}x${String(job.height)} ${job.format})`,
    );
  } finally {
    await rm(tmpDir, { recursive: true, force: true });
  }
}

async function generateFaviconIco(): Promise<void> {
  const sourcePng = path.join(WEB_PUBLIC_DIR, "icon-512.png");
  const targetIco = path.join(WEB_PUBLIC_DIR, "favicon.ico");
  const sizes: readonly number[] = [16, 32, 48];

  const entries = await Promise.all(
    sizes.map(async (size) => {
      const data = await sharp(sourcePng)
        .ensureAlpha()
        .resize(size, size, { kernel: "lanczos3" })
        .png({ compressionLevel: 9 })
        .toBuffer();
      return { size, data };
    }),
  );

  const headerSize = 6;
  const dirEntrySize = 16;
  const headerAndDirSize = headerSize + dirEntrySize * entries.length;
  const totalPayloadSize = entries.reduce((sum, entry) => sum + entry.data.length, 0);
  const icoBuffer = Buffer.alloc(headerAndDirSize + totalPayloadSize);

  // ICONDIR header: reserved = 0, type = 1 (icon), count = entries.length
  icoBuffer.writeUInt16LE(0, 0);
  icoBuffer.writeUInt16LE(1, 2);
  icoBuffer.writeUInt16LE(entries.length, 4);

  let dataOffset = headerAndDirSize;
  for (const [index, entry] of entries.entries()) {
    const dirOffset = headerSize + index * dirEntrySize;
    const dimByte = entry.size === 256 ? 0 : entry.size;

    // ICONDIRENTRY: width, height, colorCount, reserved, colorPlanes, bitsPerPixel, imageSize, imageOffset
    icoBuffer.writeUInt8(dimByte, dirOffset);
    icoBuffer.writeUInt8(dimByte, dirOffset + 1);
    icoBuffer.writeUInt8(0, dirOffset + 2);
    icoBuffer.writeUInt8(0, dirOffset + 3);
    icoBuffer.writeUInt16LE(1, dirOffset + 4);
    icoBuffer.writeUInt16LE(32, dirOffset + 6);
    icoBuffer.writeUInt32LE(entry.data.length, dirOffset + 8);
    icoBuffer.writeUInt32LE(dataOffset, dirOffset + 12);

    entry.data.copy(icoBuffer, dataOffset);
    dataOffset += entry.data.length;
  }

  await writeFile(targetIco, icoBuffer);
  console.log(
    `Generated ${path.relative(REPO_ROOT, targetIco)} (${sizes.map((s) => `${String(s)}x${String(s)}`).join(", ")} ICO)`,
  );
}

async function writeSocialReadme(): Promise<void> {
  const readmePath = path.join(SOCIAL_KIT_DIR, "README.md");
  const content = `# Bubbly Chinese Social Media Brand Kit

Ready-to-upload social avatars, banners, and promo cards matching the Bubbly Chinese editorial design system.

| File | Platform / Use | Dimensions | Safe-Zone Notes |
| --- | --- | --- | --- |
| \`profile-avatar-boba.png\` | Brand avatar (YouTube, X, Instagram, etc.) | \`1080×1080\` PNG | Centered circular medallion safe for round platform crops |
| \`profile-avatar-ines.png\` | Personal/Founder avatar with Boba badge | \`1080×1080\` PNG | Face & Boba pin positioned inside full circular crop |
| \`youtube-banner.png\` | YouTube Channel Art | \`2560×1440\` PNG | All logos, mascot & text sit inside the \`1546×423\` center safe zone |
| \`linkedin-banner.png\` | LinkedIn Profile / Company Banner | \`1584×396\` PNG | Left \`420px\` clear for profile-photo overlap |
| \`instagram-post-intro.png\` | Instagram Feed 1:1 launch/intro card | \`1080×1080\` PNG | Full 4:3 Taipei tea street illustration & phrase preview |
| \`instagram-story-intro.png\` | Instagram Story / Reel cover (9:16) | \`1080×1920\` PNG | Top \`250px\` & bottom \`280px\` UI overlays kept clear |

## Regenerating Assets

Both the website Open Graph cards (\`apps/web/public/images/og-*.jpg\`), multi-size \`apps/web/public/favicon.ico\`, and all assets in this directory are generated reproducibly from repo fonts, vector mascots, and photography:

\`\`\`bash
pnpm generate:social
\`\`\`
`;
  await mkdir(SOCIAL_KIT_DIR, { recursive: true });
  await writeFile(readmePath, content, "utf8");
  console.log(`Generated ${path.relative(REPO_ROOT, readmePath)}`);
}

async function runRenderJobsSequentially(jobs: readonly RenderJob[], index = 0): Promise<void> {
  const job = jobs[index];
  if (!job) {
    return;
  }
  await renderWithChrome(job);
  await runRenderJobsSequentially(jobs, index + 1);
}

async function main(): Promise<void> {
  const ctx = await loadAssetContext();

  const jobs: readonly RenderJob[] = [
    // Website Open Graph / Twitter cards (1200x630 progressive JPEG)
    {
      targetPath: path.join(WEB_IMAGES_DIR, "og-cover.jpg"),
      width: 1200,
      height: 630,
      format: "JPEG",
      html: templateOgCover(ctx),
    },
    {
      targetPath: path.join(WEB_IMAGES_DIR, "og-courses.jpg"),
      width: 1200,
      height: 630,
      format: "JPEG",
      html: templateOgCourses(ctx),
    },
    {
      targetPath: path.join(WEB_IMAGES_DIR, "og-about.jpg"),
      width: 1200,
      height: 630,
      format: "JPEG",
      html: templateOgAbout(ctx),
    },
    {
      targetPath: path.join(WEB_IMAGES_DIR, "og-pricing.jpg"),
      width: 1200,
      height: 630,
      format: "JPEG",
      html: templateOgPricing(ctx),
    },
    {
      targetPath: path.join(WEB_IMAGES_DIR, "og-book.jpg"),
      width: 1200,
      height: 630,
      format: "JPEG",
      html: templateOgBook(ctx),
    },
    // Social media brand kit (optimized PNG)
    {
      targetPath: path.join(SOCIAL_KIT_DIR, "profile-avatar-boba.png"),
      width: 1080,
      height: 1080,
      format: "PNG",
      html: templateProfileAvatarBoba(ctx),
    },
    {
      targetPath: path.join(SOCIAL_KIT_DIR, "profile-avatar-ines.png"),
      width: 1080,
      height: 1080,
      format: "PNG",
      html: templateProfileAvatarInes(ctx),
    },
    {
      targetPath: path.join(SOCIAL_KIT_DIR, "youtube-banner.png"),
      width: 2560,
      height: 1440,
      format: "PNG",
      html: templateYoutubeBanner(ctx),
    },
    {
      targetPath: path.join(SOCIAL_KIT_DIR, "linkedin-banner.png"),
      width: 1584,
      height: 396,
      format: "PNG",
      html: templateLinkedinBanner(ctx),
    },
    {
      targetPath: path.join(SOCIAL_KIT_DIR, "instagram-post-intro.png"),
      width: 1080,
      height: 1080,
      format: "PNG",
      html: templateInstagramPostIntro(ctx),
    },
    {
      targetPath: path.join(SOCIAL_KIT_DIR, "instagram-story-intro.png"),
      width: 1080,
      height: 1920,
      format: "PNG",
      html: templateInstagramStoryIntro(ctx),
    },
  ];

  await runRenderJobsSequentially(jobs);

  await generateFaviconIco();
  await writeSocialReadme();
}

await main();
