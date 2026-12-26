# Phase 1 — UI Review

**Audited:** 2026-12-26
**Baseline:** `.planning/phases/01-clear-ways-between-website-and-portal/01-UI-SPEC.md` (approved) and `DESIGN.md`
**Screenshots:** not captured (no dev server on localhost:3000, 5173, or 8080 — code-only audit)

---

## Pillar Scores

| Pillar               | Score | Key Finding                                                                                                                                                                                                                                               |
| -------------------- | ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Copywriting       | 3/4   | All 23 Phase 1 contract strings match `01-UI-SPEC.md` verbatim; touched `__root.tsx:26` retains generic `"Something went wrong"` heading and `SiteFooter.tsx:44-68` social links lack `↗`.                                                                |
| 2. Visuals           | 3/4   | Clean landmarks, hierarchy, and responsive layout; 3 concrete CSS defects: `.bc-lesson-list__time` overrides `.bc-next-lesson__when` color, `.bc-footer__link` lacks `border-radius` on `:focus-visible`, and desktop footer divider stretches to `44px`. |
| 3. Color             | 3/4   | Zero hardcoded colors added in Phase 1 and strict Juicy Coral 10% CTA discipline; `.bc-lesson-list__time` silently shifts `NextLesson` `<h3>` from `--color-ink` to `--color-ink-secondary`.                                                              |
| 4. Typography        | 3/4   | Phase 1 adds only 2 token sizes (`--text-sm`, `--text-base`) and 1 weight (`700`) with clean Fraunces reset and tabular numerals; modified `.bc-footer__link` retains non-contract `font-weight: 500`.                                                    |
| 5. Spacing           | 3/4   | All Phase 1 gaps/paddings use `--space-*` tokens and hit `44px` touch targets cleanly; `.bc-footer__link` `min-height: 2.75rem` stretches the desktop divider height and leaves sibling header nav links asymmetric at `768px`.                           |
| 6. Experience Design | 3/4   | Strong loading, retry, empty, busy, idempotency, and `leaveIfEnded` session-expiry handling; `NextLesson.tsx` discards `createWatch` `paused` state, empty Home stacks two `/book` pill CTAs, and `Unavailable` retry button is `37.6px` (`size: "sm"`).  |

**Overall: 18/24**

---

## Top 3 Priority Fixes

1. **Restore `--color-ink` on `NextLesson` lesson time (`packages/portal-ui/src/portal.css:1076-1079, 1128-1136`)** — `<LessonTime>` wraps the visible clock range in `<span class="bc-lesson-list__time">`, whose explicit `color: var(--color-ink-secondary)` overrides `.bc-next-lesson__when { color: var(--color-ink); }`, flattening visual hierarchy against the timezone meta line and making the `<h3>` color rule dead CSS — Add `.bc-next-lesson__when .bc-lesson-list__time { color: inherit; }` inside `@layer layout` in `packages/portal-ui/src/portal.css`.
2. **Add rounded focus radius to `.bc-footer__link` and constrain the desktop footer divider (`apps/web/src/styles/sections.css:335-353`)** — Keyboard users see a sharp `0px` rectangle around `#footer-link-signin` and all footer links (deviating from `01-UI-SPEC.md` Section 1.3 and `DESIGN.md` Shapes), and `min-height: 2.75rem` stretches the `>= 768px` vertical divider between link groups to `44px` — Add `border-radius: var(--space-1);` to `.bc-footer__link` (and normalize `font-weight: 500` to `400` or `600`), and render the desktop group separator with a `1.25rem`-tall centered `::before` line instead of full-height `border-left`.
3. **Surface `createWatch` paused state in `NextLesson.tsx` and refine empty-state / error-recovery UX (`apps/members/src/components/NextLesson.tsx:16-17, 46-55`, `packages/portal-ui/src/SignedInPage.tsx:31`)** — If a `holding`/`changing` lesson takes longer than 20 minutes to settle, `NextLesson` silently stops polling with no `"Check again"` recovery; additionally, empty Home stacks two filled `/book` CTAs (sending zero-package students to `/book` instead of `/packages`), and `Unavailable`'s `"Try again"` button uses `size: "sm"` (`37.6px` < `44px`) — Capture `const watch = createWatch(...)` and render `<LessonsPaused lessons={watch} />` in `NextLesson.tsx`, change `Unavailable`'s retry button in `SignedInPage.tsx:31` to `size: "md"`, and consider adapting the empty-state Home CTA when a student has no usable package.

