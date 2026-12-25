---
version: alpha
name: Bubbly Chinese Academy
description: Sunlit Taipei boba-shop warmth paired with tactile, editorial craft—anchored on the Bubbly Chinese marketing website and shared UI token system.
---

# Design System: Bubbly Chinese Academy

## Overview

**Creative North Star: "Sunlit Taipei Boba Counter"**

Bubbly Chinese Academy offers upbeat 1-on-1 Mandarin Chinese coaching on Zoom with Ines from Taiwan. Rather than looking like a stiff textbook publisher or a generic ed-tech SaaS template, the interface feels like stepping up to a sunlit Taipei bubble tea counter: warm cream paper (`#fffbf3`), roasted espresso ink (`#351f14`), plush soft-serif Fraunces headlines accented with sunny mango marker highlights, tactile pill buttons with pushable 3D lips, and warm gouache illustrations alongside authentic photography.

The **main website** (`apps/web`, styled via `@packages/ui/src/tokens.css`, `@packages/ui/src/components.css`, `@apps/web/src/styles/layout.css`, `@apps/web/src/styles/sections.css`, and `@apps/web/src/styles/pages.css`) is the canonical visual benchmark for the brand. Companion apps (`apps/members` and `apps/admin`) consume the same `@packages/ui` tokens and primitives and should align with this visual language while dialing back purely decorative motion.

**Key Characteristics:**

- **Light-mode-first sunlit palette:** `color-scheme: light` built on warm cream grounds (`#fffbf3`), tinted peach-cream bands (`#fff1db`), and crisp white (`#ffffff`) cards—never cold gray or stark black.
- **Tactile boba-shop materiality:** Pill-shaped CTAs with a crisp bottom lip shadow that physically depresses on `:active`, springy bounce transitions (`cubic-bezier(0.34, 1.56, 0.64, 1)`), and organic SVG wave transitions between page bands.
- **Editorial warmth with real human presence:** Rotated Polaroid-style portraits of Ines with bilingual greeting pills (`你好！`), warm editorial gouache illustrations (`4:3`), and the four-mood `BobaMascot` SVG sprite.
- **WCAG AA contrast by construction:** Every text-on-surface pairing across buttons, badges, links, notices, and cards meets or exceeds 4.5:1 contrast.
- **Plain modular CSS without Tailwind:** Strict CSS Cascade Layers (`@layer reset, tokens, base, components, layout`) and `.bc-*` BEM naming.
- **Bilingual typographic care:** Expressive Latin variable fonts paired with Traditional (`zh-Hant`) and Simplified (`zh-Hans`) CJK stacks, plus clean system-font handling where third-tone Pinyin diacritics (`ǎ`, `ǐ`) appear.

## Colors

The palette anchors on sunlit warm cream grounds and roasted espresso ink, driven by **Honey Caramel** (`primary`) and **Juicy Coral** (`secondary`) actions alongside three Taipei boba-shop flavor accents: **Sunny Mango** (`tertiary`), **Blossom Peach**, and **Fresh Matcha**.

### Role Mapping to CSS Tokens (`@packages/ui/src/tokens.css`)

- **Primary — Honey Caramel (`--color-caramel-*`):** `primary` (`#945613`, `--color-caramel-dark`) is the core primary button fill with `#ffffff` (`on-primary`) text; `primary-hover` (`#7c460e`, `--color-caramel-hover`) deepens on hover; `primary-bright` (`#c87d28`, `--color-caramel`) warms decorative glows; `on-primary-container` (`#764615`, `--color-caramel-ink`) pairs with `primary-container` (`#fbe8ce`, `--color-caramel-soft`) for caramel badges and accent text.
- **Secondary — Juicy Coral (`--color-coral-*`):** `secondary` (`#d8392b`, `--color-coral-dark`) powers primary conversion CTAs (`Book Free Call`, highlighted package button, `YouTubeFacade` play button), global `:focus-visible` outlines, and checked choice outlines with `#ffffff` (`on-secondary`) text; `secondary-hover` (`#bc2c20`, `--color-coral-hover`) handles hover; `secondary-bright` (`#ff5a4e`, `--color-coral`) tints badge borders; `on-secondary-container` (`#b3261e`, `--color-coral-ink`) sets section eyebrows, inline links, intro prices, validation errors, and coral badges on `secondary-container` (`#ffe7e3`, `--color-coral-soft`).
- **Tertiary — Sunny Mango (`--color-mango-*`):** `tertiary` (`#ffc940`, `--color-mango`) marks hero highlight bullets, oversized testimonial quote marks, and card hover borders; `tertiary-bright` (`#ffd86b`, `--color-mango-bright`) paints the `.bc-highlight` marker-pen underline on key `<h1>` phrases; `tertiary-container` (`#fff2c2`, `--color-mango-soft`) fills active nav pills, brand mascot circles, avatar rings, text selection, accordion chevrons, and mango badges with `on-tertiary-container` (`#7a4800`, `--color-mango-ink`); `tertiary-tint` (`#fff8df`, `--color-mango-tint`) softly washes secondary button hovers, highlighted cards, and the first pathway pillar.
- **Flavor Accents — Blossom Peach & Fresh Matcha:** `peach` (`#ff9c8f`), `peach-container` (`#ffebe7`, `--color-peach-soft`), and `peach-tint` (`#fff3f0`, `--color-peach-tint`) warm consultation cards, `.bc-section--tinted` bands, the second pathway pillar, and the `BookingCta` gradient. `matcha` (`#3ba368`), `matcha-container` (`#dff5e8`, `--color-matcha-soft`), `matcha-tint` (`#effaf3`, `--color-matcha-tint`), and `on-matcha-container` (`#1b603a`, `--color-matcha-ink`) accent free/best-value badges, the third pathway pillar, and success notices.
- **Surfaces & Espresso Ink:** `background` (`#fffbf3`, `--color-cream`) is the page canvas; `surface-container` (`#fff1db`, `--color-cream-muted`) backs tinted bands, `WaveDivider` fills, image placeholders, and the footer; `surface` (`#ffffff`, `--color-surface`) elevates cards, panels, portraits, and form controls; `on-surface` (`#351f14`, `--color-ink`), `on-surface-variant` (`#664836`, `--color-ink-secondary`), and `on-surface-dim` (`#6c4f3d`, `--color-ink-muted`) form the three-tier warm espresso ink scale.
- **Outlines & Error:** `outline` (`#a37f5c`) provides >= 3:1 contrast on text inputs and choice cards; `outline-variant` (`#f0dec2`, `--color-border`) frames cards and subtle rules; `outline-dim` (`#e3c89e`, `--color-border-strong`) borders secondary buttons and mobile menu triggers; `error` (`#8c1c15`) on `error-container` (`#ffe7e3`) displays problem notices.

