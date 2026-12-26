---
phase: 01-clear-ways-between-website-and-portal
plan: 03
subsystem: portal-ui
tags: [portal-ui, navigation, auth, google-oauth, session, solidjs, vitest]
requires:
  - phase: 01-clear-ways-between-website-and-portal
    provides: Effect-free `safeReturnPath` and typed `portalClient.startGoogle(start, next?)` from Plan 01-02
provides:
  - Pure `loginPath()` helper and `?next=`-preserving `takeArrival()` in `packages/portal-ui/src/navigation.ts`
  - `goToLogin()` in `packages/portal-ui/src/session.ts` calling imported `go(loginPath())` across the ESM mock boundary
  - Return-path capture on expired sessions across `cached.ts`, `private.ts`, `session.ts`, and `Settings.tsx` (`Unauthenticated` only)
  - Password and Google sign-in return-path forwarding in `SignInForm` and `GoogleButton`
  - Pure Node unit tests (`navigation.unit.test.ts`) and DOM coverage in `apps/members` and `apps/admin`
affects:
  - 01-04 (student portal Start Page and `BuyPackage` `leaveIfEnded` wiring automatically inherit `?next=` capture)
  - 01-05 (Playwright identity journeys testing signed-out deep links, password & Google return, and expired sessions)
tech-stack:
  added: []
  patterns:
    - Pure `loginPath()` in `navigation.ts` paired with `goToLogin()` in `session.ts` calling imported `go(loginPath())` so Vitest mocks on `@bubblychinese/portal-ui/navigation` continue intercepting redirects
    - `takeArrival()` reads `URLSearchParams` and rewrites history keeping only validated `?next=` when stripping `error`/`error_description`/`#token`
    - Client-only `onSettled()` arrival reading in `SignInForm` keeping portal SSR HTML completely neutral
    - `Settings.tsx` distinguishes `401 Unauthenticated` (`forgetAnswers(); goToLogin();`) from `403 Forbidden` (`STALE` freshness notice)
key-files:
  created:
    - apps/members/tests/navigation.unit.test.ts
  modified:
    - packages/portal-ui/src/navigation.ts
    - packages/portal-ui/src/session.ts
    - packages/portal-ui/src/cached.ts
    - packages/portal-ui/src/private.ts
    - packages/portal-ui/src/GoogleButton.tsx
    - packages/portal-ui/src/AuthForms.tsx
    - packages/portal-ui/src/Settings.tsx
    - packages/portal-ui/src/index.ts
    - apps/members/tests/portal.dom.test.tsx
    - apps/admin/tests/cached.dom.test.tsx
key-decisions:
  - "Placed pure `loginPath()` in `navigation.ts` and `goToLogin()` in `session.ts` (calling imported `go(loginPath())`) so all 11 existing Vitest suites mocking `go` on `@bubblychinese/portal-ui/navigation` keep intercepting redirects without harness changes."
  - "Preserved explicit `#sign-out` in `SignedInPage.tsx` on plain `go('/login')` and kept `Settings.tsx` `403 Forbidden` rendering `STALE` while redirecting only `401 Unauthenticated` via `forgetAnswers(); goToLogin();`."
patterns-established:
  - "All expired-session redirects in `@bubblychinese/portal-ui` call `goToLogin()` (from `./session`) instead of hardcoded `go('/login')`."
requirements-completed:
  - NAV-02
  - NAV-03
  - NAV-04
status: complete
duration: 8min
completed: 2026-12-26
commits: 3
plan_head_before: 1077733303dfa282344ca8376fdbf72986dce369
plan_head_after: ab7c415566181523fb06fa33a512d45bfe54ecf9
actuals:
  tokens: 4427
  tasks: 3
  commits: 3
---

# Phase 1 Plan 03: Portal Return-After-Sign-In & Expired-Session Navigation Summary

**Return-to-intended-page (`?next=`) navigation wired end-to-end in `@bubblychinese/portal-ui` across signed-out deep links, password sign-in, Google sign-in, OAuth error retries, and expired sessions with zero browser storage.**

## Performance

- **Duration:** 8 min
- **Started:** 2026-12-26T08:09:28Z
- **Completed:** 2026-12-26T08:17:00Z
- **Tasks:** 3
- **Files modified:** 11 (1 created, 10 modified)

## Accomplishments