---

## Detailed Findings

### Pillar 1: Copywriting (3/4)

**Contract verification:** All 23 strings declared in `01-UI-SPEC.md`'s Copywriting Contract match verbatim across the audited files:

- Website Sign in links (`apps/web/src/components/SiteHeader.tsx:100-106, 185-192`; `apps/web/src/components/SiteFooter.tsx:37-39`): exact `"Sign in"`, same-tab `<a>`, no `↗` glyph, never confused with `"Learning App ↗"`.
- Portal navigation & back-links (`packages/portal-ui/src/SignedInPage.tsx:43`; `apps/members/src/routes/index.tsx:12`; `apps/members/src/routes/packages.tsx:11`; `apps/members/src/components/BuyPackage.tsx:135`; `apps/members/src/routes/__root.tsx:17, 30`): consistent `"Home"`, `"← Home"`, `"Back to home"`, and `"Go to home"` with zero lingering user-facing `"Profile"` copy.
- `NextLesson.tsx` (`apps/members/src/components/NextLesson.tsx:31, 34, 46, 54, 60, 87-90, 94`): exact `"Next lesson"`, `"All lessons"`, `"Times are shown in {timezoneText(timezone)}."`, `"Open Zoom ↗"` with sr-only `"for {dayText(...)}"`, `"And {moreCount()} more upcoming."`, `"No upcoming lesson booked."`, and `"Book your next lesson"`.
- Zero generic CTA labels (`"Submit"`, `"OK"`, `"Click Here"`, `"Save"`) anywhere in Phase 1 components; `BuyPackage.tsx:113-118` uses specific verb-object CTA `"Order this package"` with transparent expectation-setting copy.

**Findings:**

- **WARNING — Generic error heading (`apps/members/src/routes/__root.tsx:26`):** Pre-existing `<SignedOutPage title="Something went wrong">` uses a generic error headline. While softened by the actionable body line `"This page didn’t load properly. Opening it again usually helps."` and `"Go to home"`, a domain-specific title (e.g., `"This page didn’t load"`) would align better with `DESIGN.md` Voice.
- **WARNING — External link glyph omission on social links (`apps/web/src/components/SiteFooter.tsx:44-68`):** Pre-existing external `target="_blank"` links (`Instagram`, `YouTube`, `LinkedIn`) omit `<span aria-hidden="true">↗</span>`, whereas `DESIGN.md` Voice & Content Strategy specifies _"Append `↗` (`aria-hidden="true"`) to external links (YouTube, Instagram, LinkedIn, Learning App)"_ (only `Learning App` at lines 77–78 currently includes it).
- **WARNING — Empty-state phrasing for brand-new students (`apps/members/src/components/NextLesson.tsx:54`):** `"Book your next lesson"` matches `01-UI-SPEC.md` verbatim, but reads slightly off for a first-time student whose `Lessons` card immediately below states `"You have no lesson package yet."`

---

### Pillar 2: Visuals (3/4)

**Visual hierarchy & semantics verified:**

