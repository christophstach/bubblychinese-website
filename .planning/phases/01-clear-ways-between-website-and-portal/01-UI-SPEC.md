---
phase: 1
slug: clear-ways-between-website-and-portal
status: approved
reviewed_at: 2026-12-26T07:43:46Z
shadcn_initialized: false
preset: none
created: 2026-12-26
---

# Phase 1 — UI Design Contract

> Visual and interaction contract for Phase 1 ("Clear Ways Between Website and Portal"). Generated from `DESIGN.md`, `01-CONTEXT.md`, `.planning/REQUIREMENTS.md`, and the existing `@bubblychinese/ui` and `@bubblychinese/portal-ui` token and component stylesheets.

---

## Design System

| Property             | Value                                                                                                                                     | Source                                                                                            |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| Tool                 | `none` (custom `DESIGN.md` + `@bubblychinese/ui` + `@bubblychinese/portal-ui`)                                                            | Codebase scout (`components.json` absent; SolidJS 2.0 + plain modular CSS, no React, no Tailwind) |
| Preset               | not applicable                                                                                                                            | `DESIGN.md`                                                                                       |
| Styling architecture | Plain modular CSS using Cascade Layers (`@layer reset, tokens, base, components, layout`) and `.bc-*` BEM class names                     | `packages/ui/src/tokens.css`, `AGENTS.md`                                                         |
| Token source         | `packages/ui/src/tokens.css` (imported across `apps/web`, `apps/members`, `apps/admin`)                                                   | `DESIGN.md`                                                                                       |
| Component library    | `@bubblychinese/ui@0.0.1` + `@bubblychinese/portal-ui@0.0.1` (source-only workspace packages)                                             | `packages/ui/package.json`, `packages/portal-ui/package.json`                                     |
| Icon library         | Inline semantic SVGs (`BobaMascot` sprite, header menu/close icons, typographic directional glyphs `↗` / `←` marked `aria-hidden="true"`) | `DESIGN.md`, `SiteHeader.tsx`, `LessonList.tsx`                                                   |
| Display font         | `"Fraunces Variable", Georgia, serif` (`"SOFT" 100, "WONK" 1`, tracking `-0.024em`)                                                       | `packages/ui/src/tokens.css`                                                                      |
| Body & UI font       | `"Plus Jakarta Sans Variable", system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`                                      | `packages/ui/src/tokens.css`                                                                      |

---

## Spacing Scale

All spacing tokens derive from the 4px (`0.25rem`) scale in `packages/ui/src/tokens.css`, following an 8-point primary layout rhythm:

| Token | CSS Variable | Value             | Usage in Phase 1                                                                                                              |
| ----- | ------------ | ----------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `xs`  | `--space-1`  | `4px` (`0.25rem`) | Tight inline icon/arrow gaps, footer link row gap on mobile, portal nav tab gap                                               |
| `sm`  | `--space-2`  | `8px` (`0.5rem`)  | Badge clusters, label-to-value gaps, nav link vertical padding                                                                |
| `md`  | `--space-4`  | `16px` (`1rem`)   | Default card internal section gaps (`.bc-portal-section`), header inner gap, DayLeaf-to-text gap, nav link horizontal padding |
| `lg`  | `--space-6`  | `24px` (`1.5rem`) | Desktop portal column & card stack gaps (`>= 640px`), container horizontal padding at `640px`, footer nav group gap           |
| `xl`  | `--space-8`  | `32px` (`2rem`)   | Container horizontal padding at `1024px`, portal head vertical padding at `>= 640px`, footer bottom margin                    |
| `2xl` | `--space-12` | `48px` (`3rem`)   | Major band breathing room                                                                                                     |
| `3xl` | `--space-16` | `64px` (`4rem`)   | Portal main bottom clearance (`.bc-portal-main`), footer top margin                                                           |

### Phase 1 Spacing & Touch Target Exceptions

| Element                                     | Rule                                                                                                                                                                                                                                                                                                                                       | Rationale                                                                                                                                        |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Mobile container padding (`< 640px`)        | `--space-5` (`20px`)                                                                                                                                                                                                                                                                                                                       | Existing `.bc-container` mobile gutter in `portal.css` and `layout.css`                                                                          |
| Portal card padding                         | `--space-5` (`20px`) mobile, `--space-7` (`28px`) at `>= 640px`                                                                                                                                                                                                                                                                            | Existing `.bc-portal-section` rule in `packages/portal-ui/src/portal.css`                                                                        |
| Touch targets (interactive links & buttons) | Minimum `44px` (`2.75rem`) height on all mobile interactive elements (`#mobile-menu-toggle`, `#mobile-nav-link-signin`, `#footer-link-signin`, `.bc-portal-nav a`, `.bc-text-button`, `.bc-btn--md`) and `44px` hit target on desktop `#header-link-signin` via `border-block: 0.25rem solid transparent` + `background-clip: padding-box` | `DESIGN.md` Do's & WCAG 2.5.5 / mobile usability on `390px` phones and `768px` tablets                                                           |
| Footer link column gap                      | `--space-5` (`20px`) horizontal gap on `.bc-footer__links` (`gap: var(--space-1) var(--space-5)`)                                                                                                                                                                                                                                          | Preserves existing footer link horizontal spacing in `apps/web/src/styles/sections.css` while tightening row gap for `44px` vertical tap targets |
| Calendar leaf (`DayLeaf`)                   | Fixed width `60px` (`3.75rem`)                                                                                                                                                                                                                                                                                                             | Existing `.bc-leaf` in `packages/portal-ui/src/portal.css`                                                                                       |
| Max container width                         | `--container-wide`: `1152px` (`72rem`)                                                                                                                                                                                                                                                                                                     | Shared by website header/footer and portal shell                                                                                                 |