### Color Rules

**The Warm Ink Rule.** Never use pure black (`#000000`) or cool blue-gray neutrals (`#64748b`) for typography, borders, or shadows; every neutral stays anchored in the roasted espresso-to-cream temperature family (`#351f14` to `#fffbf3`).

**The Contrast-Gated Accent Rule.** Bright decorative flavors (`#c87d28`, `#ff5a4e`, `#ffc940`, `#ff9c8f`, `#3ba368`) belong to borders, highlights, illustrations, and glows—never to small body copy or white-on-accent buttons. Always pair text with the darkened `*-dark` / `*-ink` tokens (`#945613`, `#d8392b`, `#b3261e`, `#7a4800`, `#1b603a`).

**The Trio Flavor Progression Rule.** Three-column thematic grids (Home pathways, About teaching pillars) progress left-to-right across Sunny Mango (`#fff8df`), Blossom Peach (`#fff3f0`), and Fresh Matcha (`#effaf3`) subtle card washes fading into pure white, paired with matching circular step pills.

```yaml
colors:
  primary: "#945613"
  on-primary: "#ffffff"
  primary-hover: "#7c460e"
  primary-bright: "#c87d28"
  primary-container: "#fbe8ce"
  on-primary-container: "#764615"
  secondary: "#d8392b"
  on-secondary: "#ffffff"
  secondary-hover: "#bc2c20"
  secondary-bright: "#ff5a4e"
  secondary-container: "#ffe7e3"
  on-secondary-container: "#b3261e"
  tertiary: "#ffc940"
  tertiary-bright: "#ffd86b"
  tertiary-container: "#fff2c2"
  tertiary-tint: "#fff8df"
  on-tertiary-container: "#7a4800"
  peach: "#ff9c8f"
  peach-container: "#ffebe7"
  peach-tint: "#fff3f0"
  matcha: "#3ba368"
  matcha-container: "#dff5e8"
  matcha-tint: "#effaf3"
  on-matcha-container: "#1b603a"
  background: "#fffbf3"
  surface: "#ffffff"
  surface-container: "#fff1db"
  on-surface: "#351f14"
  on-surface-variant: "#664836"
  on-surface-dim: "#6c4f3d"
  outline: "#a37f5c"
  outline-variant: "#f0dec2"
  outline-dim: "#e3c89e"
  error: "#8c1c15"
  error-container: "#ffe7e3"
```

## Typography

**Display Font:** `"Fraunces Variable", Georgia, serif` (self-hosted via `@fontsource-variable/fraunces` in `@packages/ui/src/fonts.css`, loading full `wght`, `opsz`, `SOFT`, and `WONK` axes for `latin` and `latin-ext`). Every `h1`–`h4` and display figure sets `font-variation-settings: "SOFT" 100, "WONK" 1` with tight tracking (`-0.024em`) for plush, expressive warmth. Testimonial blockquotes also use Fraunces (without exaggerated sizing) to evoke personal editorial pull quotes.

**Body & UI Font:** `"Plus Jakarta Sans Variable", system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif` (self-hosted via `@fontsource-variable/plus-jakarta-sans`, weights `200..800`). Clean, friendly geometric sans-serif that keeps navigation, descriptions, pricing metadata, and forms crisp and effortless to scan.

**Chinese & Pinyin Script Handling:** Embedded Traditional Chinese (`lang="zh-Hant"`) uses `"Noto Sans TC", "PingFang TC", "Microsoft JhengHei", sans-serif` (`.bc-font-cjk`); Simplified Chinese (`lang="zh-Hans"`) switches to `"Noto Sans SC", "PingFang SC", "Microsoft YaHei", sans-serif`. Because the bundled variable fonts omit third-tone Pinyin letters (`ǎ`, `ǐ`), standalone Pinyin lines fall back intentionally to `system-ui, sans-serif` so tone marks stay uniform across the entire syllable.

### Hierarchy & Fluid Scale (`@packages/ui/src/tokens.css`)

The YAML tokens capture the canonical desktop sizes; on the website, display and lead sizes scale smoothly from mobile to desktop via CSS `clamp()`:

- **Display (`--text-5xl`):** `clamp(2.35rem, 1.82rem + 2.2vw, 3.35rem)`, weight `700`, line-height `1.08` — home hero `<h1>` (supports `.bc-highlight` sunny mango underline).
- **Headline Large (`--text-4xl`):** `clamp(2.125rem, 1.7rem + 1.8vw, 3rem)`, weight `700`, line-height `1.12` — interior page `<h1>` (`.bc-page-title`) and 404/error headings.
- **Headline Medium (`--text-3xl`):** `clamp(1.75rem, 1.48rem + 1.1vw, 2.25rem)`, weight `700`, line-height `1.28` — `SectionHeader` titles and `BookingCta` headlines.
- **Headline Small (`--text-2xl`):** `clamp(1.375rem, 1.22rem + 0.65vw, 1.625rem)`, weight `700`, line-height `1.28` — pricing tier names, `/classes` editorial row titles, and legal headings.
- **Title Medium (`--text-xl`):** `clamp(1.1875rem, 1.1rem + 0.35vw, 1.25rem)`, weight `700`, line-height `1.28` — pathway/pillar headings, featured topic cards, video titles, app strip title, and desktop header brand lockup.
- **Body Large (`--text-lg`):** `clamp(1.0625rem, 1rem + 0.25vw, 1.125rem)`, weight `400`, line-height `1.65` — hero leads, page leads, section descriptions, and testimonial quotes.
- **Body Medium (`--text-base`):** `1rem`, weight `400`, line-height `1.5` (`1.65` in editorial prose) — default body text, topic descriptions, accordion answers, and form fields.
- **Body Small (`--text-sm`):** `0.875rem`, weight `400`, line-height `1.65` — card summaries, pricing notes, video subtitles, and footer links.
- **Labels & Eyebrows:** `label-lg` (`1rem`, `700`, `1.25`) for buttons and accordion triggers; `label-md` (`0.875rem`, `600`, `1.3`) for navigation links and hero meta highlights; `label-sm` (`0.75rem`, `700`, `1.3`, `0.03em`) for badges, greeting subtext, and legal metadata; `eyebrow` (`0.75rem`, `800`, `1.3`, `0.14em`, uppercase, `#b3261e`) for every section kicker.

```yaml
typography:
  headline-display:
    fontFamily: '"Fraunces Variable", Georgia, serif'
    fontSize: 3.35rem
    fontWeight: 700
    lineHeight: 1.08
    letterSpacing: -0.024em
    fontVariation: '"SOFT" 100, "WONK" 1'
  headline-lg:
    fontFamily: '"Fraunces Variable", Georgia, serif'
    fontSize: 3rem
    fontWeight: 700
    lineHeight: 1.12
    letterSpacing: -0.024em
    fontVariation: '"SOFT" 100, "WONK" 1'
  headline-md:
    fontFamily: '"Fraunces Variable", Georgia, serif'
    fontSize: 2.25rem
    fontWeight: 700
    lineHeight: 1.28
    letterSpacing: -0.024em
    fontVariation: '"SOFT" 100, "WONK" 1'
  headline-sm:
    fontFamily: '"Fraunces Variable", Georgia, serif'
    fontSize: 1.625rem
    fontWeight: 700
    lineHeight: 1.28
    letterSpacing: -0.024em
    fontVariation: '"SOFT" 100, "WONK" 1'
  title-md:
    fontFamily: '"Fraunces Variable", Georgia, serif'
    fontSize: 1.25rem
    fontWeight: 700
    lineHeight: 1.28
    letterSpacing: -0.024em
    fontVariation: '"SOFT" 100, "WONK" 1'
  body-lg:
    fontFamily: '"Plus Jakarta Sans Variable", system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
    fontSize: 1.125rem
    fontWeight: 400
    lineHeight: 1.65
  body-md:
    fontFamily: '"Plus Jakarta Sans Variable", system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
    fontSize: 1rem
    fontWeight: 400
    lineHeight: 1.5
  body-sm:
    fontFamily: '"Plus Jakarta Sans Variable", system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
    fontSize: 0.875rem
    fontWeight: 400
    lineHeight: 1.65
  label-lg:
    fontFamily: '"Plus Jakarta Sans Variable", system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
    fontSize: 1rem
    fontWeight: 700
    lineHeight: 1.25
  label-md:
    fontFamily: '"Plus Jakarta Sans Variable", system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
    fontSize: 0.875rem
    fontWeight: 600
    lineHeight: 1.3
  label-sm:
    fontFamily: '"Plus Jakarta Sans Variable", system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
    fontSize: 0.75rem
    fontWeight: 700
    lineHeight: 1.3
    letterSpacing: 0.03em
  eyebrow:
    fontFamily: '"Plus Jakarta Sans Variable", system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
    fontSize: 0.75rem
    fontWeight: 800
    lineHeight: 1.3
    letterSpacing: 0.14em
  cjk-traditional:
    fontFamily: '"Noto Sans TC", "PingFang TC", "Microsoft JhengHei", sans-serif'
    fontSize: 0.875rem
    fontWeight: 700
    lineHeight: 1.3
```

## Layout

Layout follows a 4px (`0.25rem`) spacing scale (`--space-1` through `--space-24`) inside centered max-width containers with generous section breathing room (`@apps/web/src/styles/layout.css`, `@apps/web/src/styles/pages.css`).

### Containers, Breakpoints & Band Cadence