- Website header (`SiteHeader.tsx:82-159`) preserves a single focal conversion CTA (`#header-cta-book` in Juicy Coral), keeping `#header-link-signin` visually quiet beside it at `>= 768px` and moving it into `#mobile-nav-drawer` below `NAV_ITEMS` and above `#mobile-nav-cta-book` below `768px`.
- Portal Home (`apps/members/src/routes/index.tsx:14-36`) establishes a clear top-left focal card (`NextLesson`) in `.bc-column--wide` above `Lessons` and conditional `OpenOrders`, with `Your details` cleanly demoted to the secondary `.bc-column`.
- Semantic landmarks (`<header>`, `<nav aria-label="...">`, `<main id="main-content" tabindex={-1}>`, `<footer>`, `<section aria-labelledby="...">`) and sequential headings (`<h1>` -> `<h2>` -> `<h3>`) are strictly maintained.
- Icon-only `#mobile-menu-toggle` (`SiteHeader.tsx:129-157`) pairs inline `<svg aria-hidden="true">` with dynamic `aria-label`, `aria-expanded`, and `aria-controls`. `DayLeaf` (`packages/portal-ui/src/DayLeaf.tsx:14`) and directional glyphs `↗`/`←` carry `aria-hidden="true"`.
- Conditional wrapper `<Show when={Boolean(webAddress(lesson().zoomUrl)) || moreCount() > 0}>` (`NextLesson.tsx:74`) prevents rendering an empty `.bc-portal-actions` box when Zoom is not yet set and there are no further upcoming lessons.

**Findings:**

- **WARNING — Dead color rule flattens `NextLesson` focal hierarchy (`packages/portal-ui/src/portal.css:1076-1079, 1128-1136`; `apps/members/src/components/NextLesson.tsx:64-70`; `packages/portal-ui/src/DayLeaf.tsx:29-31`):** `.bc-next-lesson__when` sets `color: var(--color-ink)` (`#351f14`), but `<LessonTime>` wraps the visible clock range (`10:00–10:50`) in `<span class="bc-lesson-list__time">`, which explicitly sets `color: var(--color-ink-secondary)` (`#664836`). The child rule overrides the `<h3>` color, causing the lesson time headline to render in the exact same muted ink as the timezone caption above it.
- **WARNING — Missing `:focus-visible` border-radius on footer links (`apps/web/src/styles/sections.css:341-353`):** `01-UI-SPEC.md` Section 1.3 requires `border-radius: var(--space-1);` on `.bc-footer__link:focus-visible`, and `DESIGN.md` Shapes prohibits sharp `0px` corners on interactive elements. `.bc-footer__link` declares no `border-radius`, leaving `#footer-link-signin` and all footer links with sharp rectangular focus rings.
- **WARNING — Stretched desktop footer group divider (`apps/web/src/styles/sections.css:335-350`):** Adding `min-height: 2.75rem` to `.bc-footer__link` expands `.bc-footer__links` to `44px` tall, stretching the `>= 768px` `border-left: 1px solid var(--color-border-strong)` separator between `Footer pages` and `Footer social and app links` to `44px` (~4× the cap height of the `14px` links).
- **NOTE — Code-only visual verification:** No dev server was running on localhost:3000/5173/8080 during this audit, so rendered layout was verified via CSS/JSX inspection (supplemented by passing Playwright desktop & `390px` phone overflow/`axe-core` suites documented in `01-05-SUMMARY.md`).

---

### Pillar 3: Color (3/4)

**Color token & 60/30/10 distribution analysis:**

- **Phase 1 diff hardcoded hex/rgb count:** `0`. Every color added in Phase 1 (`sections.css`, `portal.css`, `NextLesson.tsx`, `SiteHeader.tsx`, `SiteFooter.tsx`) uses semantic CSS custom properties (`--color-ink`, `--color-ink-secondary`, `--color-mango-tint`, `--color-coral-dark` via `buttonClasses`).
- **Juicy Coral (`#d8392b`) usage across Phase 1 surfaces:** Strictly limited to the declared 10% accent elements:
  - Website (`SiteHeader.tsx:114, 202`): `#header-cta-book` (desktop) / `#mobile-nav-cta-book` (mobile drawer) — 1 visible coral CTA per viewport.
  - Portal Home (`NextLesson.tsx:52, 85`): mutually exclusive `#home-next-zoom` (`Open Zoom ↗`) OR `#home-next-book` (`Book your next lesson`) — at most 1 coral CTA on the page, while `#profile-book-link` stays Honey Caramel (`#945613`) and `#home-all-lessons` / `#profile-packages-link` stay Caramel Ink (`#764615`).
  - Global `:focus-visible` outline (`packages/ui/src/tokens.css:230-233`).