---

## Typography

Phase 1 authors exactly 4 core typographic sizes and 2 font weights (`400` Regular, `700` Bold), matching `packages/ui/src/tokens.css` and `DESIGN.md`. Pre-existing navigation and text-button selectors (`.bc-header__nav-link` — reused by `#header-link-signin`, `.bc-header__drawer-link`, `.bc-portal-nav a`, `.bc-text-button`) retain their established `600` weight from `sections.css` / `components.css` / `portal.css` without authoring any new `600` weight rules so untouched chrome stays visually uniform.

| Role           | Token / Selector                                                                 | Font Family                                            | Size                                                       | Weight                                             | Line Height                       | Usage in Phase 1                                                                                |
| -------------- | -------------------------------------------------------------------------------- | ------------------------------------------------------ | ---------------------------------------------------------- | -------------------------------------------------- | --------------------------------- | ----------------------------------------------------------------------------------------------- |
| Page Display   | `--text-3xl` (`.bc-portal-title`)                                                | Fraunces Variable (`"SOFT" 100, "WONK" 1`, `-0.024em`) | `28px`–`36px` (`clamp(1.75rem, 1.48rem + 1.1vw, 2.25rem)`) | `700`                                              | `1.28` (`--leading-snug`)         | Student portal `<h1>` (`Home`)                                                                  |
| Card Heading   | `.bc-portal-section h2`                                                          | Fraunces Variable (`"SOFT" 100, "WONK" 1`, `-0.024em`) | `22px` (`1.375rem`)                                        | `700`                                              | `1.28` (`--leading-snug`)         | `Next lesson`, `Lessons`, `Waiting for your payment`, `Your details`                            |
| Body & Actions | `--text-base` (`body`, `.bc-btn--md`, `.bc-next-lesson__when`)                   | Plus Jakarta Sans Variable                             | `16px` (`1rem`)                                            | `400` (body) / `700` (buttons, lesson time `<h3>`) | `1.5` (body) / `1.25` (buttons)   | Empty state copy, lesson time range (`tabular-nums`), Zoom CTA, Book a lesson CTA, drawer links |
| Meta & Chrome  | `--text-sm` (`.bc-footer__link`, `.bc-next-lesson__meta`, `.bc-portal-facts dt`) | Plus Jakarta Sans Variable                             | `14px` (`0.875rem`)                                        | `400` (meta) / `700` (active nav, footer accent)   | `1.5` (meta) / `1.3` (nav labels) | Footer links, timezone note, additional lessons note, package details, profile labels           |

_Sub-role inherited from existing primitives:_ `.bc-badge` and `.bc-leaf` keep `12px` (`0.75rem`, weight `700`, line-height `1.3`–`1.4`) from `packages/ui/src/components.css` and `packages/portal-ui/src/portal.css`.

---

## Color

Sunlit light-mode palette (`color-scheme: light`) anchored on warm cream and roasted espresso ink (`packages/ui/src/tokens.css`, `DESIGN.md`). Zero pure black (`#000000`) and zero cool gray neutrals.

### 60 / 30 / 10 Distribution

| Share   | Role                                    | Hex / CSS Token                                                                                                                                                                                                                                                           | Applied To                                                                                                                                                                                                                                                                                                                                        |
| ------- | --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **60%** | Dominant surface                        | `#fffbf3` (`--color-cream`) canvas & `#ffffff` (`--color-surface`) cards                                                                                                                                                                                                  | Page canvas across `apps/web` and `apps/members`; elevated `.bc-portal-section` cards and `#mobile-nav-drawer` panel                                                                                                                                                                                                                              |
| **30%** | Secondary surfaces, borders & ink       | `#fff1db` (`--color-cream-muted`), `#fff2c2` (`--color-mango-soft`), `#fff8df` (`--color-mango-tint`), `#f0dec2` (`--color-border`), `#e3c89e` (`--color-border-strong`), `#351f14` (`--color-ink`), `#664836` (`--color-ink-secondary`), `#6c4f3d` (`--color-ink-muted`) | `SiteFooter` gradient band, active nav pills (`[aria-current="page"]`), `DayLeaf` weekday header, `PackageList` cards, quiet link hover fills, card borders, warm espresso typography                                                                                                                                                             |
| **10%** | Primary conversion accent — Juicy Coral | `#d8392b` (`--color-coral-dark`), hover `#bc2c20` (`--color-coral-hover`), text `#ffffff`                                                                                                                                                                                 | **Reserved exclusively for:** (1) `#header-cta-book` / `#mobile-nav-cta-book` on website, (2) `#home-next-zoom` (`Open Zoom ↗`) on portal Home when an upcoming lesson has a Zoom link, OR `#home-next-book` (`Book your next lesson`) when no upcoming lesson is booked, (3) global `:focus-visible` outline (`2px solid #d8392b`, `2px` offset) |