- **Container widths:** `--container-wide` (`72rem` / `1152px`) for marketing sections, header, and footer; `.bc-container--reading` (`56rem` / `896px`) for video showcases and legal copy; `--container-narrow` (`48rem` / `768px`) for FAQs and focused reading; `.bc-page-header` / `.bc-section-header` cap headline blocks at `44rem`.
- **Responsive breakpoints & horizontal gutters:** Inline container padding steps from `1.25rem` on mobile to `1.5rem` at `640px` and `2rem` at `1024px`. Navigation switches from the mobile drawer to horizontal desktop nav at `768px`.
- **Alternating band rhythm:** Pages open with a warm sunny radial-gradient hero or header (`.bc-hero-band` or `.bc-page-header-wrap--sunny`), then alternate between cream (`#fffbf3`) sections and peach-tinted bands (`.bc-section--tinted`) bridged seamlessly by `WaveDivider` SVGs (`flip` on bottom edge). Vertical section padding scales from `3.5rem` (mobile) -> `4rem` (`640px`) -> `5rem` (`1024px`).
- **Recurring grids:**
  - **Hero & About Hero:** 12-column grid at `1024px` (`7` columns copy, `5` columns portrait visual, `3rem` gap).
  - **Pathways, Pillars, Featured Topics & Lesson Packages:** 3 equal columns at `768px` (`1.25rem`–`1.5rem` gap).
  - **Start Here Intro Pricing & Student Stories:** 2 equal columns at `768px` (`1.25rem`–`1.5rem` gap).
  - **Classes Editorial List:** Asymmetric horizontal rows (`14rem 1fr` at `768px`, `16rem 1fr` at `1024px`) pairing `4:3` gouache thumbnails with descriptions.

```yaml
spacing:
  space-1: 0.25rem
  space-2: 0.5rem
  space-3: 0.75rem
  space-4: 1rem
  space-5: 1.25rem
  space-6: 1.5rem
  space-7: 1.75rem
  space-8: 2rem
  space-10: 2.5rem
  space-12: 3rem
  space-14: 3.5rem
  space-16: 4rem
  space-20: 5rem
  space-24: 6rem
  container-narrow: 48rem
  container-reading: 56rem
  container-wide: 72rem
  sm:
    margin: 1.25rem
    gutter: 1.25rem
    columns: 1
  md:
    margin: 1.5rem
    gutter: 1.5rem
    columns: 3
  lg:
    margin: 2rem
    gutter: 3rem
    columns: 12
```

## Elevation & Depth

Depth combines **sunlit tonal layering** (cream `#fffbf3` -> tinted cream `#fff1db` -> white `#ffffff` cards) with **warm espresso/caramel ambient shadows** and **tactile 3D button lips** (`@packages/ui/src/tokens.css`).

### Shadow Vocabulary

- **Hairline lift (`--shadow-xs`):** `0 1px 3px rgba(53, 31, 20, 0.06)` — resting default cards, accordion rows, brand mascot circles, and mobile menu trigger.
- **Soft card lift (`--shadow-sm`):** `0 2px 4px rgba(53, 31, 20, 0.05), 0 8px 18px -6px rgba(148, 86, 19, 0.14)` — pathway cards, topic cards, testimonials, app strip, and hovered accordion items.
- **Raised panel (`--shadow-md`):** `0 2px 6px rgba(53, 31, 20, 0.05), 0 14px 30px -12px rgba(148, 86, 19, 0.18)` — elevated pricing cards, `YouTubeFacade` panels, and hero bilingual greeting pills.
- **Featured lift (`--shadow-lg`):** `0 4px 10px rgba(53, 31, 20, 0.06), 0 20px 42px -14px rgba(148, 86, 19, 0.24)` — hovered interactive cards, rotated Polaroid portraits, mobile navigation drawer, and focused skip links.
- **Sunny mango glow (`--shadow-mango`):** `0 2px 6px rgba(200, 125, 40, 0.1), 0 14px 32px -12px rgba(255, 190, 48, 0.34)` — highlighted 10-Class Pack card and final `BookingCta` box.
- **Tactile button lips:**
  - `--shadow-coral`: `0 4px 0 #a8251a, 0 10px 22px -6px rgba(216, 57, 43, 0.34)` (lifts to `0 5px 0 #962016` on `:hover`, presses to `0 1px 0 #a8251a` on `:active`).
  - `--shadow-btn-primary`: `0 4px 0 #6e3d0b, 0 10px 20px -6px rgba(148, 86, 19, 0.28)` (presses to `0 1px 0 #6e3d0b` on `:active`).
  - `--shadow-btn-secondary`: `0 3px 0 #e6cfa9, 0 6px 14px -6px rgba(53, 31, 20, 0.1)`.

**The Warm Shadow Rule.** Every ambient shadow is tinted with Warm Espresso (`rgba(53, 31, 20, ...)`) or Honey Caramel (`rgba(148, 86, 19, ...)`) so elevated cards glow warmly against cream rather than casting muddy gray smears.

## Shapes

The shape language is **organically rounded and pill-forward**, inspired by boba pearls, rounded hand-cut stationery, and gentle coastal waves (`@packages/ui/src/tokens.css`, `@packages/ui/src/components.css`). Sharp `0px` corners are never used on interactive elements or content containers.

