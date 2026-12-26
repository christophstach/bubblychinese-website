---
phase: 01-clear-ways-between-website-and-portal
plan: 02
subsystem: auth
tags: [contracts, effect-schema, better-auth, google-oauth, open-redirect, portal-ui]
requires: []
provides:
  - Effect-free `RETURN_PATH_MAX_LENGTH` and `safeReturnPath` validator in `@bubblychinese/contracts/constants`
  - `GoogleSignInSchema` (`Schema.optionalKey`) on `POST /api/auth/sign-in/google` with regenerated `portal.gen.ts` browser checks
  - Server-side `readOptionalBody` and validated `callbackURL`/`errorCallbackURL` resolution in `apps/api/src/authRoutes.ts`
  - Typed `portalClient.startGoogle(start, next?)` forwarding `{ next }` only for `"sign-in"`
affects:
  - 01-03 (portal return-after-sign-in client wiring consumes `safeReturnPath` and `portalClient.startGoogle`)
  - 01-05 (end-to-end Playwright return-after-sign-in verification)
tech-stack:
  added: []
  patterns:
    - Shared Effect-free URL path validator (`URL.parse` normalization + literal `"/api/"` check) imported by both browser and API
    - `Schema.optionalKey` for contract payload optional fields compatible with generated browser checks
    - `readOptionalBody` preserving empty-body and excess-key compatibility while returning `400 Validation` on malformed JSON
key-files:
  created: []
  modified:
    - packages/contracts/src/constants.ts
    - packages/contracts/src/accounts.ts
    - packages/contracts/src/auth.ts
    - packages/contracts/src/answers/portal.gen.ts
    - packages/portal-ui/src/client.ts
    - apps/api/src/authRoutes.ts
    - apps/api/tests/google.ts
    - apps/api/tests/auth.test.ts
    - apps/api/tests/contract.test.ts
    - apps/admin/tests/request.test.ts
key-decisions:
  - "Invalid or forbidden `next` strings (external URLs, `//`, backslashes, `#`, control chars, `%2f`/`%5c`, `/`, `/api`, `/api/*`, `/login`, `/activate`, `/recover`, `/reset`, and dot-segment traversals to them) fall back safely to `/` and `/login` rather than failing login, while malformed JSON or schema violations (non-string or >500-char `next`) return `400 Validation`."
  - "Empty-body `POST /api/auth/sign-in/google` requests remain `200` via `readOptionalBody` while `portalClient.startGoogle('sign-in', next?)` always sends `{}` or `{ next }` to satisfy the strict generated browser contract."
patterns-established:
  - "All same-origin portal return-path checks flow through `safeReturnPath` in `@bubblychinese/contracts/constants`."
requirements-completed:
  - NAV-02
  - NAV-03
status: complete
duration: 11min
completed: 2026-12-26
commits: 3
plan_head_before: eb9714c0ea53d5eb5eb8e945e49412ce2785da7f
plan_head_after: b810b7db48ac848f81d2f8d97c9682bc509457a0
actuals:
  tokens: 4046
  tasks: 3
  commits: 3
---

# Phase 1 Plan 02: Shared Return-Path Validator & Google Sign-In Contract Summary

**Effect-free `safeReturnPath` validator and typed optional `{ next?: string }` Google sign-in contract carrying validated `callbackURL`/`errorCallbackURL` through Better Auth OAuth state with zero browser storage.**

## Performance

- **Duration:** 11 min
- **Started:** 2026-12-26T07:57:11Z
- **Completed:** 2026-12-26T08:07:49Z
- **Tasks:** 3
- **Files modified:** 10

## Accomplishments

- Added `RETURN_PATH_MAX_LENGTH` (`500`) and Effect-free `safeReturnPath()` in `packages/contracts/src/constants.ts`, validating against length limits, leading `/`, protocol-relative `//`, backslashes, `#`, Unicode control characters (`/\p{Cc}/u`), percent-encoded path separators (`/%2f|%5c/iu`), `URL.parse` origin & dot-segment normalization, bare `/`, `/api` & `/api/*`, and portal entry routes (`/login`, `/activate`, `/recover`, `/reset` and their subpaths).
- Added `GoogleSignInSchema` (using `Schema.optionalKey`) in `packages/contracts/src/accounts.ts`, attached it to `POST /api/auth/sign-in/google` in `packages/contracts/src/auth.ts` (without a `Changes` annotation), and regenerated `packages/contracts/src/answers/portal.gen.ts` via `tests/answers.test.ts -u`.
- Narrowed `portalClient.startGoogle(start, next?)` in `packages/portal-ui/src/client.ts` to send `{ body: next === undefined ? {} : { next } }` for `"sign-in"` while keeping `"enroll"` and `"methods"` payload-free, and updated `apps/admin/tests/request.test.ts` (including assertions for `startGoogle("sign-in")` and `startGoogle("sign-in", "/packages")`).
- Implemented `readOptionalBody` and `safeReturnPath`-validated `callbackURL` / `errorCallbackURL` resolution in `apps/api/src/authRoutes.ts` (`signInWithGoogle`), preserving empty-body & excess-key `200` behavior and returning `400 Validation` on malformed JSON or schema violations.
- Added `startGoogleWithNext` / `signInWithGoogleNext` helpers in `apps/api/tests/google.ts`, updated `apps/api/tests/contract.test.ts` and `apps/api/tests/auth.test.ts`, and verified success redirects (`/packages`, `/lessons?view=all`), error redirects preserving `next=%2Fpackages` alongside `error=no_access`/`signup_disabled`, safe fallback for open-redirect and forbidden paths, and `400` responses for malformed JSON, non-string, and >500-char `next`.

