---
phase: 01-clear-ways-between-website-and-portal
plan: 04
subsystem: members-portal
tags: [members-portal, portal-ui, home, next-lesson, packages, solidjs, vitest, a11y]
requires:
  - phase: 01-clear-ways-between-website-and-portal
    provides: Shared `goToLogin()` / `leaveIfEnded()` `?next=` capture from Plan 01-03
provides:
  - Student portal `"Home"` nav tab (`#nav-link-home`) and task-first `"Home"` start page (`/`)
  - `<NextLesson />` component sharing the `["lessons"]` cache key with `/lessons`
  - `.bc-next-lesson*` layout and typography rules in `packages/portal-ui/src/portal.css` inside `@layer layout`
  - Consistent `"Home"` back-links across `packages.tsx`, `__root.tsx`, and `BuyPackage.tsx`
  - Expired-session redirect (`leaveIfEnded`) on `BuyPackage` `placeOrder` failure
  - Comprehensive DOM and `axe-core` tests in `home.dom.test.tsx` and extended `packages.dom.test.tsx`
affects:
  - 01-05 (Playwright identity journeys updating `"Back to home"` matcher and verifying Home start page + expired-session package flow)
tech-stack:
  added: []
  patterns:
    - "`NextLesson` shares `createCached(['lessons'], portalClient.lessons)` and `createWatch` with `MyLessons` for instant tab switching and automatic settling updates"
    - "Conditional `<Show when={Boolean(webAddress(lesson().zoomUrl)) || moreCount() > 0}>` prevents rendering an empty `.bc-portal-actions` container"
    - "`BuyPackage` routes `placeOrder` session-end failures through `leaveIfEnded(result.failure)` so expired sessions return to `/packages` after signing in"
key-files:
  created:
    - apps/members/src/components/NextLesson.tsx
    - apps/members/tests/home.dom.test.tsx
  modified:
    - packages/portal-ui/src/SignedInPage.tsx
    - packages/portal-ui/src/portal.css
    - apps/members/src/routes/index.tsx
    - apps/members/src/routes/packages.tsx
    - apps/members/src/routes/__root.tsx
    - apps/members/src/components/BuyPackage.tsx
    - apps/members/tests/packages.dom.test.tsx
key-decisions:
  - "Used `else if (!leaveIfEnded(result.failure))` instead of `else if (leaveIfEnded(result.failure)) return; else ...` in `BuyPackage.tsx` to satisfy `oxlint` `eslint(no-useless-return)` with identical runtime behavior."
patterns-established:
  - "Start-page cards compose shared `createCached` keys (`['lessons']`, `['expiring']`, `['packages']`, `['orders']`, `['profile']`) client-side inside `SignedInPage` so portal SSR HTML stays neutral."
requirements-completed:
  - HOME-01
  - HOME-02
  - HOME-03
  - HOME-04
  - PACK-01
  - PACK-02
  - NAV-04
status: complete
duration: 6min
completed: 2026-12-26
commits: 2
plan_head_before: b675a286ea6beb43bc363f47548a07ecd49b8106
plan_head_after: db6c1a77fb60321a7b454521ccdb7b76796611e3
actuals:
  tokens: 5413
  tasks: 2
  commits: 2
---

# Phase 1 Plan 04: Student Portal Home Start Page & BuyPackage Session Expiry Summary

**Student portal `/` transformed into the task-first `"Home"` start page with `<NextLesson />`, remaining lessons and validity dates, open payments, direct book/buy actions, and expired-session redirect on package checkout.**

## Performance

- **Duration:** 6 min
- **Started:** 2026-12-26T08:18:35Z
- **Completed:** 2026-12-26T08:24:10Z
- **Tasks:** 2
- **Files modified:** 9 (2 created, 7 modified)

## Accomplishments

- Renamed the first `members` navigation tab in `packages/portal-ui/src/SignedInPage.tsx` from `"Profile"` to `"Home"` (automatically emitting `#nav-link-home` and `aria-current="page"` on `/`) while keeping `#sign-out` on plain `go("/login")`.
- Added `.bc-next-lesson__head`, `.bc-next-lesson__meta`, `.bc-next-lesson__row`, `.bc-next-lesson__info`, and `.bc-next-lesson__when` (`font-size: var(--text-base)`) inside `@layer layout` in `packages/portal-ui/src/portal.css` per `01-UI-SPEC.md`.
- Created `apps/members/src/components/NextLesson.tsx` sharing `createCached(["lessons"], portalClient.lessons)` and `createWatch` with `MyLessons`, showing the earliest upcoming lesson (`DayLeaf`, `LessonTime`, `LessonState`), `https:`-only `#home-next-zoom` (`Open Zoom ↗`), `#home-all-lessons` (`All lessons`), `"And N more upcoming."` when additional upcoming lessons exist, conditional `.bc-portal-actions` omission when neither Zoom URL nor extra lessons exist, empty state (`"No upcoming lesson booked."` + `#home-next-book`), and `<Unavailable />` with retry on load/error.
- Upgraded `apps/members/src/routes/index.tsx` to `title="Home"` placing `<NextLesson />` first in `.bc-column.bc-column--wide` above `Lessons` (`<ExpiryNotice />`, `<MyPackages />`, `#profile-book-link`, `#profile-packages-link`) and `<OpenOrders />`, keeping `<ProfileView />` (`"Your details"`) in the secondary `.bc-column`.
- Updated back-links to `"Home"` terminology in `apps/members/src/routes/packages.tsx` (`label: "Home"`), `apps/members/src/routes/__root.tsx` (`"Go to home"`), and `apps/members/src/components/BuyPackage.tsx` (`"Back to home"`), and added `leaveIfEnded(result.failure)` on `BuyPackage` `placeOrder` failure so expired sessions redirect to `/login?next=%2Fpackages`.
- Added `apps/members/tests/home.dom.test.tsx` (6 tests with `axe-core`) and extended `apps/members/tests/packages.dom.test.tsx` (4 tests) covering `HOME-01..04`, `PACK-01..02`, and `NAV-04`.