### Supporting Semantic Brand Roles

| Role                                          | Tokens                                                                       | Usage in Phase 1                                                                                                                                                   |
| --------------------------------------------- | ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Secondary primary-tier action (Honey Caramel) | `#945613` (`--color-caramel-dark`) fill / `#7c460e` hover / `#ffffff` text   | `#profile-book-link` (`Book a lesson`) in the `Lessons` card                                                                                                       |
| Inline text-button action (Caramel Ink)       | `#764615` (`--color-caramel-ink`) on `#ffffff`                               | `#home-all-lessons` (`All lessons`), `#profile-packages-link` (`Buy a package`), `#packages-back` (`← Home`)                                                       |
| Status — Confirmed / Booked (Matcha)          | `#dff5e8` (`--color-matcha-soft`) bg / `#1b603a` (`--color-matcha-ink`) text | `LessonState` badge for `Booked`                                                                                                                                   |
| Status — Pending / Waiting (Mango)            | `#fff2c2` (`--color-mango-soft`) bg / `#7a4800` (`--color-mango-ink`) text   | `LessonState` badges (`Being confirmed`, `New time being confirmed`, `Cancellation being confirmed`, `Payment open`), `<ExpiryNotice />` (`Notice tone="waiting"`) |
| Status — Error / Problem (Coral Soft)         | `#ffe7e3` (`--color-coral-soft`) bg / `#8c1c15` text                         | `<Unavailable />` (`Notice tone="problem"`), sign-out error banner                                                                                                 |

### WCAG AA Contrast Compliance (>= 4.5:1 Verified Pairings)

| Foreground                          | Background                         | Pairing Role                                                     | Requirement           |
| ----------------------------------- | ---------------------------------- | ---------------------------------------------------------------- | --------------------- |
| `#351f14` (`--color-ink`)           | `#ffffff` / `#fffbf3` / `#fff2c2`  | Primary headings, active nav, hover text                         | >= 4.5:1 (passes AAA) |
| `#664836` (`--color-ink-secondary`) | `#ffffff` / `#fffbf3` / `#fff1db`  | Quiet `"Sign in"` links, footer links, timezone note, empty copy | >= 4.5:1              |
| `#764615` (`--color-caramel-ink`)   | `#ffffff`                          | `.bc-text-button` (`All lessons`, `Buy a package`)               | >= 4.5:1              |
| `#ffffff`                           | `#d8392b` (`--color-coral-dark`)   | `Open Zoom ↗`, `Book your next lesson`, `Book Free Call`         | >= 4.5:1              |
| `#ffffff`                           | `#945613` (`--color-caramel-dark`) | `Book a lesson` primary button                                   | >= 4.5:1              |
| `#1b603a` / `#7a4800` / `#8c1c15`   | `#dff5e8` / `#fff2c2` / `#ffe7e3`  | Status badges and problem/waiting notices                        | >= 4.5:1              |

---

## Component Inventory

Enumerated by `ls -1 packages/ui/src/components/*.tsx packages/portal-ui/src/*.tsx | wc -l` — 26 components — `@bubblychinese/ui@0.0.1` (10) + `@bubblychinese/portal-ui@0.0.1` (16) — 2026-12-26.

_Non-exhaustive list of known-good primitives used in Phase 1 (other primitives in `@bubblychinese/ui` and `@bubblychinese/portal-ui` remain available as needed):_