## Task Commits

Each task was committed atomically:

1. **Task 1 (tracer): Add safeReturnPath, GoogleSignInSchema, regenerate portal.gen.ts, and update client.ts + request.test.ts** — `899c168` (`feat(01-02): add safeReturnPath, GoogleSignInSchema, and typed startGoogle next payload`)
2. **Task 2: Parse optional `{ next }` in `authRoutes.ts` and pass validated `callbackURL`/`errorCallbackURL` to Better Auth** — `8cf5888` (`feat(01-02): parse optional next path in signInWithGoogle and set validated callback URLs`)
3. **Task 3: Update and expand API Google OAuth and contract tests for return-after-sign-in** — `b810b7d` (`test(01-02): cover Google sign-in return paths, error preservation, and contract payloads`)

## Files Created/Modified

- `packages/contracts/src/constants.ts` — Exported `RETURN_PATH_MAX_LENGTH` and `safeReturnPath`.
- `packages/contracts/src/accounts.ts` — Exported `GoogleSignInSchema` using `Schema.optionalKey`.
- `packages/contracts/src/auth.ts` — Attached `payload: GoogleSignInSchema` to `signInWithGoogle`.
- `packages/contracts/src/answers/portal.gen.ts` — Regenerated generated browser input check for `POST /api/auth/sign-in/google`.
- `packages/portal-ui/src/client.ts` — Updated `portalClient.startGoogle` to accept optional `next` for `"sign-in"` only.
- `apps/api/src/authRoutes.ts` — Added `readOptionalBody`, `decodeGoogleSignIn`, and `safeReturnPath`-validated `callbackURL`/`errorCallbackURL`.
- `apps/api/tests/google.ts` — Added `startGoogleWithNext` and `signInWithGoogleNext` while keeping empty-body `startGoogle` intact.
- `apps/api/tests/contract.test.ts` — Updated `auth.signInWithGoogle` call to `{ payload: {} }` and added `{ payload: { next: "/packages" } }`.
- `apps/api/tests/auth.test.ts` — Updated malformed-JSON status expectation for `POST /api/auth/sign-in/google` to `400` and added full return-path, refusal, open-redirect fallback, and validation tests.
- `apps/admin/tests/request.test.ts` — Updated `POST /api/auth/sign-in/google` request input to `{ body: {} }` and verified `portalClient.startGoogle("sign-in", ...)` payloads.

## Verification

- `pnpm --filter @bubblychinese/api test`: 41/41 test files passed (737/737 tests, including `worker.test.ts`, `answers.test.ts`, `contract.test.ts`, `auth.test.ts`, `orders.test.ts`).
- `pnpm --filter @bubblychinese/admin exec vitest run tests/request.test.ts`: 9/9 tests passed.
- `pnpm typecheck`: Passed across all workspaces and `scripts/tsconfig.json`.
- `pnpm lint`: `oxlint --type-aware --deny-warnings` passed with 0 warnings and 0 errors across 386 files.
- `oxfmt --check` on all 10 touched files: Passed. (Note: pre-existing `.planning/*.md` files outside this plan still have unrelated `oxfmt` drift.)

## Decisions Made

None beyond the plan specification.

## Deviations from Plan

None — plan executed as written. Note that Task 2's standalone `pnpm --filter @bubblychinese/api typecheck` flagged only `apps/api/tests/contract.test.ts:56` (calling the old 0-arg `auth.signInWithGoogle()`), which was resolved as scheduled in Task 3, after which the full workspace `pnpm typecheck` passed cleanly.

## Issues Encountered

- Better Auth's `no_access` hook redirect appends `&error_description=no_access` in addition to `&error=no_access`, so `apps/api/tests/auth.test.ts` asserts `URL.searchParams.get("next")` and `URL.searchParams.get("error")` alongside `toContain("/login?next=%2Fpackages&error=no_access")`.

## User Setup Required

None — no external service configuration required.

## Next Phase Readiness

- `safeReturnPath`, `RETURN_PATH_MAX_LENGTH`, `GoogleSignInSchema`, regenerated `portal.gen.ts`, `apps/api/src/authRoutes.ts`, and `portalClient.startGoogle(start, next?)` are ready for Plan `01-03` (portal client return-after-sign-in wiring) and Plan `01-05` (Playwright identity journeys).

## Self-Check: PASSED