- **Full pill (`full`, `9999px`):** All `.bc-btn` variants, `.bc-badge` tags, desktop nav links, brand mascot circles, student avatars, hero greeting pills, video play buttons, decorative floating bubbles, and accordion chevron discs.
- **Hero & card radii (`2xl` `1.75rem`, `3xl` `2.25rem`):** Standard `.bc-card` containers, Polaroid frames, pathway/pillar cards, topic cards, testimonials, and video panels use `1.75rem`; hero-scale `BookingCta` banners step up to `2.25rem`.
- **Concentric nested radii (`lg` `1.125rem`, `xl` `1.375rem`):** Accordion items and editorial class thumbnails use `1.375rem`; inner portrait photos inside padded `1.75rem` Polaroid frames, mobile drawer links, and app-strip thumbnails step down to `1.125rem` to keep inner/outer corners visually concentric.
- **Form controls & notices (`md` `0.75rem`):** Text inputs, choice option cards, and alert/success notices use `0.75rem` so multi-line forms stay structured and easy to scan.
- **Organic band dividers:** `WaveDivider` (`@apps/web/src/components/WaveDivider.tsx`) softens every transition into and out of `.bc-section--tinted` bands using a responsive `1440x56` (`clamp(1.75rem, 3.2vw, 3rem)` tall) SVG wave.

```yaml
rounded:
  md: 0.75rem
  lg: 1.125rem
  xl: 1.375rem
  2xl: 1.75rem
  3xl: 2.25rem
  full: 9999px
```

## Motion & Micro-interaction

Motion feels **buoyant, immediate, and playful** without ever delaying navigation or reading (`@packages/ui/src/tokens.css`, `@packages/ui/src/components.css`, `@apps/web/src/styles/pages.css`):

- **Crisp state change (`state-change`, `150ms`, `cubic-bezier(0.22, 1, 0.36, 1)`):** Background, border, and color shifts on nav links, inline links, form inputs, and accordion triggers settle cleanly with zero overshoot.
- **Bouncy tactile feedback (`tactile-bounce`, `240ms`, `cubic-bezier(0.34, 1.56, 0.64, 1)`):**
  - Coral and primary buttons lift `translateY(-2px) scale(1.015)` on `:hover` and press down `translateY(2px) scale(0.99)` into their lip on `:active`.
  - Interactive cards, pathways, topics, and testimonials rise `-3px` to `-4px` on hover while topic images gently zoom (`scale(1.04)` over `240ms ease-out`).
  - Polaroid portraits un-tilt from `1.75deg` (Home) or `-1.5deg` (About) to `0deg translateY(-4px)` on hover; brand mascot circles tilt `-10deg scale(1.1)`; pathway arrows nudge `translateX(4px)`; accordion chevrons spring-rotate `180deg`.
- **Ambient life (`mascot-bob`, `3600ms`; `bubble-float`, `6000ms`):** Subtle infinite bobbing (`-5px`, `-2deg`) on featured `BobaMascot` instances (`.bc-mascot--bob`) and staggered slow floating (`-8px`, `scale(1.03)`) on the three hero decorative bubbles (`.bc-bubble--1/2/3`). Keep ambient loops sparse and away from dense forms or body reading areas.
- **Reduced motion:** A global `@media (prefers-reduced-motion: reduce)` rule in `@packages/ui/src/tokens.css` collapses every animation and transition duration to `0.01ms` and disables smooth scrolling.

```yaml
motion:
  state-change:
    duration: 150ms
    delay: 0ms
    timingFunction: cubic-bezier(0.22, 1, 0.36, 1)
  tactile-bounce:
    duration: 240ms
    delay: 0ms
    timingFunction: cubic-bezier(0.34, 1.56, 0.64, 1)
  mascot-bob:
    duration: 3600ms
    delay: 0ms
    timingFunction: ease-in-out
  bubble-float:
    duration: 6000ms
    delay: 0ms
    timingFunction: ease-in-out
```

## Voice & Content Strategy

All site copy is warm, personal English (`<html lang="en">`) punctuated by approachable Taiwanese Mandarin greetings (`@apps/web/src/data/content.ts`).

- **Tone of voice:** Upbeat, encouraging, and genuinely conversational—speaking directly from Ines as a tutor, coach, and friend. Avoid corporate ed-tech buzzwords, pressure tactics, or unrealistic fluency claims.
- **Capitalization:** Title case on navigation links (`Classes`, `Pricing`, `About`) and marketing CTA buttons (`Book Free 30-Min Call`, `Explore Classes`, `Buy 10-Class Pack`, `See All 5 Focus Areas`); sentence case on page headlines, descriptions, testimonials, FAQs, and form labels.
- **Terminology:** Always refer to the teacher by name as **Ines** (never "our tutors" or "teaching team"—Ines is the sole teacher and administrator). Call the core offering **1-on-1 Mandarin classes** and **lesson packages**, and name scripts explicitly as **Traditional** and **Simplified Chinese**.
- **Action labels & external indicators:** Use specific verb-object CTA labels naming the outcome (`Book Free Call`, `Book Trial Class`, `Play Video`) rather than generic labels (`Submit`, `Learn More`). Append `↗` (`aria-hidden="true"`) to external links (YouTube, Instagram, LinkedIn, Learning App) and `→` to internal pathway links.
- **Numbers, pricing & Chinese phrases:** Express transparent USD pricing (`Free`, `$20`, `$35`, `$300 total · Valid 6 months`) and hyphenated durations (`30-minute`, `50-minute`). Always wrap inline Chinese text with `lang="zh-Hant"` or `lang="zh-Hans"` and `.bc-font-cjk`.

## Components

Core primitives live in `@packages/ui/src/components.css` and `@packages/ui/src/index.ts`; composed website sections live in `@apps/web/src/styles/sections.css` and `@apps/web/src/styles/pages.css`.