| Component / Helper                                    | Package / Location                           | Role in Phase 1                                                                                   |
| ----------------------------------------------------- | -------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `buttonClasses`                                       | `@bubblychinese/ui`                          | Tactile pill button classes (`coral`, `primary`, `secondary`; `sm`, `md`)                         |
| `Badge`                                               | `@bubblychinese/ui`                          | Status pills inside `LessonState` (`matcha`, `mango`, `coral`, `caramel`)                         |
| `Notice`                                              | `@bubblychinese/ui`                          | Waiting (`ExpiryNotice`) and problem (`Unavailable`) status banners                               |
| `BobaMascot`                                          | `@bubblychinese/ui`                          | Header and footer brand avatar sprites                                                            |
| `SignedInPage` & `Unavailable`                        | `@bubblychinese/portal-ui`                   | Portal header/nav shell (rename tab 1 to `"Home"`), loading `.bc-skeleton` and error retry banner |
| `DayLeaf` & `LessonTime`                              | `@bubblychinese/portal-ui`                   | Calendar page visual (`aria-hidden="true"`) + accessible full date and tabular clock range        |
| `LessonState`                                         | `@bubblychinese/portal-ui`                   | Lesson kind label + status `Badge` + optional `Payment open` badge                                |
| `PackageList`                                         | `@bubblychinese/portal-ui`                   | Remaining lessons, `.bc-pearls` visualization, and validity date range                            |
| `ProfileView`                                         | `@bubblychinese/portal-ui`                   | Student Name & Email definition list (`.bc-portal-facts`)                                         |
| `SiteHeader` & `SiteFooter`                           | `apps/web/src/components/`                   | Modified in Phase 1 to expose `"Sign in"` on desktop, mobile drawer, and footer                   |
| `NextLesson` _(new)_                                  | `apps/members/src/components/NextLesson.tsx` | New start-page card backed by `createCached(["lessons"], portalClient.lessons)`                   |
| `ExpiryNotice`, `MyPackages`, `OpenOrders`, `BuyLink` | `apps/members/src/components/`               | Existing student portal sections composed on Home (`/`)                                           |

---

## Surface 1: Website Header & Footer Sign-In Entry (`NAV-01`)

### Destination & Navigation Semantics

- **URL source:** `getMembersUrl()` from `apps/web/src/lib/env.ts` (never hardcode the domain).
- **Link element:** Standard `<a href={membersUrl}>` opening in the **same tab** (no `target="_blank"`, no `↗` glyph), consistent with `BookingCta.tsx`. Signed-out students redirect to `/login`; signed-in students land directly on portal Home (`/`).
- **Exact label:** `"Sign in"` in all three entry points (`SiteHeader` desktop, `SiteHeader` mobile drawer, `SiteFooter`) so students see one consistent term everywhere and never confuse it with `"Learning App ↗"`.

### 1.1 `SiteHeader` — Desktop & Tablet (`>= 768px`)

- **Placement:** Inside `.bc-header__actions`, immediately **before** `<span class="bc-header__desktop-cta">` (`#header-cta-book`). Keeps `"Book Free Call"` as the sole Juicy Coral primary CTA in the header.
- **Element & ID:** `<a id="header-link-signin" href={membersUrl} class="bc-header__nav-link bc-header__signin">Sign in</a>`
- **CSS rules (`apps/web/src/styles/sections.css`, inside `@layer components`):**
  - Reuses `.bc-header__nav-link` for typography, pill shape, color, and hover transition (authoring zero new `font-weight: 600` rules in Phase 1). `.bc-header__signin` adds layout, responsive visibility, and touch-target geometry only:
  - Default (`< 768px`): `display: none;` (never shown on 390px phones or 640px–767px viewports where `#mobile-menu-toggle` is visible, preventing header crowding and horizontal overflow).
  - At `@media (min-width: 768px)`:
    - `display: inline-flex; justify-content: center; white-space: nowrap;`
    - `min-height: 2.75rem;` (`44px` hit target) with `padding-block: 0; padding-inline: var(--space-3); border: 0 solid transparent; border-block-width: 0.25rem; background: none padding-box;` so the visual pill height (`36px`) aligns cleanly with `.bc-header__nav-link` and `.bc-btn--sm` while providing a full `44px` touch target and comfortable fit at `768px`–`1023px`.
  - At `@media (min-width: 1024px)`:
    - `padding-inline: var(--space-4);` (matches `.bc-header__nav-link` horizontal padding on wide desktop).
  - `:hover`: inherited from `.bc-header__nav-link:hover` (`background-color: var(--color-mango-tint); color: var(--color-ink);`).
  - `:focus-visible`: `outline-offset: -2px;` (matching `.bc-portal-nav a:focus-visible` so the `2px solid var(--color-coral-dark)` ring stays inside the `44px` hit box and never clips against the sticky header edge).

### 1.2 `SiteHeader` — Mobile Drawer (`< 768px`, tested at `390px`)

- **Top bar at `390px`:** Brand lockup on left + `#mobile-menu-toggle` (`2.75rem` × `2.75rem` circle) on right. Zero extra items added to the `390px` top bar, guaranteeing zero wrapping and zero horizontal overflow.
- **Drawer placement:** Inside `#mobile-nav-drawer > nav.bc-header__drawer-nav`, placed directly **after** the three `NAV_ITEMS` links (`Classes`, `Pricing`, `About`) and **above** `.bc-header__drawer-cta` (`Book Free 30-Min Call`).
- **Element & ID:** `<a id="mobile-nav-link-signin" href={membersUrl} onClick={closeMobile} class="bc-header__drawer-link">Sign in</a>`
- **Styling:** Reuses `.bc-header__drawer-link` verbatim (`display: flex; min-height: 2.75rem; align-items: center; border-radius: var(--radius-lg); padding: 0.625rem var(--space-4); font-size: var(--text-base); font-weight: 600; color: var(--color-ink-secondary);`).
- **Hover & focus states:** `:hover` fills `--color-mango-tint` with `--color-ink`; `:focus-visible` shows `2px solid var(--color-coral-dark)` with `2px` offset.
- **Keyboard & dismissal:** Preserves existing `Escape` (closes drawer and restores focus to `#mobile-menu-toggle`) and outside `pointerdown` close behavior.