- **Contrast:** All Phase 1 foreground/background pairings (`#351f14`, `#664836`, `#764615` on `#ffffff`/`#fffbf3`/`#fff1db`; `#ffffff` on `#d8392b` and `#945613`) satisfy WCAG AA (>= 4.5:1) by construction.

**Findings:**

- **WARNING — Intended primary ink overridden on `NextLesson` time (`packages/portal-ui/src/portal.css:1077` vs `:1135`):** `.bc-lesson-list__time` overrides `.bc-next-lesson__when`'s `color: var(--color-ink)` with `var(--color-ink-secondary)`. Although `#664836` on `#ffffff` still passes WCAG AA contrast, it breaks the `01-UI-SPEC.md` color role assignment (`--color-ink` `#351f14` for primary card headings/times).
- **WARNING — Pre-existing untokenized hex literals in touched stylesheets:** `packages/portal-ui/src/portal.css:263, 1331` hardcode `#a37f5c` (the `outline` color in `DESIGN.md` has no `--color-outline` custom property in `packages/ui/src/tokens.css`), `portal.css:912` hardcodes `#a0694a` (boba pearl specular highlight), and `sections.css:475` / `portal.css:1346` hardcode `#ffffff`. None were introduced by Phase 1 and all stay inside the warm espresso-to-cream family, but adding `--color-outline: #a37f5c` to `tokens.css` would eliminate literal duplication.

---

### Pillar 4: Typography (3/4)

**Size & weight distribution (Phase 1 additions vs touched stylesheets):**

- **Newly authored in Phase 1 CSS (`portal.css:1100-1136`, `sections.css:113-138, 329, 343`):**
  - **2 sizes:** `var(--text-sm)` (`14px` on `.bc-next-lesson__meta`) and `var(--text-base)` (`16px` on `.bc-next-lesson__when`).
  - **1 weight:** `700` (`.bc-next-lesson__when`). Reusing `.bc-header__nav-link` on `#header-link-signin` (`SiteHeader.tsx:103`) honored `01-UI-SPEC.md` by authoring zero new `font-weight: 600` rules.
  - **Font family & numeral discipline:** `.bc-next-lesson__when` properly resets Fraunces (`font-family: var(--font-sans); font-variation-settings: normal; letter-spacing: normal; line-height: var(--leading-snug);`), and `.bc-lesson-list__time` (`portal.css:1078`) enables `font-variant-numeric: tabular-nums` on lesson clock ranges.
- **Full touched stylesheets (`sections.css` + `portal.css` combined, mostly pre-existing):**
  - Weights present: `400` (2), `500` (1), `600` (17), `700` (22), `800` (2).
  - Sizes present: `--text-xs`, `0.8125rem`, `--text-sm`, `--text-base`/`1rem`, `1.0625rem`, `--text-lg`/`1.125rem`, `--text-xl`/`1.25rem`, `1.375rem`, `1.5rem`, `--text-2xl`, `1.95rem`, `2.25rem`, `--text-3xl`, `2.35rem`, `3.25rem`.

**Findings:**

- **WARNING — Non-contract `font-weight: 500` on modified `.bc-footer__link` (`apps/web/src/styles/sections.css:346`):** `.bc-footer__link` was modified in Phase 1 (adding `min-height: 2.75rem`) but retains pre-existing `font-weight: 500`. Neither `DESIGN.md` (`body-sm` = `400`, `label-md` = `600`) nor `01-UI-SPEC.md` (Meta & Chrome = `400` / `700`, with pre-existing `600` only on nav/text-button selectors) declares a `500` weight.
- **WARNING — Minor mobile button size discrepancy (`packages/ui/src/components.css:39-49`):** `.bc-btn--md` sets `font-size: var(--text-sm)` (`14px`) below `640px` and steps to `var(--text-base)` (`16px`) at `>= 640px`, slightly differing from `01-UI-SPEC.md`'s typography table listing `.bc-btn--md` as `16px`. Both values remain inside the 4-size contract.

