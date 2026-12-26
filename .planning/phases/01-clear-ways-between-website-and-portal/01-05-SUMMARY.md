---
phase: 01-clear-ways-between-website-and-portal
plan: 05
subsystem: identity-tests
tags: [playwright, e2e, website, members-portal, admin-portal, a11y, axe-core, ci-gate]
requires:
  - phase: 01-clear-ways-between-website-and-portal
    provides: Website Sign in links (01-01), Google OAuth next-path API contract (01-02), portal return-after-sign-in & expired-session redirects (01-03), and student portal Home start page with NextLesson (01-04)
provides:
  - Phone (390px) and desktop Playwright verification of NAV-01 Sign in links across all 6 prerendered website pages with zero horizontal overflow
  - Updated sign-out back-navigation assertion (`**/login?next=%2Fstudents`) plus full E2E verification of NAV-02 (password return), NAV-03 (Google OAuth return), NAV-04 (expired-session return), and clean explicit sign-out (`/login`)
  - Updated `"Back to home"` assertion plus E2E verification of PACK-01, PACK-02, HOME-02, HOME-03, and HOME-04 on phone
  - Desktop (`tom`, multiple upcoming lessons) and phone (`ana`, single upcoming lesson) E2E verification of HOME-01 (`Next lesson`, `#home-next-zoom`, `#home-all-lessons`, `"And 2 more upcoming."`) with real-browser `axe-core` and overflow checks
  - Green end-to-end `pnpm check` and `pnpm test:identity` verification against built Cloudflare Workers and D1
affects:
  - Phase 1 verification & phase completion
tech-stack:
  added: []
  patterns:
    - "Playwright website tests assert Sign in link visibility, exact label, and `href` matching `VITE_MEMBERS_URL` fallback rather than navigating off localhost during offline Worker E2E runs"
    - "Real-browser `checkPage` (zero horizontal overflow + `axe-core`) validates student portal Home (`/`) on both desktop (multiple upcoming lessons) and 390px phone (single upcoming lesson)"
key-files:
  created: []
  modified:
    - tests/identity/website.spec.ts
    - tests/identity/access.spec.ts
    - tests/identity/orders.spec.ts
    - tests/identity/lessons.spec.ts
key-decisions:
  - "Activated `mei@example.test` with Google and added a password via `/settings` in `access.spec.ts` so one test exercises password return (NAV-02), clean explicit sign-out (`/login`), Google OAuth return (NAV-03), and D1 `DELETE FROM session` expired-session return (NAV-04) sequentially."
  - "Verified `tom`'s Home start page in `lessons.spec.ts` immediately after booking 3 series lessons (before moving/cancelling) so `'And 2 more upcoming.'` and `#home-all-lessons` navigation back to `/lessons` are exercised end-to-end."
patterns-established:
  - "End-to-end verification of all 10 Phase 1 requirements runs against built production Workers (`apps/web`, `apps/members`, `apps/admin`, `apps/api`) with Miniflare D1 and simulated Google OAuth."
requirements-completed:
  - PACK-01
  - PACK-02
  - NAV-01
  - NAV-02
  - NAV-03
  - NAV-04
  - HOME-01
  - HOME-02
  - HOME-03
  - HOME-04
status: complete
duration: 11min
completed: 2026-12-26
commits: 1
plan_head_before: 3a173a67c9533e8dee6392d0edf6215535551a7a
plan_head_after: 52d7f5aaef099557ce543e4bdeaaefe628f78fd6
actuals:
  tokens: 3010
  tasks: 2
  commits: 1
---

# Phase 1 Plan 05: End-to-End Playwright Journeys & Full CI Verification Summary

**All 10 Phase 1 requirements (`PACK-01..02`, `NAV-01..04`, `HOME-01..04`) verified end-to-end on phone (390px) and desktop across built Cloudflare Workers, with `pnpm check` (1,299 Vitest tests, 4 builds, zero lint/design/format warnings) and `pnpm test:identity` (14/14 Playwright E2E tests) green.**

## Performance

- **Duration:** 11 min
- **Started:** 2026-12-26T08:25:03Z
- **Completed:** 2026-12-26T08:36:40Z
- **Tasks:** 2
- **Files modified:** 4

## Accomplishments