## Task Commits

Each task was committed atomically:

1. **Task 1 (tracer): Build `NextLesson`, add `portal.css` styles, upgrade `Home` route, and align `Home` links + `BuyPackage` session expiry** — `0124049` (`feat(01-04): build Home start page with NextLesson and BuyPackage session-expiry handling`)
2. **Task 2: Add comprehensive DOM & accessibility tests for `NextLesson`, `Home` Start Page, and `BuyPackage` expired-session redirect** — `db6c1a7` (`test(01-04): add Home start page, NextLesson, and BuyPackage session-expiry DOM tests`)

## Files Created/Modified

- `packages/portal-ui/src/SignedInPage.tsx` — Renamed first `members` nav tab to `"Home"` (`#nav-link-home`).
- `packages/portal-ui/src/portal.css` — Added `.bc-next-lesson*` rules inside `@layer layout` with `var(--text-base)` on `.bc-next-lesson__when`.
- `apps/members/src/components/NextLesson.tsx` — New start-page next-lesson card sharing the `["lessons"]` cache key with `/lessons`.
- `apps/members/src/routes/index.tsx` — Upgraded `/` to `title="Home"` with `<NextLesson />` above `Lessons` and `<OpenOrders />`, and `<ProfileView />` in the secondary column.
- `apps/members/src/routes/packages.tsx` — Updated `#packages-back` label from `"Your profile"` to `"Home"`.
- `apps/members/src/routes/__root.tsx` — Updated `#notfound-home-link` and `#error-home-link` copy to `"Go to home"`.
- `apps/members/src/components/BuyPackage.tsx` — Added `leaveIfEnded(result.failure)` on `placeOrder` failure and updated `#buy-done` copy to `"Back to home"`.
- `apps/members/tests/home.dom.test.tsx` — Added 6 DOM + `axe-core` tests covering earliest upcoming lesson selection, `https:`-only Zoom link & empty-actions omission, empty/error states, and full `Home` composition.
- `apps/members/tests/packages.dom.test.tsx` — Added `#buy-done` `"Back to home"` assertion and `401` -> `/login?next=%2Fpackages` redirect test.

## Verification

- `pnpm --filter @bubblychinese/members test`: 12/12 test files passed (222/222 tests across DOM, SSR, hydration, and unit suites).
- `pnpm --filter @bubblychinese/members exec vitest run tests/home.dom.test.tsx tests/packages.dom.test.tsx`: 2/2 test files passed (10/10 tests after removing unused `Profile` import in `home.dom.test.tsx`).
- `pnpm typecheck`: Passed across all workspaces (`@bubblychinese/portal-ui`, `@bubblychinese/members`, and all sibling packages + `scripts/tsconfig.json`).
- `pnpm lint`: `oxlint --type-aware --deny-warnings` passed with 0 warnings and 0 errors across 389 files.
- `pnpm lint:design`: `designmd lint --format markdown DESIGN.md` passed with 0 errors and 0 warnings.
- `pnpm format:check`: `oxfmt --check .` passed across all 480 files.
- Threat mitigations verified: T-01-09 (`webAddress()` rejecting empty, `javascript:`, and `http:` URLs + `rel="noopener noreferrer"`), T-01-10 (neutral SSR HTML with zero `fetch` and zero `sessionStorage` verified by `apps/members/tests/ssr.test.tsx`).

## Decisions Made

None beyond the plan specification.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug / Lint] Simplified `BuyPackage.tsx` `leaveIfEnded` branch to avoid `eslint(no-useless-return)`**

- **Found during:** Task 1 (`pnpm lint`)
- **Issue:** `else if (leaveIfEnded(result.failure)) return; else setProblem(...)` at the end of the async callback triggered `oxlint`'s `eslint(no-useless-return)` error.
- **Fix:** Rewrote the branch as `else if (!leaveIfEnded(result.failure)) setProblem(...)` (identical control flow, zero warnings).
- **Files modified:** `apps/members/src/components/BuyPackage.tsx`
- **Commit:** `0124049`

## Issues Encountered

None.

## User Setup Required

None — no external service configuration required.

## Next Phase Readiness

- Student portal Home start page (`HOME-01`..`HOME-04`), package checkout session-expiry handling (`NAV-04`), and `"Home"` terminology (`PACK-01`, `PACK-02`) are complete and verified.
- Ready for Plan `01-05` (Playwright identity journeys including updating `tests/identity/orders.spec.ts` to `"Back to home"` and `tests/identity/access.spec.ts` to `?next=%2Fstudents`).

## Self-Check: PASSED