---

### Pillar 5: Spacing (3/4)

**Spacing class & token analysis (Phase 1 additions):**

- **Tokenized spacing in Phase 1 diffs:**
  - `apps/web/src/styles/sections.css:123, 132, 329`: `padding-inline: var(--space-3)` (`12px` at `768px`), `padding-inline: var(--space-4)` (`16px` at `1024px`), `gap: var(--space-1) var(--space-5)` (`4px` / `20px` on `.bc-footer__links`).
  - `packages/portal-ui/src/portal.css:1106, 1118, 1123`: `gap: var(--space-2) var(--space-4)` (`.bc-next-lesson__head`), `gap: var(--space-4)` (`.bc-next-lesson__row`), `gap: var(--space-2)` (`.bc-next-lesson__info`).
- **Touch targets:** All Phase 1 interactive controls meet `>= 44px` (`2.75rem`): `#header-link-signin` (`2.75rem` hit box with `0.25rem` transparent vertical borders + `background: none padding-box` aligning its `36px` visual pill with `.bc-header__nav-link` and `.bc-btn--sm`, plus `outline-offset: -2px`), `#mobile-nav-link-signin` (`2.75rem`), `#footer-link-signin` (`2.75rem`), `#nav-link-home` (`2.75rem`), `#home-all-lessons` (`2.75rem`), `#home-next-zoom` / `#home-next-book` (`2.75rem`), `#profile-book-link` (`2.75rem`), and `#profile-packages-link` (`2.75rem`).

**Findings:**

- **WARNING — Footer vertical rhythm & divider side effect (`apps/web/src/styles/sections.css:335-350, 365-384`):** Applying `min-height: 2.75rem` directly to `.bc-footer__link` inflates the flex-item height in both `.bc-footer__top` (stretching the desktop `border-left` divider to `44px`) and `.bc-footer__bottom` (`Privacy Policy` / `Imprint` sit in `44px` boxes beside single-line `12px` copyright text, creating slight vertical padding asymmetry when stacked on narrow viewports).
- **WARNING — Touch-target asymmetry in desktop/tablet header (`apps/web/src/styles/sections.css:81-94` vs `:117-128`):** At `768px` tablet widths, `#header-link-signin` provides a `44px` (`2.75rem`) hit target while adjacent `.bc-header__nav-link` links (`Classes`, `Pricing`, `About`) remain `~37px` tall (`padding: var(--space-2) var(--space-4)`) and `#header-cta-book` (`.bc-btn--sm`) is `37.6px` tall.
- **WARNING — Raw `0.25rem` literal (`apps/web/src/styles/sections.css:125`):** `border-block-width: 0.25rem` matches `01-UI-SPEC.md` and `portal.css:323`, though `var(--space-1)` expresses the identical `4px` value via the token scale.

---

### Pillar 6: Experience Design (3/4)

**State coverage audit:**

- **Loading states:** `SignedInPage.tsx:18-24` (`Unavailable` renders `.bc-skeleton` with `aria-busy="true"` and `.bc-visually-hidden` `"Loading…"`), consumed by `NextLesson.tsx:39`, `MyPackages.tsx:9`, `ProfileView.tsx:10`, and `SignedInPage.tsx:171`. Reduced motion collapses skeleton pulse via `packages/ui/src/tokens.css:236-244`.
- **Error & retry states:** `Unavailable` (`SignedInPage.tsx:26-37`) shows `<Notice tone="problem">` with `"Try again"` retry; `SignedInPage.tsx:163-169` handles failed sign-out with an inline problem notice; `BuyPackage.tsx:45-61, 109-111` validates inputs, guards unmounted writes with `createLeft()`, uses `createRetryKey()` for idempotent retries, redirects expired sessions via `leaveIfEnded(result.failure)` (`-> /login?next=%2Fpackages`), and focuses `<FocusNotice tone="success">` on order placement.
- **Empty states:** `NextLesson.tsx:44-56` handles zero upcoming lessons cleanly; `MyPackages.tsx:12` handles zero packages; `OpenOrders.tsx:42` hides cleanly when there are no unpaid orders.
- **Keyboard, focus & security:** `SiteHeader.tsx:31-66` closes the mobile drawer on navigation, `Escape` (restoring focus to `#mobile-menu-toggle`), and outside `pointerdown`; `NextLesson.tsx:74-91` validates `zoomUrl` through `webAddress()` (`https:` only) with `rel="noopener noreferrer"` and shares the `["lessons"]` cache key with `/lessons`.
- **Destructive actions:** None added in Phase 1; `#sign-out` (`SignedInPage.tsx:102-109`) protects against double-clicks via `createTask()` (`aria-disabled={busy() ? "true" : undefined}`) and routes explicitly to `/login` without `?next=`.

