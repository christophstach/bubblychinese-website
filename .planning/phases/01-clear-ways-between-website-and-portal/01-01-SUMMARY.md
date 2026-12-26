---
phase: 01-clear-ways-between-website-and-portal
plan: 01
subsystem: ui
tags: [solidjs, css, navigation, accessibility, web]
requires: []
provides:
  - "Quiet same-tab 'Sign in' entry links in apps/web SiteHeader (#header-link-signin, #mobile-nav-link-signin) and SiteFooter (#footer-link-signin) pointing to getMembersUrl()"
  - "Responsive .bc-header__signin styles (>= 768px and >= 1024px) with 44px touch targets and 44px .bc-footer__link touch targets"
  - "DOM and 12-route SSR test coverage for website Sign in links"
affects:
  - 01-05-PLAN.md
tech-stack:
  added: []
  patterns:
    - "Static build-time getMembersUrl() links in prerendered website chrome with zero cookies/request reads"
    - "44px hit box via border-block: 0.25rem solid transparent with background-clip: padding-box and outline-offset: -2px"
key-files:
  created: []
  modified:
    - apps/web/src/components/SiteHeader.tsx
    - apps/web/src/components/SiteFooter.tsx
    - apps/web/src/styles/sections.css
    - apps/web/tests/components.dom.test.tsx
    - apps/web/tests/a11y.test.tsx
key-decisions:
  - "Reused .bc-header__nav-link on #header-link-signin so zero new font-weight: 600 CSS rules were authored"
  - "Added LinkSummary extraction to inspectHtmlA11y in a11y.test.tsx so per-route SSR checks verify #header-link-signin and #footer-link-signin without impacting fragment tests"
patterns-established:
  - "Website portal entry points use exact label 'Sign in', same-tab <a> navigation, and getMembersUrl() exclusively"
requirements-completed:
  - NAV-01
duration: 7min
completed: 2026-12-26
status: complete
commits: 2
plan_head_before: eb9714c0ea53d5eb5eb8e945e49412ce2785da7f
plan_head_after: 4bb31a80ad452ef5681c37c4c1ac03b7a6c46c17
---

# Phase 01 Plan 01: Website Sign-In Entry Summary

**Added quiet same-tab "Sign in" links pointing to `getMembersUrl()` across desktop header, mobile nav drawer, and site footer with 44px touch targets and full DOM/SSR test coverage.**

## Performance

- **Duration:** 7 min
- **Started:** 2026-12-26T07:56:53Z
- **Completed:** 2026-12-26T08:03:28Z
- **Tasks:** 2
- **Files modified:** 5

## Accomplishments

- Added `#header-link-signin` inside `SiteHeader` (`.bc-header__actions`, immediately before `#header-cta-book`) and `#mobile-nav-link-signin` inside `#mobile-nav-drawer` (after `NAV_ITEMS`, above `.bc-header__drawer-cta`), both using `getMembersUrl()` and same-tab navigation.
- Added `#footer-link-signin` inside `SiteFooter`'s `Footer pages` navigation immediately after `#footer-link-about`, using `getMembersUrl()` and same-tab navigation.
- Added `.bc-header__signin` responsive styles in `apps/web/src/styles/sections.css` (hidden `< 768px`, `44px` hit box with `var(--space-3)` horizontal padding at `>= 768px`, `var(--space-4)` at `>= 1024px`, `outline-offset: -2px` on `:focus-visible`) and updated `.bc-footer__links` (`gap: var(--space-1) var(--space-5)`) and `.bc-footer__link` (`min-height: 2.75rem`).
- Added interactive DOM tests in `apps/web/tests/components.dom.test.tsx` (desktop/footer links, mobile drawer open/Sign in link/Escape close) and 12-route SSR checks in `apps/web/tests/a11y.test.tsx`.

## Task Commits

Each task was committed atomically:

1. **Task 1: Wire "Sign in" links and responsive styles across SiteHeader, SiteFooter, and sections.css** - `c80c4ee` (feat)
2. **Task 2: Add DOM and SSR tests verifying website Sign in entry on desktop, mobile drawer, and footer** - `4bb31a8` (test)

## Files Created/Modified

- `apps/web/src/components/SiteHeader.tsx` - Wired `getMembersUrl()` into `#header-link-signin` and `#mobile-nav-link-signin`.
- `apps/web/src/components/SiteFooter.tsx` - Wired `getMembersUrl()` into `#footer-link-signin`.
- `apps/web/src/styles/sections.css` - Added `.bc-header__signin` responsive rules and `44px` `.bc-footer__link` touch targets.
- `apps/web/tests/components.dom.test.tsx` - Added DOM tests for header, footer, and mobile drawer Sign in links plus Escape dismissal.
- `apps/web/tests/a11y.test.tsx` - Added SSR assertions for `#header-link-signin` and `#footer-link-signin` across all 12 audited website routes.

## Decisions Made

- Kept `#header-link-signin` paired with `.bc-header__nav-link` so hover styling and weight are inherited without introducing new `font-weight: 600` declarations.
- Extended `inspectHtmlA11y` with `headerSignIn` and `footerSignIn` summaries so all 12 website routes assert Sign in link presence, label, `href`, and absence of `target="_blank"` without affecting standalone component fragment tests.

## Deviations from Plan

None - plan executed exactly as written.

_Environment note:_ In this fresh git worktree, running root `pnpm lint` initially failed because pnpm had only auto-linked 5 of 11 workspace packages during filtered web runs. Running `pnpm install --frozen-lockfile --offline` linked all remaining workspace packages from the local pnpm store (100% reused, zero new packages), after which `pnpm lint` passed with 0 warnings and 0 errors across all 386 files. Also note that `pnpm format:check` flags 10 pre-existing `.planning/*.md` files outside this plan's scope; all 5 files modified by this plan pass `oxfmt --check`.

## Issues Encountered

None.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

- NAV-01 website entry points (`#header-link-signin`, `#mobile-nav-link-signin`, `#footer-link-signin`) are ready for downstream browser verification in `01-05-PLAN.md` (`tests/identity/`).

## Self-Check: PASSED

- Verified all modified files exist: `apps/web/src/components/SiteHeader.tsx`, `apps/web/src/components/SiteFooter.tsx`, `apps/web/src/styles/sections.css`, `apps/web/tests/components.dom.test.tsx`, `apps/web/tests/a11y.test.tsx`.
- Verified task commits exist in `HEAD`: `c80c4ee`, `4bb31a8`.
- Verified `@bubblychinese/web` tests (17 files, 111 tests), `@bubblychinese/web` typecheck, `@bubblychinese/web` production build + prerender, `oxlint --type-aware --deny-warnings` (0 warnings, 0 errors), `designmd lint` (0 errors, 0 warnings), and `oxfmt --check` on all modified files.