### 1.3 `SiteFooter` — All Viewports (`390px` phone through desktop)

- **Placement:** Inside `<nav aria-label="Footer pages" class="bc-footer__links">`, immediately after `About` (`#footer-link-about`). Keeps `"Sign in"` visible on every page without opening the mobile menu, while staying visually distinct from social links and `"Learning App ↗"`.
- **Element & ID:** `<a id="footer-link-signin" href={membersUrl} class="bc-footer__link">Sign in</a>`
- **Touch target & wrapping rules (`apps/web/src/styles/sections.css`):**
  - Update `.bc-footer__link` to include `min-height: 2.75rem;` (`44px` tap target on mobile and desktop) and adjust `.bc-footer__links` row-gap to `gap: var(--space-1) var(--space-5);` so vertical line pitch stays compact (`48px`) while every footer link meets the `>= 44px` mobile touch target requirement.
  - Keep `flex-wrap: wrap` on `.bc-footer__links` so `Classes`, `Pricing`, `About`, `Sign in` wrap cleanly at `390px` with zero horizontal overflow.
  - `:hover`: `color: var(--color-ink);`
  - `:focus-visible`: `2px solid var(--color-coral-dark); outline-offset: 2px; border-radius: var(--space-1);`

---

## Surface 2: Student Portal Start Page (`HOME-01`–`HOME-04`)

### 2.1 Shell, Navigation & Route Naming

- **`SignedInPage.tsx` (`NAVIGATION.members`):** Rename first entry from `{ href: "/", label: "Profile" }` to `{ href: "/", label: "Home" }`. Because `SignedInPage` generates `id={"nav-link-" + item.label.toLowerCase()}`, the tab automatically gets `id="nav-link-home"` and `aria-current="page"` on `/`.
- **Route `/` (`apps/members/src/routes/index.tsx`):** `<SignedInPage portal="members" title="Home" path="/">`. The sunny `.bc-portal-head` displays `<h1 class="bc-portal-title">Home</h1>`.
- **Related back-links updated for terminology consistency:**
  - `apps/members/src/routes/packages.tsx`: `back={{ id: "packages-back", href: "/", label: "Home" }}` (renders `← Home`).
  - `apps/members/src/components/BuyPackage.tsx`: `#buy-done` link text changes from `"Back to your profile"` to `"Back to home"` (update `tests/identity/orders.spec.ts` matcher accordingly).
  - `apps/members/src/routes/__root.tsx`: `#notfound-home-link` and `#error-home-link` link text changes from `"Go to your profile"` to `"Go to home"`.

### 2.2 Responsive Page Grid (Two-Column Desktop / Single-Column Mobile)

Uses the existing `.bc-columns` / `.bc-column--wide` / `.bc-column` layout from `packages/portal-ui/src/portal.css`:

```
Desktop (>= ~900px, inside 72rem .bc-container):
┌──────────────────────────────────────────────┬─────────────────────────────┐
│ Primary Column (.bc-column.bc-column--wide)  │ Secondary Column (.bc-column)│
│ flex: 3 1 29rem                              │ flex: 2 1 19rem             │
│                                              │                             │
│ 1. <NextLesson />                            │ 1. Your details             │
│    "Next lesson" + "All lessons" link        │    <ProfileView />          │
│    DayLeaf | Time + Badges                   │    Name, Email              │
│    [Open Zoom ↗] (Coral CTA)                 │                             │
│                                              │                             │
│ 2. Lessons (credits & validity)              │                             │
│    <ExpiryNotice /> (if expiring)            │                             │
│    <MyPackages /> (pearls + valid dates)     │                             │
│    [Book a lesson] (Caramel)  Buy a package  │                             │
│                                              │                             │
│ 3. <OpenOrders /> (only when unpaid exist)   │                             │
│    "Waiting for your payment"                │                             │
│    HowToPay details                          │                             │
└──────────────────────────────────────────────┴─────────────────────────────┘

Mobile (390px, stacked single column, gap: --space-5):
1. <NextLesson />
2. Lessons (<ExpiryNotice />, <MyPackages />, Book a lesson + Buy a package)
3. <OpenOrders /> (conditional)
4. Your details (<ProfileView />)
```

- Every card uses `.bc-portal-section` (`background-color: var(--color-surface); border: 1px solid var(--color-border); border-radius: var(--radius-2xl); box-shadow: var(--shadow-sm); padding: var(--space-5)` mobile / `var(--space-7)` at `>= 640px`; `min-width: 0;`).

### 2.3 Next Lesson Card (`<NextLesson />` — `HOME-01`)