### Buttons (`buttonClasses` — `.bc-btn`)

Tactile pill buttons with a bottom 3D lip and spring hover/active feedback. Sizes: `sm` (`min-height: 2.35rem`, `0.5rem 1.2rem`), `md` (`min-height: 2.75rem`, `0.65rem 1.5rem`), and `lg` (`min-height: 3.2rem`, `0.875rem 1.95rem`).

- **Coral CTA (`button-coral`, `.bc-btn--coral`):** Juicy Coral (`#d8392b`) fill, white text, `--shadow-coral`; hovers to `#bc2c20` (`button-coral-hover`). Reserved for primary conversion actions (`Book Free 30-Min Call`, highlighted 10-Class Pack CTA, header CTA).
- **Primary (`button-primary`, `.bc-btn--primary`):** Honey Caramel (`#945613`) fill, white text, `--shadow-btn-primary`; hovers to `#7c460e` (`button-primary-hover`). Used for form submissions (`SubmitButton` in `/buy/$id` and companion portals).
- **Secondary (`button-secondary`, `.bc-btn--secondary`):** White (`#ffffff`) surface, espresso text (`#351f14`), `--color-border-strong` border, `--shadow-btn-secondary`; hovers to Sunny Mango tint (`#fff8df`) with mango border (`button-secondary-hover`). Used for secondary exploration (`Explore Classes`, `See Pricing`, non-highlighted packages).
- **Disabled & focus:** `:disabled` sets `opacity: 0.52; pointer-events: none`; busy forms use `aria-disabled="true"` (`opacity: 0.75; cursor: progress`); `:focus-visible` draws `2px solid #d8392b` with `2px` offset.

### Cards (`Card` — `.bc-card` & Thematic Section Cards)

Generously rounded (`1.75rem`) cards with `1.5rem` (`1.75rem` at `>= 640px`) padding and `1px solid #f0dec2` borders.

- **Default (`card-default`) & Elevated (`.bc-card--elevated`):** Crisp white surface with `--shadow-xs` or `--shadow-md` (standard pricing tiers, testimonials, topic previews).
- **Highlighted (`card-highlighted`, `.bc-card--highlighted`):** Sunny Mango-to-peach-tint gradient (`155deg`), mango-blended border, and `--shadow-mango` spotlighting the recommended 10-Class Pack.
- **Consultation (`card-consultation`, `.bc-pricing__card--consultation`):** Blossom Peach tint (`#fff3f0`) fading to white for the free 30-minute intro call card.
- **Pathway & Pillar Cards (`.bc-pathways__item`, `.bc-pillars__item`):** Three-column cards with Mango / Peach / Matcha top-left washes, circular Fraunces step numbers (`2.75rem`), and `BobaMascot` companions.
- **Interactive (`.bc-card--interactive`):** Lifts `-4px` with `--shadow-lg` and mango border highlight on hover.

### Badges (`Badge` — `.bc-badge`)

Pill tags (`0.3rem 0.85rem`, `label-sm`) pairing pastel soft fills with WCAG AA dark ink and subtle tinted borders:

- **Mango (`badge-mango`):** `#fff2c2` / `#7a4800` — beginner tags, featured topics, and testimonials.
- **Coral (`badge-coral`):** `#ffe7e3` / `#b3261e` — most popular tier (`Most Popular`) and focus tags.
- **Matcha (`badge-matcha`):** `#dff5e8` / `#1b603a` — free intro (`Free · No Obligation`) and best-value tier (`Best Value`).
- **Caramel (`badge-caramel`):** `#fbe8ce` / `#764615` — flexible starter packages and topic tags.

### Navigation (`SiteHeader` & `SiteFooter`)

- **SiteHeader (`site-header`, `.bc-header`):** Sticky frosted cream bar (`color-mix(in srgb, #fffbf3 92%, transparent)` with `12px` backdrop blur), brand pill with rotating mango `BobaMascot` circle, pill nav links with `#fff2c2` active fill (`nav-link-active`, `[aria-current="page"]`), coral `Book Free Call` CTA, and a `2.75rem` circular mobile drawer toggle below `768px`.
- **SiteFooter (`site-footer`, `.bc-footer`):** Warm cream-to-peach tinted footer band (`#fff1db` base) with brand lockup, grouped page and social/app links (accented `Learning App ↗` in `#b3261e`), and bottom copyright + legal row.

### Accordion (`Accordion` — `.bc-accordion`)

FAQ disclosures on `/pricing` with full keyboard roving (`ArrowUp`, `ArrowDown`, `Home`, `End`). Each `.bc-accordion__item` is a `1.375rem` white card; `accordion-trigger` hovers to `#fff8df` (`accordion-trigger-hover`) and transforms its circular `2rem` mango chevron into a rotated coral badge when open.

### Signature Website Components