**Findings:**

- **WARNING — `createWatch` paused state silently dropped (`apps/members/src/components/NextLesson.tsx:16-17`):** `NextLesson` calls `createWatch(lessons, () => lessons.value() ?? [])` without capturing `{ paused, resume }` or rendering `<LessonsPaused />`. If a student's next lesson remains in `holding` or `changing` for 20 minutes (`packages/portal-ui/src/lessons.ts:8, 53-57`), automatic reloads stop silently with no `"Check again"` control (unlike `apps/members/src/components/MyLessons.tsx:214`).
- **WARNING — Empty-state dual `/book` buttons and zero-package student friction (`apps/members/src/components/NextLesson.tsx:46-55` + `apps/members/src/routes/index.tsx:16-26`):** When `upcoming.length === 0`, the primary column stacks two prominent filled pill CTAs that both navigate to `/book` (`#home-next-book` in Juicy Coral and `#profile-book-link` in Honey Caramel). For a new student who has `"You have no lesson package yet."`, the sole Juicy Coral CTA on Home points to `/book` instead of `/packages`, creating an extra dead-end hop before they can buy a package.
- **WARNING — Sub-44px error-recovery button (`packages/portal-ui/src/SignedInPage.tsx:31`):** `<Unavailable>` styles `"Try again"` with `buttonClasses({ variant: "secondary", size: "sm" })` (`min-height: 2.35rem` / `37.6px`), falling below `DESIGN.md`'s `2.75rem` (`44px`) mobile touch-target guideline.
- **WARNING — Error boundary offers no in-place reload (`apps/members/src/routes/__root.tsx:24-35`):** `ErrorPage` advises `"Opening it again usually helps."` but only links to `"Go to home"` (`href="/"`), without a retry/reload action for students who hit an error on `/packages` or `/lessons`.

---

## Files Audited

- `apps/web/src/components/SiteHeader.tsx`
- `apps/web/src/components/SiteFooter.tsx`
- `apps/web/src/styles/sections.css`
- `packages/portal-ui/src/SignedInPage.tsx`
- `packages/portal-ui/src/portal.css`
- `apps/members/src/components/NextLesson.tsx`
- `apps/members/src/routes/index.tsx`
- `apps/members/src/routes/packages.tsx`
- `apps/members/src/routes/__root.tsx`
- `apps/members/src/components/BuyPackage.tsx`
- Supporting context & primitives inspected: `DESIGN.md`, `.planning/phases/01-clear-ways-between-website-and-portal/01-UI-SPEC.md`, `packages/ui/src/tokens.css`, `packages/ui/src/components.css`, `packages/portal-ui/src/DayLeaf.tsx`, `packages/portal-ui/src/LessonList.tsx`, `packages/portal-ui/src/LessonsPaused.tsx`, `packages/portal-ui/src/lessons.ts`, `packages/portal-ui/src/PackageList.tsx`, `packages/portal-ui/src/ProfileView.tsx`, `apps/members/src/components/MyPackages.tsx`, `apps/members/src/components/OpenOrders.tsx`, `apps/members/src/components/ExpiryNotice.tsx`, `apps/members/src/components/BuyLink.tsx`, `apps/members/src/components/MyLessons.tsx`, `apps/members/tests/home.dom.test.tsx`.