- **File:** `apps/members/src/components/NextLesson.tsx`
- **CSS target:** Place all `.bc-next-lesson*` rules in `packages/portal-ui/src/portal.css` inside `@layer layout` alongside `.bc-lesson-list` and `.bc-portal-section`.
- **Data & caching:** `createCached(["lessons"], portalClient.lessons)` (shares the exact TanStack Query cache key with `/lessons` for instant tab switching). Timezone via `detectTimezone()`.
- **Upcoming filter:** `upcoming = lessons.filter((l) => isUpcoming(l, now)).toSorted((a, b) => a.startsAt - b.startsAt)`. Display `upcoming[0]` as the next lesson; `moreCount = upcoming.length - 1`.
- **Landmark & heading:** `<section class="bc-portal-section bc-next-lesson" aria-labelledby="home-next-lesson">`
- **Card header row (`.bc-next-lesson__head`):**
  - `display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: var(--space-2) var(--space-4);`
  - Left: `<h2 id="home-next-lesson">Next lesson</h2>`
  - Right: `<a id="home-all-lessons" href="/lessons" class="bc-text-button">All lessons</a>` (always present in ready state so students can jump to full upcoming/past schedule and move/cancel controls).
- **State 1 — Upcoming lesson scheduled (`upcoming[0]` exists):**
  - Meta line (`.bc-next-lesson__meta`):
    - `<p class="bc-next-lesson__meta">Times are shown in {timezoneText(timezone)}.</p>` (`color: var(--color-ink-secondary); font-size: var(--text-sm);`)
  - Lesson summary row (`.bc-next-lesson__row`):
    - `display: grid; grid-template-columns: auto minmax(0, 1fr); align-items: start; gap: var(--space-4);`
    - Left: `<DayLeaf startsAt={next.startsAt} timezone={timezone} />`
    - Right (`.bc-next-lesson__info`: `display: grid; gap: var(--space-2); justify-items: start; min-width: 0;`):
      - `<h3 class="bc-next-lesson__when"><LessonTime startsAt={next.startsAt} endsAt={next.endsAt} timezone={timezone} /></h3>`
        - Styling: `font-family: var(--font-sans); font-size: var(--text-base); font-weight: 700; font-variation-settings: normal; letter-spacing: normal; line-height: var(--leading-snug); color: var(--color-ink);` (`1rem` / `16px`, staying strictly within the 4-size scale while keeping `h1 -> h2 -> h3` semantic order; `.bc-lesson-list__time` renders tabular numerals).
      - `<LessonState lesson={next} upcoming />` (kind name if call/trial + status `Badge` + optional `Payment open` badge).
  - Action row (`<Show when={webAddress(next.zoomUrl) || moreCount > 0}><div class="bc-portal-actions">...</div></Show>`):
    - Wrapping `.bc-portal-actions` in `<Show when={webAddress(next.zoomUrl) || moreCount > 0}>` prevents rendering an empty gap container when there is no Zoom URL and no additional upcoming lessons.
    - When `webAddress(next.zoomUrl)` is truthy:
      ```tsx
      <a
        id="home-next-zoom"
        href={url()}
        target="_blank"
        rel="noopener noreferrer"
        class={buttonClasses({ variant: "coral", size: "md" })}
      >
        Open Zoom <span aria-hidden="true">↗</span>
        <span class="bc-visually-hidden">for {dayText(dayAt(next.startsAt, timezone))}</span>
      </a>
      ```
      - Sole Juicy Coral (`#d8392b`) CTA on the start page (`min-height: 2.75rem`, pill shape, `--shadow-coral` tactile press).
    - When `moreCount > 0`:
      - Quiet secondary note alongside actions: `<p class="bc-next-lesson__meta">And {moreCount} more upcoming.</p>` (exact wording: `"And 1 more upcoming."` / `"And N more upcoming."` — concise, zero pluralization awkwardness).
    - When `webAddress(next.zoomUrl)` is falsy (Zoom link not configured yet): omit `#home-next-zoom` cleanly (never render a broken or disabled link).
- **State 2 — Empty state (`upcoming.length === 0`):**
  - Body text: `<p>No upcoming lesson booked.</p>` (`color: var(--color-ink-secondary);`)
  - Direct CTA in `.bc-portal-actions`:
    - `<a id="home-next-book" href="/book" class={buttonClasses({ variant: "coral", size: "md" })}>Book your next lesson</a>`
    - Distinct label (`"Book your next lesson"`) prevents duplicate identical `"Book a lesson"` link names on the page while serving as the sole Juicy Coral CTA when no lesson is scheduled.
- **State 3 — Loading & Error states:**
  - Fallback inside `<Show when={lessons.value()} fallback={<Unavailable status={lessons.status()} retry={lessons.refresh} />}>`:
    - Loading: `.bc-skeleton` (`aria-busy="true"`, `<span class="bc-visually-hidden">Loading…</span>`, two warm `--color-cream-muted` animated bars, suppressed under `prefers-reduced-motion: reduce`).
    - Failed: `<Notice tone="problem">` (`#ffe7e3` / `#8c1c15`) with `"We couldn’t load this. Check your connection and try again."` and secondary `"Try again"` button (`min-height: 2.35rem` — or `size: "sm"` as implemented in `Unavailable`).