- **Hero Polaroid & Greeting Pill (`hero-greeting`, `.bc-hero__portrait`, `.bc-hero__greeting`):** White padded `1.75rem` Polaroid frame tilted `1.75deg` (Home) or `-1.5deg` (About) over three floating ambient bubbles, overlaid with a frosted white bilingual greeting pill (`你好！`) and caption paired with a bobbing `BobaMascot`.
- **YouTubeFacade (`video-play`, `@apps/web/src/components/YouTubeFacade.tsx`):** Privacy-first `16:9` `.bc-panel` displaying a local poster, warm espresso scrim, dark pill badge (`rgba(53, 31, 20, 0.78)` with `#ffd86b` text), and coral pill play button that mounts `youtube-nocookie.com` only after click.
- **BookingCta (`cta-banner`, `@apps/web/src/components/BookingCta.tsx`):** Full-width `2.25rem`-radius mango-to-peach-to-cream banner with soft translucent corner circles, bobbing `BobaMascot`, large coral CTA, and underlined secondary class-booking link.
- **BobaMascot (`@packages/ui/src/components/BobaMascot.tsx`):** Single SVG sprite with four expressive moods (`waving`, `curious`, `happy`, `studying`).

### Order & Form Controls (`fields.tsx` — `.bc-field`, `.bc-choice`, `.bc-notice`)

Accessible `3rem`-tall (`48px`) form controls used on `/buy/$id`, `/book/$kind` and `/booking`, and shared with the portals:

- **Text Input (`input-default`, `.bc-field__input`):** White fill, `1px solid #a37f5c` border, `0.75rem` radius, `1rem` horizontal padding, coral caret; invalid state (`input-error`) highlights border and message in `#b3261e`.
- **Choice Field (`.bc-choice__option`):** `3rem` selectable radio cards with `0.75rem` radius; checked state draws an inset `1px` `#d8392b` ring.
- **Notices (`notice-problem`, `notice-success`, `notice-waiting`):** `0.75rem` banners (`#ffe7e3` / `#8c1c15` for alerts; `#dff5e8` / `#1b603a` for confirmations; `#fff2c2` / `#7a4800` for what isn't settled yet).
- **Time Picker (`.bc-picker`):** A month beside the times of the open day, or above them where it is narrow. Free days are `2.75rem` circles in `#fff2c2`, times are `3rem` boxes in `#fff8df` with a `0.75rem` radius. The chosen day and time are solid `#d8392b` with white text, and today is underlined. The timezone is one line with a button to change it.
- **Timeline (`.bc-timeline`):** Opens below the common times for every five-minute start. Free parts are `#dff5e8`, the rest is striped, and the lesson is a `#d8392b` block. A native range input lies over it.
- **Weekly booking (`.bc-weekly`):** Below the calendar, the first lesson is repeated on `2.75rem` weekday boxes that turn solid `#d8392b`. The calendar rings the other dates. All dates stand above the button, and one that can't be booked is a `#fff2c2` panel with its ways out.
- **Confirmation (`.bc-confirm`):** A `#fff2c2` panel with a `0.75rem` radius that takes the place of the form button. It lists what to check in plain words and puts the way back first.
- **Link Box (`.bc-link-box`):** A `#fff2c2` panel for a private link: a read-only field that selects itself, a copy button and a short hint. Used for one-time links in the admin portal and for a visitor's booking on `/booking`.
- **Checkout (`.bc-checkout`):** A form card beside a `21rem` summary card that stays in view from `1024px` and follows the form below that. Used wherever someone books or orders.

### Portal Pages (`apps/members`, `apps/admin`)

- **Shell:** The website's brand, sticky header and mango navigation pill, in the same `72rem` container. On phones the navigation is one line below the brand and scrolls sideways if needed. Each page begins with a sunny header (`.bc-portal-head`) that fades out, with the title, a link back and the main action.
- **Cards and columns:** Content sits in white cards (`.bc-portal-section`, `.bc-lessons`, `.bc-portal-card`). `.bc-columns` puts a wide and a narrow column beside each other and stacks them where they don't fit. An empty column leaves its room to the other one.
- **Lesson rows (`.bc-lesson-list`):** A calendar page (`.bc-leaf`) shows the day, followed by the time, state and actions. Screen readers get the full date in words.
- **Boba pearls (`.bc-pearls`):** One pearl for each lesson that is left in a package and a ring for each used one. Always beside the number in words.
- **Save bar (`.bc-save-bar`):** Stays at the bottom of long forms so that saving is never out of sight.

```yaml
components:
  button-coral:
    backgroundColor: "{colors.secondary}"
    textColor: "{colors.on-secondary}"
    typography: "{typography.label-lg}"
    rounded: "{rounded.full}"
    padding: 0.65rem
    height: 2.75rem
  button-coral-hover:
    backgroundColor: "{colors.secondary-hover}"
    textColor: "{colors.on-secondary}"
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    typography: "{typography.label-lg}"
    rounded: "{rounded.full}"
    padding: 0.65rem
    height: 2.75rem
  button-primary-hover:
    backgroundColor: "{colors.primary-hover}"
    textColor: "{colors.on-primary}"
  button-secondary:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.on-surface}"
    typography: "{typography.label-lg}"
    rounded: "{rounded.full}"
    padding: 0.65rem
    height: 2.75rem
  button-secondary-hover:
    backgroundColor: "{colors.tertiary-tint}"
    textColor: "{colors.on-surface}"
  card-default:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.on-surface}"
    rounded: "{rounded.2xl}"
    padding: 1.5rem
  card-highlighted:
    backgroundColor: "{colors.tertiary-tint}"
    textColor: "{colors.on-surface}"
    rounded: "{rounded.2xl}"
    padding: 1.5rem
  card-consultation:
    backgroundColor: "{colors.peach-tint}"
    textColor: "{colors.on-surface}"
    rounded: "{rounded.2xl}"
    padding: 1.5rem
  badge-mango:
    backgroundColor: "{colors.tertiary-container}"
    textColor: "{colors.on-tertiary-container}"
    typography: "{typography.label-sm}"
    rounded: "{rounded.full}"
    padding: 0.3rem
  badge-coral:
    backgroundColor: "{colors.secondary-container}"
    textColor: "{colors.on-secondary-container}"
    typography: "{typography.label-sm}"
    rounded: "{rounded.full}"
    padding: 0.3rem
  badge-matcha:
    backgroundColor: "{colors.matcha-container}"
    textColor: "{colors.on-matcha-container}"
    typography: "{typography.label-sm}"
    rounded: "{rounded.full}"
    padding: 0.3rem
  badge-caramel:
    backgroundColor: "{colors.primary-container}"
    textColor: "{colors.on-primary-container}"
    typography: "{typography.label-sm}"
    rounded: "{rounded.full}"
    padding: 0.3rem
  site-header:
    backgroundColor: "{colors.background}"
    textColor: "{colors.on-surface}"
    padding: 0.875rem
  nav-link-active:
    backgroundColor: "{colors.tertiary-container}"
    textColor: "{colors.on-surface}"
    typography: "{typography.label-md}"
    rounded: "{rounded.full}"
    padding: 0.5rem
  site-footer:
    backgroundColor: "{colors.surface-container}"
    textColor: "{colors.on-surface-variant}"
    typography: "{typography.body-sm}"
    padding: 2.5rem
  hero-greeting:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.on-secondary-container}"
    typography: "{typography.cjk-traditional}"
    rounded: "{rounded.full}"
    padding: 0.375rem
  cta-banner:
    backgroundColor: "{colors.tertiary-container}"
    textColor: "{colors.on-surface}"
    rounded: "{rounded.3xl}"
    padding: 2.5rem
  video-play:
    backgroundColor: "{colors.secondary}"
    textColor: "{colors.on-secondary}"
    typography: "{typography.label-md}"
    rounded: "{rounded.full}"
    padding: 0.75rem
    height: 2.9rem
  accordion-trigger:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.on-surface}"
    typography: "{typography.label-lg}"
    rounded: "{rounded.xl}"
    padding: 1rem
  accordion-trigger-hover:
    backgroundColor: "{colors.tertiary-tint}"
    textColor: "{colors.on-surface}"
  input-default:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.on-surface}"
    typography: "{typography.body-md}"
    rounded: "{rounded.md}"
    padding: 1rem
    height: 3rem
  input-error:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.on-secondary-container}"
    typography: "{typography.body-sm}"
    rounded: "{rounded.md}"
  notice-problem:
    backgroundColor: "{colors.error-container}"
    textColor: "{colors.error}"
    typography: "{typography.body-md}"
    rounded: "{rounded.md}"
    padding: 1rem
  notice-success:
    backgroundColor: "{colors.matcha-container}"
    textColor: "{colors.on-matcha-container}"
    typography: "{typography.body-md}"
    rounded: "{rounded.md}"
    padding: 1rem
  notice-waiting:
    backgroundColor: "{colors.tertiary-container}"
    textColor: "{colors.on-tertiary-container}"
    typography: "{typography.body-md}"
    rounded: "{rounded.md}"
    padding: 1rem
```

## Do's and Don'ts

### Do:

- **Do** build on the shared CSS tokens in `@packages/ui/src/tokens.css` and `.bc-*` BEM classes inside `@layer reset, tokens, base, components, layout` rather than introducing Tailwind or one-off hex literals.
- **Do** reserve Juicy Coral (`#d8392b`) for the single highest-priority CTA per view and `:focus-visible` rings, using white secondary pills for supporting navigation and Honey Caramel (`#945613`) for form submissions.
- **Do** pair soft pastel surfaces with their matching `*-ink` tokens (`#764615`, `#b3261e`, `#7a4800`, `#1b603a`) and keep form borders at `#a37f5c` to maintain WCAG AA contrast everywhere.
- **Do** alternate warm cream and `.bc-section--tinted` bands with `WaveDivider` transitions and sunny radial hero headers to preserve the website's buoyant editorial cadence.
- **Do** wrap embedded Chinese text with `lang="zh-Hant"` or `lang="zh-Hans"` and `.bc-font-cjk`, and use `system-ui, sans-serif` on Pinyin lines with third-tone marks (`ǎ`, `ǐ`).
- **Do** keep touch targets at least `2.75rem` (`44px`) on buttons and mobile links and `3rem` (`48px`) on form inputs, with stable `id` attributes on interactive controls.
- **Do** honor `prefers-reduced-motion: reduce` for every transition, spring bounce, and ambient loop.

### Don't:

- **Don't** place white text on bright decorative accents (`#c87d28`, `#ff5a4e`, `#ffc940`, `#ff9c8f`, `#3ba368`)—always step down to `#945613`, `#d8392b`, or `#1b603a`.
- **Don't** introduce pure black (`#000000`), cool slate grays, dark-mode surfaces, or sharp `0px` corners that clash with the sunlit cream-and-espresso identity.
- **Don't** cast cool gray/black drop shadows; keep all elevation tinted with Warm Espresso (`rgba(53, 31, 20, ...)`) or Honey Caramel (`rgba(148, 86, 19, ...)`).
- **Don't** embed third-party YouTube iframes directly on initial load—always use `YouTubeFacade` (`youtube-nocookie.com` on click) to preserve privacy and strict CSP.
- **Don't** use vague action labels like `"Submit"` or `"OK"`, or refer to multiple teachers/staff—Ines is always the sole teacher and administrator.