- Extended `tests/identity/website.spec.ts` to verify `NAV-01` across all 6 prerendered routes (`/`, `/classes`, `/pricing`, `/about`, `/imprint`, `/privacy`) on both `PHONE` (390px: `#header-link-signin` hidden, `#footer-link-signin` visible, `#mobile-nav-link-signin` visible in drawer, zero horizontal overflow) and `DESKTOP` (`#header-link-signin` and `#footer-link-signin` visible with exact `"Sign in"` text, matching `MEMBERS_URL` `href`, and zero horizontal overflow), preserving existing CSP hash and redirect checks.
- Updated `tests/identity/access.spec.ts` line 133 to assert `**/login?next=%2Fstudents` after signed-out back-navigation to `/students`, and added `"a student returns to the portal page they opened after signing in"` verifying explicit sign-out -> plain `/login` (empty query), `/packages` -> `/login?next=%2Fpackages` -> `/packages` via password (`NAV-02`) and simulated Google OAuth (`NAV-03`), and session revocation (`DELETE FROM session`) on `/lessons` -> `/login?next=%2Flessons` -> `/lessons` after re-signing in (`NAV-04`).
- Updated `tests/identity/orders.spec.ts` to click `"Back to home"` and asserted `#nav-link-home` (`aria-current="page"`), `<h1>Home</h1>`, empty upcoming-lesson state (`"No upcoming lesson booked."`, `#home-next-book`), credits & validity (`"10 lessons left"`, `/Valid from /`), direct `/book` and `/packages` links (`HOME-02`, `HOME-04`), and open unpaid order details (`"Waiting for your payment"`, `"$270 USD"`, payment instructions — `PACK-01`, `PACK-02`, `HOME-03`) with zero horizontal overflow on phone.
- Extended `tests/identity/lessons.spec.ts` to navigate both `tom` (`DESKTOP`, 3 upcoming lessons) and `ana` (`PHONE`, 1 upcoming lesson) to Home (`/`) via `#nav-link-home`, verifying `<h1>Home</h1>`, `"Next lesson"`, `#home-next-zoom` (`href === ZOOM_URL`), `#home-all-lessons` (`href === "/lessons"`), `"And 2 more upcoming."` (present for `tom`, absent for `ana`), `#home-all-lessons` navigation back to `/lessons`, and `checkPage` (zero horizontal overflow + real-browser `axe-core`) on both desktop and phone (`HOME-01`).
- Executed the full CI gate (`pnpm check`) and full real-browser Playwright suite (`pnpm test:identity`) against the freshly built Workers with zero warnings and zero failures.

## Task Commits

Each task was committed atomically:

1. **Task 1 (tracer): Update and expand Playwright identity specs for `NAV-01..04`, `HOME-01..04`, and `PACK-01..02`** — `52d7f5a` (`test(01-05): add Phase 1 E2E journeys across website and portals`)
2. **Task 2: Run full CI gate (`pnpm check`) and full real-browser Playwright suite (`pnpm test:identity`)** — verification-only (no additional code edits required; both gates passed on first run)

## Files Created/Modified

- `tests/identity/website.spec.ts` — Added `PHONE` and `DESKTOP` `NAV-01` assertions and horizontal overflow checks across all 6 prerendered pages.
- `tests/identity/access.spec.ts` — Updated signed-out `/students` back-navigation expectation to `**/login?next=%2Fstudents` and added full `NAV-02`/`NAV-03`/`NAV-04` + explicit sign-out E2E test.
- `tests/identity/orders.spec.ts` — Updated `"Back to home"` link click and added Home empty-state, credits/validity, action-link, and open-order assertions on phone.
- `tests/identity/lessons.spec.ts` — Added desktop (`tom`) and phone (`ana`) `HOME-01` Next lesson assertions and `checkPage` (`axe-core` + overflow) audits on Home `/`.

## Verification

- `pnpm --filter @bubblychinese/identity-tests typecheck && pnpm lint && pnpm format:check`: passed with 0 errors and 0 warnings.
- `pnpm check` (exit 0, 5m02s):
  - `pnpm format:check`: All 481 matched files use the correct format.
  - `pnpm lint`: `oxlint --type-aware --deny-warnings` — 0 warnings, 0 errors across 389 files (304 rules).
  - `pnpm lint:design`: `designmd lint --format markdown DESIGN.md` — 0 errors, 0 warnings, 1 info.
  - `pnpm typecheck`: Passed across all workspaces and `scripts/tsconfig.json`.
  - `pnpm test`: **88 test files passed, 1,299 tests passed (0 failed)** across all 6 Vitest suites (`1 file / 15 tests`, `1 file / 10 tests`, `41 files / 737 tests`, `16 files / 204 tests`, `12 files / 222 tests`, `17 files / 111 tests`).
  - `pnpm build`: All 4 production builds succeeded (`@bubblychinese/web`, `@bubblychinese/members`, `@bubblychinese/admin`, `@bubblychinese/api`).
- `pnpm test:identity` (exit 0, 3m29s): **14/14 Playwright E2E tests passed** across `access.spec.ts` (5), `activation.spec.ts` (4), `lessons.spec.ts` (3), `orders.spec.ts` (1), and `website.spec.ts` (1), with zero console/page errors, zero horizontal overflow, and zero `axe-core` violations.
- Threat mitigations verified: T-01-11 (`cache-control: private, no-store`, `x-robots-tag: noindex, nofollow`, zero student data in SSR HTML, zero API/secret names in browser bundles, and CSP hash enforcement on prerendered pages all continuously verified in `access.spec.ts` and `website.spec.ts`).

## Decisions Made

None beyond the plan specification.

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered

None.

## User Setup Required

None — no external service configuration required.

## Next Phase Readiness

- All 5 plans of Phase 1 (`01-01` through `01-05`) are executed and verified end-to-end against built production Workers.
- Phase 1 is ready for final phase verification (`/gsd-verify-work` / phase verifier).

## Self-Check: PASSED