### 2.4 Lessons Left & Validity Section (`HOME-02`, `HOME-04`)

- **Container:** `<section class="bc-portal-section" aria-labelledby="profile-lessons">` (preserving stable IDs `profile-lessons`, `profile-book-link`, `profile-packages-link`).
- **Heading:** `<h2 id="profile-lessons">Lessons</h2>`
- **Content stack (existing components preserved verbatim):**
  1. `<ExpiryNotice />` — renders `<Notice tone="waiting">` (`#fff2c2` / `#7a4800`) when any package lessons expire soon, with `"Find a time"` link (`/book`).
  2. `<MyPackages />` — renders aggregate remaining count when `> 1` package, `<PackageList />` cards (`.bc-package-list > li` in `--color-mango-tint`, `.bc-pearls` boba pearls, Fraunces count `<strong>N lessons left</strong>`, `Valid from <date> to <date>. Started with <M> lessons, order <ref>.`), or empty text `"You have no lesson package yet."`, or `<Unavailable />` on loading/error.
  3. Action row (`.bc-portal-actions`):
     - `<a id="profile-book-link" href="/book" class={buttonClasses()}>Book a lesson</a>` (Honey Caramel `primary`, `size: "md"`, `min-height: 2.75rem`).
     - `<BuyLink id="profile-packages-link" />` (`href="/packages"`, `.bc-text-button`, `"Buy a package"`, `min-height: 2.75rem`).

### 2.5 Open Payments Section (`HOME-03`, `PACK-02`)

- **Component:** `<OpenOrders />` rendered directly beneath the `Lessons` card inside `.bc-column.bc-column--wide`.
- **Behavior:** Hidden when the student has zero unpaid orders (`current.length === 0`); when unpaid orders exist, renders `<section class="bc-portal-section" aria-labelledby="open-orders">` with `<h2 id="open-orders">Waiting for your payment</h2>`, `<HowToPay />` (`.bc-portal-facts`: Package, Amount, Reference for your payment, Pay with `<Method>` + instructions), and confirmation note. Shows `<Unavailable />` only when the orders fetch fails.

### 2.6 Secondary Column — Your Details

- **Container:** `<div class="bc-column"><section class="bc-portal-section" aria-labelledby="profile-details">`
- **Heading:** `<h2 id="profile-details">Your details</h2>`
- **Content:** `<ProfileView />` (`.bc-portal-facts` showing Name & Email with `overflow-wrap: anywhere` so long email addresses never overflow at `390px`, plus `<Unavailable />` fallback).

---

## Surface 3: Return-to-Intended-Page Continuity (`NAV-02`–`NAV-04`)

- **No interstitial or flash UI:** Redirects to `/login?next=<encoded>` happen immediately via `goToLogin()` with zero intermediate toast or modal.
- **Sign-in form (`SignInForm` + `GoogleButton`):** Retains existing `.bc-portal-entry` split visual design (`DESIGN.md`); `?next=` is carried invisibly in the URL query and Google OAuth payload (zero browser storage).
- **Explicit sign-out (`#sign-out`):** Redirects to plain `/login` (no `?next=`). If sign-out fails, shows the existing `<Notice tone="problem">` banner (`"We couldn’t sign you out, so you may still be signed in. Press Sign out again."`).

---

## Copywriting Contract

| Element                                   | Location / ID                             | Exact Copy                                                                         |
| ----------------------------------------- | ----------------------------------------- | ---------------------------------------------------------------------------------- |
| Website header Sign in (desktop)          | `#header-link-signin`                     | `Sign in`                                                                          |
| Website drawer Sign in (mobile)           | `#mobile-nav-link-signin`                 | `Sign in`                                                                          |
| Website footer Sign in (all viewports)    | `#footer-link-signin`                     | `Sign in`                                                                          |
| Portal nav tab 1                          | `#nav-link-home`                          | `Home`                                                                             |
| Portal start page `<h1>` & `<title>`      | `apps/members/src/routes/index.tsx`       | `Home`                                                                             |
| Next lesson card heading                  | `#home-next-lesson`                       | `Next lesson`                                                                      |
| Next lesson all-lessons link              | `#home-all-lessons`                       | `All lessons`                                                                      |
| Next lesson timezone note                 | `.bc-next-lesson__meta`                   | `Times are shown in {timezoneText(timezone)}.`                                     |
| Next lesson primary Zoom CTA              | `#home-next-zoom`                         | `Open Zoom ↗` (visually hidden suffix: `for {dayText(...)}`)                       |
| Next lesson additional count (when `> 0`) | `.bc-next-lesson__meta`                   | `And {moreCount} more upcoming.`                                                   |
| Next lesson empty state copy              | `<NextLesson />`                          | `No upcoming lesson booked.`                                                       |
| Next lesson empty state CTA               | `#home-next-book`                         | `Book your next lesson`                                                            |
| Lessons card heading                      | `#profile-lessons`                        | `Lessons`                                                                          |
| Lessons card book CTA                     | `#profile-book-link`                      | `Book a lesson`                                                                    |
| Lessons card buy link                     | `#profile-packages-link`                  | `Buy a package`                                                                    |
| Packages empty state copy                 | `<MyPackages />`                          | `You have no lesson package yet.`                                                  |
| Open payments card heading                | `#open-orders`                            | `Waiting for your payment`                                                         |
| Secondary column heading                  | `#profile-details`                        | `Your details`                                                                     |
| Loading announcement                      | `<Unavailable />`                         | `Loading…` (`.bc-visually-hidden`)                                                 |
| Error state copy + action                 | `<Unavailable />`                         | `We couldn’t load this. Check your connection and try again.` + button `Try again` |
| Packages page back-link                   | `#packages-back`                          | `← Home` (`←` marked `aria-hidden="true"`)                                         |
| Post-order confirmation return CTA        | `#buy-done`                               | `Back to home`                                                                     |
| Portal 404 & Error home links             | `#notfound-home-link`, `#error-home-link` | `Go to home`                                                                       |