- Exported pure `loginPath()` (validated through `@bubblychinese/contracts/constants` `safeReturnPath`, never reading `location.hash`, returning plain `"/login"` for `"/"` and entry routes) and updated `takeArrival()` in `packages/portal-ui/src/navigation.ts` to return validated `next` and preserve `?next=` when stripping `error`/`error_description`/`#token` via `history.replaceState`.
- Exported `goToLogin()` from `packages/portal-ui/src/session.ts` (and re-exported it from `packages/portal-ui/src/index.ts`) calling imported `go(loginPath())`, and routed `leaveIfEnded`, `createCached` (`end()`), `createPrivate` (`ask()`), and `Settings.tsx` (`Unauthenticated` only, clearing cached answers with `forgetAnswers()` while keeping `403 Forbidden` on `STALE`) through `goToLogin()`.
- Kept explicit `#sign-out` in `packages/portal-ui/src/SignedInPage.tsx` on plain `go("/login")` with no `?next=`.
- Wired optional `next?: string | null` into `GoogleButton.tsx` (forwarded to `portalClient.startGoogle(props.start, props.next ?? undefined)`) and client-only `onSettled()` `takeArrival().next` state into `SignInForm` in `AuthForms.tsx` so password sign-in redirects to `next() ?? "/"` and Google sign-in forwards reactive `next={next()}` while SSR HTML remains neutral.
- Added 42 pure Node deterministic unit tests in `apps/members/tests/navigation.unit.test.ts` covering `safeReturnPath` and `loginPath`, extended `apps/members/tests/portal.dom.test.tsx` (password valid/unsafe `?next=`, Google OAuth retry keeping `?next=` after `?error=access_denied`, expired `/packages` redirect vs explicit sign-out, and `Settings` `401` vs `403`), and extended `apps/admin/tests/cached.dom.test.tsx` (nested `/students/s-1` expiry preserving `?next=%2Fstudents%2Fs-1`).

## Task Commits

Each task was committed atomically:

1. **Task 1 (tracer): Implement `loginPath`, preserved-next `takeArrival`, and `goToLogin` across `session`, `cached`, `private`, `Settings`, and `index`** — `5ca5dfa` (`feat(01-03): add loginPath, preserved-next takeArrival, and goToLogin redirects`)
2. **Task 2: Wire validated `next` into `SignInForm` and `GoogleButton` for password and Google sign-in return** — `d9cd895` (`feat(01-03): forward validated next path in SignInForm and GoogleButton`)
3. **Task 3: Add pure Node navigation unit tests and DOM tests for NAV-02, NAV-03, and NAV-04** — `ab7c415` (`test(01-03): add unit and DOM tests for portal return-path navigation`)

## Files Created/Modified

- `packages/portal-ui/src/navigation.ts` — Exported pure `loginPath()` and updated `Arrival` + `takeArrival()` to read and preserve validated `?next=`.
- `packages/portal-ui/src/session.ts` — Exported `goToLogin()` calling imported `go(loginPath())` and switched `leaveIfEnded()` to `goToLogin()`.
- `packages/portal-ui/src/cached.ts` — Switched `end()` redirect from `go("/login")` to `goToLogin()`.
- `packages/portal-ui/src/private.ts` — Switched `ask()` session-end redirect from `go("/login")` to `goToLogin()`.
- `packages/portal-ui/src/Settings.tsx` — Added `forgetAnswers(); goToLogin();` on `Unauthenticated` in `fail()` while keeping `Forbidden` displaying `STALE`.
- `packages/portal-ui/src/index.ts` — Re-exported `goToLogin` from `./session`.
- `packages/portal-ui/src/GoogleButton.tsx` — Added optional `next?: string | null` prop forwarded to `portalClient.startGoogle`.
- `packages/portal-ui/src/AuthForms.tsx` — Read `arrival.next` in `SignInForm` `onSettled()`, redirected password sign-in to `next() ?? "/"`, and passed `next={next()}` to `GoogleButton`.
- `apps/members/tests/navigation.unit.test.ts` — Added pure Node unit test suite for `safeReturnPath` and `loginPath` (42 tests).
- `apps/members/tests/portal.dom.test.tsx` — Added DOM tests for valid/unsafe `?next=`, Google error retry, expired vs explicit sign-out, and `Settings` `401` vs `403`.
- `apps/admin/tests/cached.dom.test.tsx` — Added DOM test verifying `createCached` session expiry on `/students/s-1` redirects to `/login?next=%2Fstudents%2Fs-1`.

## Verification

- `pnpm test:unit`: Passed across all 4 participating workspaces (`packages/site-api` 10/10, `apps/api` 80/80, `apps/members` 71/71 including 42 new `navigation.unit.test.ts` tests, `apps/web` 8/8).
- `pnpm --filter @bubblychinese/members test`: 11/11 test files passed (215/215 tests, including DOM, SSR, unit, and hydration).
- `pnpm --filter @bubblychinese/admin test`: 16/16 test files passed (204/204 tests, including DOM, SSR, and hydration).
- `pnpm typecheck`: Passed across all workspaces and `scripts/tsconfig.json`.
- `pnpm lint`: `oxlint --type-aware --deny-warnings` passed with 0 warnings and 0 errors across 387 files.
- `oxfmt --check`: Passed on all 11 touched files.
- Zero `sessionStorage` or `localStorage` usage in `packages/portal-ui/src/`, and zero stubs introduced.

## Decisions Made

None beyond the plan specification.

## Deviations from Plan

None — plan executed exactly as written.

## Issues Encountered

None.

## User Setup Required

None — no external service configuration required.

## Next Phase Readiness

- Shared `@bubblychinese/portal-ui` return-after-sign-in and expired-session navigation is complete and verified across both `apps/members` and `apps/admin`.
- Ready for Plan `01-04` (student portal Home page & `BuyPackage` `leaveIfEnded`) and Plan `01-05` (end-to-end Playwright identity tests).

## Self-Check: PASSED