### Destructive Actions

- **None added in Phase 1.** Existing `#sign-out` (`Sign out`) is a non-destructive session termination with no confirmation dialog and an inline problem notice if the sign-out request fails.

---

## Accessibility & Responsive Verification Contract

| Dimension                            | Prescriptive Requirement                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Landmarks**                        | Website: `<header class="bc-header">`, `<nav aria-label="Main navigation">`, `<nav aria-label="Mobile navigation">` (when open), `<main id="main-content" tabindex="-1">`, `<footer class="bc-footer">` with `<nav aria-label="Footer pages">` and `<nav aria-label="Footer social and app links">`. Portal: `<header class="bc-portal-header">`, `<nav aria-label="Main">`, `<main id="main-content" tabindex="-1">`, and semantic `<section aria-labelledby="...">` for every card (`home-next-lesson`, `profile-lessons`, `open-orders`, `profile-details`). |
| **Heading hierarchy**                | Strictly sequential with zero skipped levels: `<h1>` (`Home`) -> `<h2>` (`Next lesson`, `Lessons`, `Waiting for your payment`, `Your details`) -> `<h3>` (`<LessonTime />` inside `NextLesson`).                                                                                                                                                                                                                                                                                                                                                                |
| **Accessible names & hidden glyphs** | `DayLeaf` has `aria-hidden="true"` because `LessonTime` provides `<span class="bc-visually-hidden">{dayText(...)},</span>` beside the clock range. Directional arrows `↗` and `←` always carry `aria-hidden="true"`. `#home-next-zoom` includes visually hidden `for {dayText(...)}` context matching `LessonList.tsx`.                                                                                                                                                                                                                                         |
| **Focus visibility**                 | Every interactive link and button shows the global `2px solid #d8392b` outline with `2px` offset on `:focus-visible`. Portal scroll-padding (`scroll-padding-block: 8rem 2rem` mobile, `6rem` desktop) prevents sticky header overlap when tabbing.                                                                                                                                                                                                                                                                                                             |
| **Mobile viewport (`390px`)**        | Zero horizontal overflow (`document.documentElement.scrollWidth <= window.innerWidth`) across all website pages (menu closed and open) and portal Home (with upcoming lesson, without upcoming lesson, with open orders, and with long email addresses).                                                                                                                                                                                                                                                                                                        |
| **Reduced motion**                   | Global `@media (prefers-reduced-motion: reduce)` collapses all hover lifts, bounce transitions, and `.bc-skeleton` pulse animations to `0.01ms`.                                                                                                                                                                                                                                                                                                                                                                                                                |
| **Stable IDs**                       | `header-link-signin`, `mobile-nav-link-signin`, `footer-link-signin`, `nav-link-home`, `home-next-lesson`, `home-all-lessons`, `home-next-zoom`, `home-next-book`, `profile-lessons`, `profile-book-link`, `profile-packages-link`, `open-orders`, `profile-details`, `packages-back`, `buy-done`.                                                                                                                                                                                                                                                              |

---

## Registry Safety

| Registry                      | Blocks Used | Safety Gate                                                                                                                               |
| ----------------------------- | ----------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Not applicable (`Tool: none`) | none        | Not applicable — project uses in-repo `@bubblychinese/ui` and `@bubblychinese/portal-ui` packages with zero third-party shadcn registries |

---

## Checker Sign-Off

- [ ] Dimension 1 Copywriting: PASS
- [ ] Dimension 2 Visuals: PASS
- [ ] Dimension 3 Color: PASS
- [ ] Dimension 4 Typography: PASS
- [ ] Dimension 5 Spacing: PASS
- [ ] Dimension 6 Registry Safety: PASS
- [ ] Dimension 7 Component Inventory Provenance: PASS

**Approval:** pending
