# Phase 1: Clear Ways Between Website and Portal - Research

**Researched:** 2026-12-26
**Domain:** SolidJS 2.0 + TanStack Solid Router v2 + Effect v4 HttpApi + Better Auth 1.7.30 + Cloudflare Workers (monorepo: `apps/web`, `apps/members`, `apps/admin`, `apps/api`, `packages/portal-ui`, `packages/contracts`)
**Confidence:** HIGH

<user_constraints>

## User Constraints (from CONTEXT.md)

### Locked Decisions

#### Website Sign-In Entry (NAV-01)

- **Destination URL:** Use `getMembersUrl()` (consistent with `BookingCta.tsx` and `book.$kind.tsx`). Signed-out students are redirected to `/login` automatically; already signed-in students land directly on `/` without an unnecessary sign-in screen.
- **Header placement (desktop & tablet `>= 768px`):** Add a quiet `"Sign in"` link (`id="header-link-signin"`) in `SiteHeader` actions before the `"Book Free Call"` coral CTA so `"Book Free Call"` remains the sole primary CTA in the header.
- **Mobile placement (`< 768px`):** Include `"Sign in"` (`id="mobile-nav-link-signin"`) inside `#mobile-nav-drawer` in `SiteHeader` so every mobile visitor can open it from the menu on any page without crowding the 390px top bar.
- **Footer placement (all viewports):** Include a `"Student Portal"` or `"Sign in"` link (`id="footer-link-signin"`) in `SiteFooter` alongside the main page links so it is also visible at the bottom of every page without opening the mobile menu. _(Note: `01-UI-SPEC.md` locks the exact label to `"Sign in"` across all three entry points.)_

#### Return to Intended Portal Page (NAV-02, NAV-03, NAV-04)

- **Query parameter mechanism:** Pass the intended destination as `/login?next=<encoded-path>` (no `sessionStorage` or `localStorage`, honoring the strict no-browser-storage privacy rule).
- **Safe path validation (shared + server-enforced):** A `safeReturnPath` helper accepts only same-origin relative paths starting with `/` (rejecting `//`, backslashes, control characters, `/api/...`, `/login`, `/activate`, `/recover`, `/reset`, and bare `/`). When the current path is `/` or invalid, redirect to plain `/login` without `?next=`.
- **Expired-session capture (NAV-04):** Centralize `goToLogin()` in `packages/portal-ui/src/navigation.ts` and call it from `createCached`, `createPrivate`, `leaveIfEnded`, and any form/mutation failure path that handles `Unauthenticated`/`Forbidden` so expired sessions always preserve `window.location.pathname + window.location.search`. _(See Pitfall 1 below regarding ES module mock boundaries: keep pure `loginPath()` in `navigation.ts` and put `goToLogin()` in `session.ts` calling imported `go(loginPath())`, so all 11 existing `vi.mock("@bubblychinese/portal-ui/navigation", ...)` suites continue intercepting `go`.)_
- **Explicit sign-out stays clean:** Clicking "Sign out" in `SignedInPage` continues to call `go("/login")` with no `?next=` parameter so a different user signing in lands on `/`.
- **Password sign-in (NAV-02):** `SignInForm` reads `next` from `takeArrival()` / `window.location.search` (preserving `?next=` when stripping `?error=`) and redirects to `next ?? "/"` on success.
- **Google sign-in (NAV-03):** Extend `POST /api/auth/sign-in/google` in `packages/contracts` and `apps/api/src/authRoutes.ts` to accept an optional `{ next?: string }` payload validated against the same safe-relative-path rule. Pass `callbackURL: origin + (next ?? "/")` and `errorCallbackURL: origin + (next ? "/login?next=" + encodeURIComponent(next) : "/login")` to Better Auth so OAuth state handles the return server-side with zero browser storage. Regenerate `packages/contracts/src/answers/*.gen.ts`.
- **Shared portal benefit:** Both `members` and `admin` portals share `SignedInPage`, `SignInForm`, `GoogleButton`, `createCached`, `createPrivate`, and `authRoutes.ts`, so return-after-sign-in works identically across both portals.

#### Student Portal Start Page (HOME-01, HOME-02, HOME-03, HOME-04)

- **Navigation & page framing:** Rename the first `members` nav tab in `SignedInPage.tsx` from `"Profile"` to `"Home"` (`id="nav-link-home"`). Title the `/` route `"Home"` (matching admin's `"Today"`). Update back-links in `packages.tsx`, `BuyPackage.tsx`, and `apps/members/src/routes/__root.tsx` to refer to `"Home"` instead of `"Your profile"`.
- **Next lesson card/section (HOME-01):** Add a `<NextLesson />` component on `/` backed by `createCached(["lessons"], portalClient.lessons)` (reusing the exact cache key as `/lessons`). Display the single earliest upcoming lesson (`isUpcoming(lesson, now)` sorted by `startsAt`) with its `DayLeaf`, `LessonTime` in the student's detected timezone, `LessonState` badge, Zoom link (`Open Zoom ↗` via `webAddress(lesson.zoomUrl)`), and a link to `"All lessons"` (`/lessons`). Show a helpful empty state (`"No upcoming lesson booked."` + link to `/book`) when none is scheduled.
- **Lessons left & validity (HOME-02):** Keep `<ExpiryNotice />` and `<MyPackages />` on `/` so students immediately see remaining lessons, pearls, and validity dates (`Valid from ... to ...`).
- **Open payments (HOME-03):** Keep `<OpenOrders />` on `/` so every unpaid order is shown with package size, amount, reference, and payment instructions.
- **Direct actions (HOME-04):** Keep direct `"Book a lesson"` (`/book`) and `"Buy a package"` (`/packages`) actions clearly accessible from `/`.
- **Account details:** Keep `<ProfileView />` (`"Your details"`) in the secondary column so students can still see their name and email on `/` without crowding the action-first primary column.

#### Verification of PACK-01 & PACK-02

- Confirm PR #20 (`BuyPackage`, `OpenOrders`, `POST /api/v1/member/orders`, `GET /api/v1/member/orders`, and `tests/identity/orders.spec.ts`) continues to pass and satisfies PACK-01 and PACK-02 after start-page label updates.

### the agent's Discretion

- Exact CSS classes and spacing tokens in `packages/portal-ui/src/portal.css` and `apps/web/src/styles/sections.css` (governed by `01-UI-SPEC.md` and `DESIGN.md`).
- Whether `NextLesson` shows a compact summary count of additional upcoming lessons (e.g. "and N more" / "See all lessons") alongside the next lesson. _(Specified in `01-UI-SPEC.md` as `"And {moreCount} more upcoming."`.)_

### Deferred Ideas (OUT OF SCOPE)

None — all items belong cleanly to Phase 1 or subsequent roadmap phases.
</user_constraints>

<phase_requirements>

## Phase Requirements

| ID                    | Description                                                                                              | Research Support                                                                                                                                                                                                                                                                                                                                                                                                       |
| --------------------- | -------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| PACK-01               | A signed-in student orders the next package in the portal without typing their name or email             | Already merged (PR #20): `POST /api/v1/member/orders` (`apps/api/src/orders.ts:120-143`), `BuyPackage.tsx`, verified by `apps/api/tests/orders.test.ts:116-163`, `apps/members/tests/packages.dom.test.tsx:39-62`, `tests/identity/orders.spec.ts:62-91`. Add `leaveIfEnded` on order failure and update `#buy-done` copy + `orders.spec.ts:73`.                                                                       |
| PACK-02               | A student sees each unpaid order in the portal with the amount and how to pay                            | Already merged (PR #20): `GET /api/v1/member/orders` (`apps/api/src/orders.ts:116-118`), `OpenOrders.tsx` (`HowToPay`), verified by `apps/members/tests/packages.dom.test.tsx:64-70` and `tests/identity/orders.spec.ts:73-84`. Preserved on portal Home (`/`).                                                                                                                                                        |
| NAV-01                | A student can open the portal's sign-in from every page of the website, on phone and desktop             | Add `"Sign in"` (`getMembersUrl()`, same-tab `<a>`) in `SiteHeader.tsx` (`#header-link-signin` at `>= 768px`, `#mobile-nav-link-signin` in `#mobile-nav-drawer` at `< 768px`) and `SiteFooter.tsx` (`#footer-link-signin` on all viewports). Zero CSP/prerender impact; `a11y.test.tsx` checks all 12 routes for unique IDs.                                                                                           |
| NAV-02                | A student who opens a portal page while signed out arrives at that page after signing in with a password | Share `safeReturnPath` in `packages/contracts/src/constants.ts`; redirect unauthenticated portal visits to `/login?next=<encoded>` via `loginPath()`/`goToLogin()`; preserve `?next=` in `takeArrival()`; redirect to `next ?? "/"` on password sign-in in `SignInForm`.                                                                                                                                               |
| NAV-03                | The same works when they sign in with Google                                                             | Add optional `GoogleSignInSchema` (`{ next?: string }`, `Schema.optionalKey`) to `POST /api/auth/sign-in/google` in `packages/contracts/src/accounts.ts` & `auth.ts`, regenerate `packages/contracts/src/answers/portal.gen.ts`, pass validated `callbackURL`/`errorCallbackURL` to Better Auth `1.7.30` in `apps/api/src/authRoutes.ts` (verified against `origin-check.mjs`, `trusted-origins.mjs`, `callback.mjs`). |
| NAV-04                | A student whose session has ended returns to the page they were on after signing in again                | Route `createCached`, `createPrivate`, `leaveIfEnded`, `BuyPackage.tsx` (missing `leaveIfEnded`!), and `Settings.tsx` (`Unauthenticated` only — keeping `Forbidden: STALE` intact!) through `goToLogin()` while keeping explicit sign-out (`SignedInPage.tsx:107`) on plain `go("/login")`.                                                                                                                            |
| HOME-01               | A student sees their next lesson, with its time and Zoom link, on the first page after signing in        | New `apps/members/src/components/NextLesson.tsx` backed by `createCached(["lessons"], portalClient.lessons)` (same cache key as `/lessons`), reusing `isUpcoming`, `DayLeaf`, `LessonTime`, `LessonState`, `webAddress`, `detectTimezone`, `timezoneText`, `createWatch`, and `Unavailable`.                                                                                                                           |
| HOME-02               | A student sees there how many lessons are left and until when they are valid                             | Keep `<ExpiryNotice />` and `<MyPackages />` (`PackageList` shows `N lessons left`, `.bc-pearls`, and `Valid from ... to ...`) in the primary column of `apps/members/src/routes/index.tsx`.                                                                                                                                                                                                                           |
| HOME-03               | A student sees there which payments are open                                                             | Keep `<OpenOrders />` (`Waiting for your payment` + `HowToPay`) in the primary column of `apps/members/src/routes/index.tsx`.                                                                                                                                                                                                                                                                                          |
| HOME-04               | A student can go from there directly to booking a lesson or buying a package                             | Keep `#profile-book-link` (`Book a lesson` -> `/book`) and `#profile-packages-link` (`<BuyLink />` -> `/packages`) in the `Lessons` card, plus `#home-next-book` (`Book your next lesson` -> `/book`) in `NextLesson`'s empty state and `#home-all-lessons` (`All lessons` -> `/lessons`).                                                                                                                             |
| </phase_requirements> |

## Summary

Phase 1 spans four existing workspaces (`apps/web`, `packages/contracts`, `packages/portal-ui`, `apps/api`, `apps/members`) and requires **zero new external dependencies**. All core architectural pieces—TanStack Query caching via `createCached`, contract-generated browser request validators (`packages/contracts/src/answers/*.gen.ts`), Better Auth 1.7.30 social OAuth with `trustedOrigins`, and PR #20's in-portal package ordering (`BuyPackage`, `OpenOrders`, `POST/GET /api/v1/member/orders`)—are already in place and thoroughly tested.

Deep inspection of the codebase uncovered **six non-obvious gotchas** that directly shape safe planning and execution:

1. **ES module mock boundary for `goToLogin()`:** 11 test files mock `@bubblychinese/portal-ui/navigation` with `vi.mock(..., async (original) => ({ ...(await original()), go: vi.fn() }))`. If `goToLogin()` called `go()` from inside `navigation.ts`, Vitest mocks would NOT intercept it. Putting pure `loginPath()` in `navigation.ts` and `goToLogin()` in `session.ts` (calling the imported `go(loginPath())`) preserves all 11 test suites.
2. **Existing Playwright test `tests/identity/access.spec.ts:132-133` will break if unchanged:** `ines` signs out from `/students` and runs `await ines.goBack(); await ines.waitForURL("**/login");`. Returning to `/students` while signed out will now redirect to `/login?next=%2Fstudents`, which Playwright's `"**/login"` glob does not match.
3. **`BuyPackage.tsx` and `Settings.tsx` expired-session handling:** `BuyPackage.tsx:51-60` currently omits `leaveIfEnded(result.failure)` on `placeOrder` failure; `Settings.tsx:23-32` uses `Forbidden` for `requireRecent` freshness (`STALE`), so it must redirect ONLY on `Unauthenticated`, NOT via `leaveIfEnded` (which also redirects on `Forbidden`).
4. **`takeArrival()` currently strips all query parameters:** `packages/portal-ui/src/navigation.ts:72` replaces the URL with bare `pathname`, which would erase `?next=` after a failed Google OAuth return (`/login?next=%2Fpackages&error=access_denied`).
5. **Contract payload rules for `POST /api/auth/sign-in/google`:** `answers.test.ts` rejects `Schema.optional(...)` (must use `Schema.optionalKey(...)`). Adding a payload makes `RouteInput<"POST /api/auth/sign-in/google">` require `{ body: ... }`, which affects `packages/portal-ui/src/client.ts:177` and `apps/admin/tests/request.test.ts:119`. On the server (`apps/api/src/authRoutes.ts`), `apps/api/tests/google.ts:65` and `apps/api/tests/auth.test.ts:217` send an empty body (must stay valid 200), `auth.test.ts:69` sends `{ scopes: ["x"] }` (excess keys ignored -> 200), and `auth.test.ts:156` sends `"no JSON"` (should update to expect 400 once the endpoint parses JSON).
6. **Build-time `VITE_MEMBERS_URL` in `tests/identity/website.spec.ts`:** A plain `pnpm build` bakes `"https://members.bubblychinese.academy"` into `apps/web/dist/client/*.html`, so Playwright website tests must assert link visibility and `href` attributes rather than clicking out to the live domain.

**Primary recommendation:** Put a single Effect-free `safeReturnPath` helper in `packages/contracts/src/constants.ts`, wire `loginPath()` (`navigation.ts`) + `goToLogin()` (`session.ts`) across all expired-session redirects, extend `POST /api/auth/sign-in/google` with `Schema.optionalKey` + `answers.test.ts -u`, add `"Sign in"` to `SiteHeader`/`SiteFooter`, and build `<NextLesson />` on the renamed `"Home"` start page sharing the `["lessons"]` cache key.

## Project Constraints (from AGENTS.md)

_(No `./GEMINI.md` or `./.claude/CLAUDE.md` exists in this repo; `./AGENTS.md` is the authoritative project instruction file.)_

- **SolidJS 2.0 (`solid-js@^2.0.5`, `@solidjs/web@^2.0.5`) — NOT 1.x:** Two-argument `createEffect(sourceFn, effectFn)` returning cleanup directly; writable derived signals via `createSignal(() => derived)`; `omit()` from `solid-js`; `JSX` / `useHead` from `@solidjs/web`. [VERIFIED: AGENTS.md:72-76]
- **Effect v4 (`effect@^4.2.1`) — NOT v3:** Root `prepare` patches `tsc` and `oxlint` (`@effect/language-service`). [VERIFIED: AGENTS.md:77-79]
- **Strict TypeScript & zero-warning `oxlint`:** `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `verbatimModuleSyntax` (`import type` required), no `any`, no type assertions, no non-null assertions, no `console`; every `oxlint-disable` names one rule and explains why after `--`. [VERIFIED: AGENTS.md:85-86]
- **Plain modular CSS only (no Tailwind):** Cascade layers `@layer reset, tokens, base, components, layout`, `.bc-*` BEM classes, design tokens from `@bubblychinese/ui/tokens.css`, validated by `pnpm lint:design` (`DESIGN.md`). [VERIFIED: AGENTS.md:84]
- **Zero browser storage for private/auth state:** Never store private data or auth redirect state in `sessionStorage` or `localStorage`. [VERIFIED: AGENTS.md:90]
- **Portal navigation convention:** Ordinary `<a href>` links handled by `followLinks()`; `visit()` for in-portal transitions; `go()` for everything beginning or ending a session. [VERIFIED: AGENTS.md:90]
- **Contracts & generated checks:** Import `@bubblychinese/contracts/constants` in browser code to avoid bundling Effect. Never hand-edit `packages/contracts/src/answers/*.gen.ts` (regenerate with `pnpm --filter @bubblychinese/api exec vitest run tests/answers.test.ts -u`) or `routeTree.gen.ts`. [VERIFIED: AGENTS.md:64,96]
- **Prerendered static website:** Pages in `apps/web/prerender.ts` (`/`, `/classes`, `/pricing`, `/about`, `/imprint`, `/privacy`) must produce identical HTML for every visitor at build time; never read request, cookies, or current time. [VERIFIED: AGENTS.md:99]
- **Verification gate:** Always run `pnpm check` (`format:check && lint && lint:design && typecheck && test && build`) and, for portal/account changes, `pnpm test:identity` after building. Never run `deploy` or `destroy` without explicit user confirmation. [VERIFIED: AGENTS.md:20,40,105]

## Architectural Responsibility Map

| Capability                                    | Primary Tier                                                                                                                     | Secondary Tier                                                                                 | Rationale                                                                                                                                                                                                                    |
| --------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Website `"Sign in"` links (`NAV-01`)          | CDN / Static (`apps/web` prerendered HTML + SSR fallback)                                                                        | Browser / Client (mobile drawer toggle)                                                        | Links use build-time `getMembersUrl()` and require zero runtime user state, preserving static prerendering and hash-based CSP.                                                                                               |
| Safe return-path validation (`NAV-02..04`)    | API / Backend (`apps/api/src/authRoutes.ts`)                                                                                     | Browser / Client (`packages/portal-ui`) via shared `@bubblychinese/contracts/constants`        | Server enforcement guarantees Better Auth OAuth `callbackURL`/`errorCallbackURL` cannot become an open redirect; client validation prevents invalid `?next=` propagation and ensures `/` stays clean.                        |
| Expired-session capture & redirect (`NAV-04`) | Browser / Client (`packages/portal-ui` `cached.ts`, `private.ts`, `session.ts`)                                                  | API / Backend (returns `401 Unauthenticated` / `403 Forbidden`)                                | API remains stateless and returns `401`/`403`; client clears in-memory TanStack Query cache and performs a full `go(loginPath())` reload so no private data remains in tab memory.                                           |
| Google OAuth return-to-path (`NAV-03`)        | API / Backend (`apps/api/src/authRoutes.ts` + Better Auth `1.7.30` OAuth state)                                                  | Browser / Client (`SignInForm` -> `GoogleButton` -> `portalClient.startGoogle`)                | Better Auth stores `callbackURL` and `errorCallbackURL` inside server-side signed/stored OAuth state (`verification` table), avoiding browser storage completely.                                                            |
| Student portal Start Page (`HOME-01..04`)     | Browser / Client (`apps/members/src/routes/index.tsx` + `NextLesson`, `MyPackages`, `ExpiryNotice`, `OpenOrders`, `ProfileView`) | API / Backend (existing `/api/v1/member/*` endpoints; neutral SSR shell holds no student data) | Portal SSR renders only the neutral shell (`cache-control: private, no-store`); client fetches and caches per-tab in memory via `createCached` (`["lessons"]`, `["packages"]`, `["expiring"]`, `["orders"]`, `["profile"]`). |
| In-portal package ordering (`PACK-01..02`)    | API / Backend (`apps/api/src/orders.ts`)                                                                                         | Browser / Client (`BuyPackage.tsx`, `OpenOrders.tsx`)                                          | Already implemented in PR #20; server derives student identity, prices, and payment instructions authoritatively.                                                                                                            |

## Standard Stack

No new packages are added in Phase 1. All work builds on the verified workspace stack:

### Core

| Library                     | Version                                                   | Purpose                                      | Why Standard                                                                                |
| --------------------------- | --------------------------------------------------------- | -------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `solid-js` / `@solidjs/web` | `^2.0.5` [VERIFIED: apps/members/package.json:18-20]      | Reactive UI & SSR hydration                  | Project standard across `apps/web`, `apps/members`, `apps/admin`, `packages/portal-ui`      |
| `@tanstack/solid-router`    | `2.0.0-rc.12` [VERIFIED: apps/members/package.json:19]    | File-based routing                           | Drives routes in `apps/web`, `apps/members`, `apps/admin`                                   |
| `@tanstack/query-core`      | `^5.108.9` [VERIFIED: packages/portal-ui/package.json:25] | In-memory per-tab caching via `createCached` | Shared cache (`["lessons"]`, `["packages"]`, `["orders"]`, `["me"]`) cleared on session end |
| `effect`                    | `^4.2.1` [VERIFIED: packages/contracts/package.json:19]   | Schema & HttpApi contracts                   | Single source of truth for API schemas and generated browser validators                     |
| `better-auth`               | `1.7.30` [VERIFIED: apps/api/package.json:14]             | Session & Google OAuth engine                | Handles `callbackURL`, `errorCallbackURL`, `trustedOrigins`, and `__Host-` cookies          |

### Supporting (Testing & Verification)

| Library                          | Version                                                              | Purpose                                                             | When to Use                                                                |
| -------------------------------- | -------------------------------------------------------------------- | ------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| `vitest`                         | `^5.1.2` [VERIFIED: apps/members/package.json:31]                    | Unit, API SQLite, DOM, SSR, hydration tests                         | Every task & wave check                                                    |
| `@solidjs/testing-library`       | `1.0.0-rc.2` [VERIFIED: apps/members/package.json:23]                | Solid 2.0 component DOM tests                                       | `NextLesson`, `SignInForm`, `BuyPackage`, `SiteHeader`, `SiteFooter` tests |
| `axe-core` + `jsdom`             | `^4.14.1` / `^31.2.0` [VERIFIED: apps/members/package.json:27-28]    | Automated SSR accessibility & duplicate-ID audits                   | `apps/web/tests/a11y.test.tsx`, `apps/members/tests/ssr.test.tsx`          |
| `@playwright/test` + `miniflare` | workspace (`tests/identity`) [VERIFIED: tests/identity/academy.ts:4] | Real-browser E2E across all 3 Workers + API + D1 + simulated Google | `pnpm test:identity` after `pnpm build`                                    |

### Package Legitimacy Audit

No external packages are installed in Phase 1. Package legitimacy gate: **N/A (zero new dependencies)**.

## Architecture Patterns

### System Architecture Diagram

```
[Website Static/SSR: apps/web]
  SiteHeader (#header-link-signin / #mobile-nav-link-signin)
  SiteFooter (#footer-link-signin)
  Pricing / Buy pages (/packages deep link)
         │  <a href={getMembersUrl() + optionalPath}> (same tab)
         ▼
[Student Portal: apps/members (or Admin: apps/admin)]
  SignedInPage -> createCached(["me"], portalClient.me)
  Data hooks   -> createCached / createPrivate / leaveIfEnded
         │
         ├─ 200 OK ──────────────────────────────────────────────────────┐
         │                                                               │
         └─ 401 Unauthenticated / 403 Forbidden                          │
                │                                                        │
                ▼                                                        │
        goToLogin() [session.ts] -> go(loginPath()) [navigation.ts]      │
          ├─ pathname === "/" or invalid -> /login                       │
          └─ safe path (e.g. /packages)  -> /login?next=%2Fpackages      │
                │                                                        │
                ▼                                                        │
        [SignInForm on /login]                                           │
          takeArrival() strips ?error= but keeps validated ?next=        │
          ├─ Password: POST /api/auth/sign-in/email -> go(next ?? "/") ──┤
          └─ Google:   POST /api/auth/sign-in/google { next? }           │
                │                                                        │
                ▼                                                        │
        [API Worker: apps/api/src/authRoutes.ts]                         │
          safeReturnPath(body.next) -> Better Auth /sign-in/social       │
            callbackURL:      origin + (next ?? "/")                     │
            errorCallbackURL: origin + ("/login?next=..." | "/login")    │
                │                                                        │
                ▼                                                        │
        [Google OAuth -> GET /api/auth/callback/google]                  │
          ├─ Success -> 302 Location: origin + (next ?? "/") ────────────┤
          └─ Error   -> 302 Location: origin + /login?next=...&error=... │
                                                                         │
                                                                         ▼
                                              [Intended Page or Start Page "/"]
                                                Home (/):
                                                  ├─ <NextLesson />   ["lessons"]
                                                  ├─ <ExpiryNotice /> ["expiring"]
                                                  ├─ <MyPackages />   ["packages"]
                                                  ├─ <OpenOrders />   ["orders"]
                                                  └─ <ProfileView />  ["profile"]
```

### Detailed Investigation 1: Complete Audit of Every `/login` Redirect & Expired-Session Path

#### A. Core Redirect Call Sites in `packages/portal-ui`

| File & Lines                                                                                                  | Current Code (verbatim)                                                                                   | Phase 1 Action                                                              |
| ------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| `packages/portal-ui/src/cached.ts:78-82` [VERIFIED: packages/portal-ui/src/cached.ts:78-82]                   | `const end = () => { forgetAnswers(); setState({ status: "signed-out" }); go("/login"); };`               | Replace `go("/login")` with `goToLogin()` (imported from `./session`).      |
| `packages/portal-ui/src/private.ts:26-31` [VERIFIED: packages/portal-ui/src/private.ts:26-31]                 | `const ended = result.failure === "Unauthenticated"                                                       |                                                                             | result.failure === "Forbidden";`...`if (ended) go("/login");`      | Replace `go("/login")` with `goToLogin()` (imported from `./session`).                                                        |
| `packages/portal-ui/src/session.ts:7-11` [VERIFIED: packages/portal-ui/src/session.ts:7-11]                   | `export function leaveIfEnded(failure: FailureTag): boolean { const ended = failure === "Unauthenticated" |                                                                             | failure === "Forbidden"; if (ended) go("/login"); return ended; }` | Define `export function goToLogin(): void { go(loginPath()); }` in `session.ts` and call `goToLogin()` inside `leaveIfEnded`. |
| `packages/portal-ui/src/SignedInPage.tsx:106-108` [VERIFIED: packages/portal-ui/src/SignedInPage.tsx:106-108] | `const result = await portalClient.signOut(); if (result.ok                                               |                                                                             | result.failure === "Unauthenticated") go("/login");`               | **KEEP plain `go("/login")`!** Explicit sign-out must never preserve `?next=`.                                                |
| `packages/portal-ui/src/Activation.tsx:76-77` [VERIFIED: packages/portal-ui/src/Activation.tsx:76-77]         | `go(signedIn ? "/" : "/login");`                                                                          | **KEEP plain `"/login"`!** Post-activation fallback is on `/activate`.      |
| `packages/portal-ui/src/SignedInPage.tsx:76-77` [VERIFIED: packages/portal-ui/src/SignedInPage.tsx:76-77]     | `if (id !== undefined && before !== undefined && id !== before) go(window.location.pathname);`            | Keep as-is (different user signed in in another tab; reloads current path). |

#### B. Form Submission Audit (Student Portal + Shared + Admin)

- **Already calling `leaveIfEnded` (automatically gain `?next=` once `leaveIfEnded` calls `goToLogin()`):**
  - `apps/members/src/components/BookLesson.tsx:173` (`if (leaveIfEnded(failure)) return;`) [VERIFIED: apps/members/src/components/BookLesson.tsx:173]
  - `apps/members/src/components/MoveForm.tsx:77` (`if (leaveIfEnded(failure)) return;`) [VERIFIED: apps/members/src/components/MoveForm.tsx:77]
  - `apps/members/src/components/CancelForm.tsx:44` (`if (leaveIfEnded(failure)) return;`) [VERIFIED: apps/members/src/components/CancelForm.tsx:44]
  - `apps/members/src/components/WeeklyForm.tsx:329` (`if (leaveIfEnded(failure)) return;`) [VERIFIED: apps/members/src/components/WeeklyForm.tsx:329]
  - `apps/members/src/components/session.ts:5` (via `timesFrom`, which calls `leaveIfEnded` at `packages/portal-ui/src/session.ts:18`) [VERIFIED: packages/portal-ui/src/session.ts:18]
  - `packages/portal-ui/src/SeriesPlanner.tsx:348` (`leaveIfEnded(answer.failure);`) [VERIFIED: packages/portal-ui/src/SeriesPlanner.tsx:348]
  - Admin forms already calling `leaveIfEnded`: `AttentionList.tsx:48`, `BookForStudent.tsx:55,72,205,262,335`, `ChangeForms.tsx:123,274`, `Introductions.tsx:68`, `MarkButtons.tsx:44`, `RestChangeForm.tsx:130`, `SettleForm.tsx:144`, `UndoSettlement.tsx:45`, `TimeEntry.tsx:29`.
- **MUST FIX in Phase 1 (Student Portal & Shared):**
  1. `apps/members/src/components/BuyPackage.tsx:51-60` [VERIFIED: apps/members/src/components/BuyPackage.tsx:51-60]:
     ```tsx
     const result = await portalClient.placeOrder(order, keyFor(order));
     if (left()) return;
     if (result.ok) setPlaced(result.value);
     else
       setProblem(
         failureMessage(result.failure, {
           TemporaryFailure:
             "We can’t tell whether your order arrived. Press the button again, you won’t order twice.",
         }),
       );
     ```
     **Fix:** Add `else if (leaveIfEnded(result.failure)) return;` before `else setProblem(...)`.
  2. `packages/portal-ui/src/Settings.tsx:23-32` [VERIFIED: packages/portal-ui/src/Settings.tsx:23-32]:
     ```tsx
     const fail = (failure: FailureTag) => {
       setNotice({
         tone: "problem",
         text: failureMessage(failure, {
           Forbidden: STALE,
           Unauthenticated: "You’ve been signed out. Sign in again to continue.",
           Conflict: "That didn’t change anything. You always need at least one way to sign in.",
         }),
       });
     };
     ```
     **CRITICAL distinction:** On `/settings`, `POST /api/auth/methods/password`, `/methods/unlink`, and `/methods/google` return `403 Forbidden` when `requireRecent` fails (valid session, not recently authenticated -> must show `STALE`, verified by `apps/members/tests/portal.dom.test.tsx:338-347`). They return `401 Unauthenticated` when the session actually ended!
     **Fix:** In `Settings.tsx`'s `fail(failure)`, redirect ONLY on `Unauthenticated` (`if (failure === "Unauthenticated") { forgetAnswers(); goToLogin(); return; }`), NEVER on `Forbidden`!
- **Admin forms without `leaveIfEnded` (informational — admin mutation UX is outside Phase 1 scope, though `SignedInPage` already redirects on load/focus):** `NewStudent.tsx:25-34`, `OrderDetail.tsx:29-38`, `PaymentForm.tsx:58-70`, `PackagePanel.tsx:51-57,80-97`, `PaymentSettings.tsx:50-62`, `CalendarPanel.tsx:126-148`, `InvitationPanel.tsx:45-58`, `ResetPanel.tsx:15-24`, `StudentDetail.tsx`, `HoursForm.tsx`.

#### C. Audit of Existing Tests Asserting `"/login"`

| Test File & Line                                                                                                                                                                                                   | `window.location.pathname` in Test                                               | Impact                                                                                                                                                                                          |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/members/tests/portal.dom.test.tsx:251,271,309,321` [VERIFIED: apps/members/tests/portal.dom.test.tsx:59,251-321]                                                                                             | `"/"` (set in `beforeEach`)                                                      | **None** — bare `/` redirects to plain `"/login"`.                                                                                                                                              |
| `apps/members/tests/lessons.dom.test.tsx:673,1244` [VERIFIED: apps/members/tests/lessons.dom.test.tsx:673,1244]                                                                                                    | `"/"` (jsdom default)                                                            | **None** — bare `/` redirects to plain `"/login"`.                                                                                                                                              |
| `apps/admin/tests/today.dom.test.tsx:445`, `lessons.dom.test.tsx:811`, `series.dom.test.tsx:355`, `cached.dom.test.tsx:155`, `directory.dom.test.tsx:114,245` [VERIFIED: apps/admin/tests/cached.dom.test.tsx:155] | `"/"` (jsdom default)                                                            | **None** — bare `/` redirects to plain `"/login"`.                                                                                                                                              |
| `tests/identity/access.spec.ts:74,88,90` & `activation.spec.ts:96` [VERIFIED: tests/identity/access.spec.ts:74-90]                                                                                                 | `"/"` (`tom` and `ana` are on `/`)                                               | **None** — stays `**/login`.                                                                                                                                                                    |
| **`tests/identity/access.spec.ts:132-133`** [VERIFIED: tests/identity/access.spec.ts:129-133]                                                                                                                      | **`"/students"`** (`ines` signs out from `/students` then calls `ines.goBack()`) | **BREAKS unless updated!** `goBack()` lands on `/students` while signed out -> redirects to `/login?next=%2Fstudents`. Update line 133 to `await ines.waitForURL("**/login?next=%2Fstudents")`. |
| **`tests/identity/orders.spec.ts:73`** [VERIFIED: tests/identity/orders.spec.ts:73]                                                                                                                                | N/A (`getByRole("link", { name: "Back to your profile" })`)                      | **BREAKS when `#buy-done` copy changes!** Update to `"Back to home"`.                                                                                                                           |

---

### Detailed Investigation 2: Better Auth 1.7.30 `callbackURL` & `errorCallbackURL` Verification

Verified directly in the installed Better Auth `1.7.30` runtime files:

- **Trusted origin check (`apps/api/node_modules/better-auth/dist/api/middlewares/origin-check.mjs:48-70` & `dist/auth/trusted-origins.mjs:98-127`):**
  - `apps/api/src/auth.ts:89-93` configures `baseURL: origin` and `trustedOrigins: [origin]`, where `origin = settings.ORIGINS[portal]`. [VERIFIED: apps/api/src/auth.ts:89-93]
  - `originCheckMiddleware` validates both `body.callbackURL` and `body.errorCallbackURL` with `ctx.context.isTrustedOrigin(url, { allowRelativePaths: true })`. [VERIFIED: apps/api/node_modules/better-auth/dist/api/middlewares/origin-check.mjs:48-70]
  - `matchesOriginPattern(url, origin)` compares `pattern === getOrigin(url)` for `http:`/`https:` URLs without wildcards (`trusted-origins.mjs:108-109`). Therefore:
    - `callbackURL: origin + "/packages"` -> `getOrigin(...) === origin` -> **VALID**.
    - `callbackURL: origin + "/lessons?view=all"` -> `getOrigin(...) === origin` -> **VALID**.
    - `errorCallbackURL: origin + "/login?next=%2Fpackages"` -> `getOrigin(...) === origin` -> **VALID**.
- **OAuth callback redirect (`apps/api/node_modules/better-auth/dist/api/routes/callback.mjs:77-83,172-183`):**
  - On success: `toRedirectTo = callbackURL` -> `throw c.redirect(toRedirectTo)` -> `302 Location: <origin><next>`. [VERIFIED: apps/api/node_modules/better-auth/dist/api/routes/callback.mjs:176-182]
  - On error (`access_denied`, `signup_disabled`, `account_not_linked`, `no_access`, etc.): `redirectOnError` calls `appendQueryParams(errorURL ?? defaultErrorURL, params)` (`callback.mjs:78-83`), appending `&error=...` onto `origin + "/login?next=%2Fpackages"`, returning `302 Location: <origin>/login?next=%2Fpackages&error=...`. [VERIFIED: apps/api/node_modules/better-auth/dist/api/routes/callback.mjs:78-83]
  - In `apps/api/src/authRoutes.ts:199-204`, `finishGoogle` returns any response with `response.status < 400` directly, preserving Better Auth's 302 `Location` (including `?next=...&error=...`) untouched! [VERIFIED: apps/api/src/authRoutes.ts:199-204]
- **Testing with simulated Google:**
  - Node SQLite tests (`apps/api/tests/google.ts:64-97` & `googleAnswers.ts:14-33`): `startGoogle` calls `POST /api/auth/sign-in/google`, `callbackPath` builds `/api/auth/callback/google?code=...&state=...`, `tokensFor` returns a mock ID token, and `finishGoogle` returns `{ location, cookie, setCookie }`. Extending `startGoogle` / `signInWithGoogle` in `apps/api/tests/google.ts` with an optional `next?: string` (or `body?: object`) lets `apps/api/tests/auth.test.ts` verify success redirect (`origin + "/packages"`), query preservation (`origin + "/lessons?tab=1"`), error redirect (`origin + "/login?next=%2Fpackages&error=..."`), and rejection/fallback of malicious `next` values (`https://evil.example`, `//evil.example`, `/\evil.example`, `/api/v1/me`, `/login`, `/`). [VERIFIED: apps/api/tests/google.ts:64-101]
  - Playwright identity tests (`tests/identity/academy.ts:166-168` & `fixtures.ts:34-43`): browser route intercepts `https://accounts.google.com/**` and redirects immediately to `back + callbackPath(url, person)`, exercising the real built API Worker + Better Auth OAuth state + Miniflare D1 end-to-end! [VERIFIED: tests/identity/fixtures.ts:34-43]

---

### Detailed Investigation 3: Contract Change for `POST /api/auth/sign-in/google`

1. **Shared safe-path validator in `packages/contracts/src/constants.ts` (browser-safe, Effect-free):**
   - `packages/contracts/src/constants.ts` is explicitly free of Effect (`// Free of Effect, so browser code can import these without loading it`) and re-exported from `packages/contracts/src/index.ts:10`. [VERIFIED: packages/contracts/src/constants.ts:3] [VERIFIED: packages/contracts/src/index.ts:10]
   - Export `RETURN_PATH_MAX_LENGTH = 500` and `safeReturnPath(raw: string | null | undefined): string | null`:
     - Must be a non-empty string with `raw.length <= RETURN_PATH_MAX_LENGTH`.
     - Must start with `"/"`, must NOT start with `"//"`, must NOT contain `"\\"` or `"#"` (no fragment smuggling), must NOT contain ASCII/C1 control characters (`/[\u0000-\u001f\u007f-\u009f]/u`).
     - Reject percent-encoded path separators `%2f`/`%5c` (case-insensitive) in the path portion before `?` (matching Better Auth's `isSafeRelativeURL` in `trusted-origins.mjs:83-88`).
     - Parse with `const url = URL.parse(raw, "https://return.invalid")`; require `url !== null && url.origin === "https://return.invalid"`. (This also normalizes `..`/`.` segments so `/packages/../login` resolves to `/login`.)
     - Reject `url.pathname === "/"` (bare root), `url.pathname === "/api" || url.pathname.startsWith("/api/")`, and any entry page `"/login"`, `"/activate"`, `"/recover"`, `"/reset"` (exact or with trailing `/` prefix).
     - Return `url.pathname + url.search`.
2. **Schema in `packages/contracts/src/accounts.ts` & `auth.ts`:**
   - **Rule from `apps/api/tests/answers.test.ts:279`:** `Schema.optional(...)` throws during check generation (`"a field that can be undefined"`); MUST use `Schema.optionalKey(...)`! [VERIFIED: apps/api/tests/answers.test.ts:279]
   - In `packages/contracts/src/accounts.ts`:
     ```ts
     export const GoogleSignInSchema = Schema.Struct({
       next: Schema.optionalKey(Schema.String.check(Schema.isMaxLength(RETURN_PATH_MAX_LENGTH))),
     });
     ```
   - In `packages/contracts/src/auth.ts:38`:
     ```ts
     HttpApiEndpoint.post("signInWithGoogle", "/api/auth/sign-in/google", {
       payload: GoogleSignInSchema,
       ...start,
     }),
     ```
   - Regenerate `packages/contracts/src/answers/portal.gen.ts` with:
     ```bash
     pnpm --filter @bubblychinese/api exec vitest run tests/answers.test.ts -u
     ```
     This updates `"POST /api/auth/sign-in/google"` from `input: is({ fields: {} })` to `input: is({ fields: { body: { fields: { next: { optional: { text: { max: 500 } } } } } } })`.
   - Note: `answers.test.ts:209` (`every POST without a key says what it changes`) expects `"POST /api/auth/sign-in/google": null` — unchanged because we do NOT add `Changes` annotation (signing in happens on the callback, not the start request). [VERIFIED: apps/api/tests/answers.test.ts:209]
3. **Server handler in `apps/api/src/authRoutes.ts:100-108`:**
   - `apps/api/src/http.ts:187` registers `signInWithGoogle` with `.handleRaw(...)`, so `authRoutes.ts` reads the request body directly. [VERIFIED: apps/api/src/http.ts:187]
   - Add `readOptionalBody<A>(request: Request, decode: (input: unknown) => A, empty: A): Promise<A>`:
     ```ts
     async function readOptionalBody<A>(
       request: Request,
       decode: (input: unknown) => A,
       empty: A,
     ): Promise<A> {
       const text = await request.text();
       if (text.trim() === "") return empty;
       try {
         return decode(JSON.parse(text));
       } catch {
         throw new Failure("Validation");
       }
     }
     ```
   - **Why empty body must stay valid:** `apps/api/tests/google.ts:65-72` and `apps/api/tests/auth.test.ts:217-230` send `POST /api/auth/sign-in/google` with no body and expect `200`. [VERIFIED: apps/api/tests/google.ts:65-72] [VERIFIED: apps/api/tests/auth.test.ts:217-230]
   - **Excess properties:** `apps/api/tests/auth.test.ts:69` sends `post({ scopes: ["x"] })` and expects `200`; `Schema.decodeUnknownSync(GoogleSignInSchema)` ignores excess properties by default -> stays `200`. [VERIFIED: apps/api/tests/auth.test.ts:69]
   - **Malformed body:** `apps/api/tests/auth.test.ts:156` sends `{ body: "no JSON" }` and previously expected `200` only because `signInWithGoogle` never read the body. Update line 156 to `["POST", "/sign-in/google", 400]` (matching `/sign-in/email`, `/enroll/password`, `/recovery/request`, `/recovery/complete`). [VERIFIED: apps/api/tests/auth.test.ts:154-166]
   - **Safe path resolution:**
     ```ts
     const { next } = await readOptionalBody(request, decodeGoogleSignIn, {});
     const target = safeReturnPath(next);
     const pages = {
       done: target ?? "/",
       failed: target === null ? "/login" : "/login?next=" + encodeURIComponent(target),
     };
     ```
     Invalid/malicious `next` strings safely fall back to `"/"` and `"/login"` (zero open-redirect surface, never fails login due to a stale query string), while non-string or >500-char `next` values fail `400 Validation`.
4. **Client & test updates required by the new `payload` type:**
   - `packages/portal-ui/src/client.ts:177` [VERIFIED: packages/portal-ui/src/client.ts:177]:
     `RouteInput<"POST /api/auth/sign-in/google">` now requires `{ body: { readonly next?: string } }`, whereas `enroll` and `methods` take `{}` (no `body`). Update `startGoogle`:
     ```ts
     startGoogle: (start: GoogleStart, next?: string) =>
       pick(
         start === "sign-in"
           ? request("POST /api/auth/sign-in/google", {
               body: next === undefined ? {} : { next },
             })
           : request(GOOGLE_STARTS[start], {}),
         ({ url }) => url,
       ),
     ```
   - `apps/admin/tests/request.test.ts:119` [VERIFIED: apps/admin/tests/request.test.ts:119]:
     Update `await request("POST /api/auth/sign-in/google", {})` to `await request("POST /api/auth/sign-in/google", { body: {} })`.

---

### Detailed Investigation 4: `apps/web` Prerender, CSP, A11y & Hydration

- **Prerender (`apps/web/prerender.ts:8,24-29,56-100`):** Renders `["/", "/classes", "/pricing", "/about", "/imprint", "/privacy"]` at build time and rewrites CSP nonces to script SHA-256 hashes. Adding `<a href={getMembersUrl()}>Sign in</a>` in `SiteHeader` and `SiteFooter` introduces zero inline scripts, zero runtime request reads, and zero CSP changes (`getMembersUrl()` is already called at build time by `BookingCta.tsx:12` and `PricingGrid`). [VERIFIED: apps/web/prerender.ts:8,56-100] [VERIFIED: apps/web/src/components/BookingCta.tsx:12]
- **A11y & Duplicate IDs (`apps/web/tests/a11y.test.tsx:66-76,97-110`):** Audits all 12 routes (`/`, `/classes`, `/pricing`, `/about`, `/imprint`, `/privacy`, `/buy/pack-10`, `/buy/pack-1`, `/book/call`, `/book/trial`, `/booking`, `/does-not-exist`) with `axe-core` and asserts `duplicateIds` is empty. The three new IDs (`header-link-signin`, `mobile-nav-link-signin`, `footer-link-signin`) are unique and collide with nothing. [VERIFIED: apps/web/tests/a11y.test.tsx:66-76,97-110]
- **Hydration (`apps/web/tests/site.hydrate.test.tsx:7-44`):** Hydrates `/pricing` from the SSR server and asserts zero console errors/warnings. Both SSR and browser resolve `getMembersUrl()` identically via `import.meta.env.VITE_MEMBERS_URL`, producing zero hydration mismatch. [VERIFIED: apps/web/tests/site.hydrate.test.tsx:7-44]
- **Existing `book.test.tsx` / `buy.test.tsx`:** `book.test.tsx:58-68` inspects only `a[href^="/book"]`; `buy.test.tsx` inspects `.bc-pricing__cta a`, `#buy-members`, and `#pricing-page-members` — none affected. [VERIFIED: apps/web/tests/book.test.tsx:58-68] [VERIFIED: apps/web/tests/buy.test.tsx:22,42]
- **Header CSS breakpoints (`apps/web/src/styles/sections.css:67-166`):**
  - `.bc-header__nav`: hidden `< 768px`, `flex` at `>= 768px`.
  - `.bc-header__desktop-cta`: hidden `< 640px`, `inline-flex` at `>= 640px`.
  - `.bc-header__menu-btn` & `.bc-header__drawer`: shown `< 768px`, hidden at `>= 768px`.
  - `.bc-header__signin`: hidden `< 768px`, `inline-flex` at `>= 768px` (matches `.bc-header__nav` & `01-UI-SPEC.md` so `640px–767px` isn't crowded while `< 768px` has `#mobile-nav-link-signin` inside `#mobile-nav-drawer` and all viewports have `#footer-link-signin`). [VERIFIED: apps/web/src/styles/sections.css:67-166]

---

### Detailed Investigation 5: PACK-01 & PACK-02 Verification Status (PR #20)

PR #20 (`feat/packages-in-portal`) is already merged on the current workspace. Complete coverage map:

| Layer              | File & Lines                                                                                                                                           | What It Verifies / Provides                                                                                                                                                                                                                            |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Contract           | `packages/contracts/src/orders.ts:34-52` [VERIFIED: packages/contracts/src/orders.ts:34-52]                                                            | `NextOrderSchema` (`{ packageId, method }` — no name/email) & `OpenOrderSchema` (`{ id, reference, lessons, weeks, amountCents, method, instructions }`)                                                                                               |
| Generated checks   | `packages/contracts/src/answers/portal.gen.ts:86-95` [VERIFIED: packages/contracts/src/answers/portal.gen.ts:86-95]                                    | Browser input/output checks for `GET /api/v1/member/orders` & `POST /api/v1/member/orders`                                                                                                                                                             |
| API implementation | `apps/api/src/orders.ts:116-143`, `apps/api/src/http.ts:346-356` [VERIFIED: apps/api/src/orders.ts:116-143]                                            | `myOrders` (filters `ordered_by = studentId AND state = 'pending'`) & `placeMyOrder` (reads student name/email from `memberProfile`, idempotent via `replaySafe`, rate-limited)                                                                        |
| Student portal UI  | `apps/members/src/routes/packages.tsx`, `BuyPackage.tsx`, `OpenOrders.tsx`, `BuyLink.tsx` [VERIFIED: apps/members/src/components/BuyPackage.tsx:1-141] | Package/payment-method picker (no name/email fields), idempotent retry key, immediate `HowToPay`, and `OpenOrders` (`Waiting for your payment`)                                                                                                        |
| API tests          | `apps/api/tests/orders.test.ts:116-163` [VERIFIED: apps/api/tests/orders.test.ts:116-163]                                                              | Idempotent portal order, server-derived price & instructions, website orders kept separate, only `ordered_by` student can receive lessons, admin/unauth refused, rate limit                                                                            |
| DOM tests          | `apps/members/tests/packages.dom.test.tsx:39-70` [VERIFIED: apps/members/tests/packages.dom.test.tsx:39-70]                                            | Choosing package & method -> immediate payment details, retry-key deduplication after 503, `OpenOrders` visibility with & without payment instructions                                                                                                 |
| SSR test           | `apps/members/tests/ssr.test.tsx:12` [VERIFIED: apps/members/tests/ssr.test.tsx:12]                                                                    | `/packages` SSR a11y, `noindex`, zero private data                                                                                                                                                                                                     |
| Playwright E2E     | `tests/identity/orders.spec.ts:62-91` [VERIFIED: tests/identity/orders.spec.ts:62-91]                                                                  | Full phone journey: clicks `"Buy a package"` -> selects 6 classes -> double-clicks `"Order this package"` -> sees payment instructions -> returns to `/` -> sees `"Waiting for your payment"` -> Ines confirms -> lessons credited & open order clears |

**Phase 1 touchpoints on PR #20 files:**

1. `apps/members/src/components/BuyPackage.tsx:53` — add `if (leaveIfEnded(result.failure)) return;` (NAV-04).
2. `apps/members/src/routes/packages.tsx:11` — rename `back.label` from `"Your profile"` to `"Home"`.
3. `apps/members/src/components/BuyPackage.tsx:134` — rename `#buy-done` text from `"Back to your profile"` to `"Back to home"`.
4. `tests/identity/orders.spec.ts:73` — update link matcher from `"Back to your profile"` to `"Back to home"`.

---

### Pattern 1: `takeArrival()` Preserving `?next=` While Stripping `?error=`

**What:** Cleanly strip OAuth `error` and `error_description` query params (and `#token`) from the URL bar while keeping a validated `?next=` so a failed Google sign-in attempt still remembers the destination if the user retries with password or Google.
**Example:**

```ts
// packages/portal-ui/src/navigation.ts
import { safeReturnPath } from "@bubblychinese/contracts/constants";

export function loginPath(
  location: Pick<Location, "pathname" | "search"> = window.location,
): string {
  const next = safeReturnPath(location.pathname + location.search);
  return next === null ? "/login" : "/login?next=" + encodeURIComponent(next);
}

interface Arrival {
  token: string | null;
  error: string | null;
  next: string | null;
}

export function takeArrival(): Arrival {
  const { hash, search, pathname } = window.location;
  const token = hash.length > 1 ? hash.slice(1) : null;
  const params = new URLSearchParams(search);
  const error = params.get("error");
  const next = safeReturnPath(params.get("next"));
  if (token !== null || error !== null) {
    const clean = next === null ? pathname : pathname + "?next=" + encodeURIComponent(next);
    window.history.replaceState(window.history.state, "", clean);
  }
  return { token, error, next };
}
```

Notice how this preserves `apps/members/tests/portal.dom.test.tsx:108-112` (`/login?error=no_access&error_description=x` -> `location.search === ""`), while `/login?next=%2Fpackages&error=access_denied` cleans the URL bar to `/login?next=%2Fpackages` and returns `{ token: null, error: "access_denied", next: "/packages" }`!

### Pattern 2: `<NextLesson />` Reusing Portal Cache & Primitives (`HOME-01`)

**What:** Start-page next-lesson card sharing `createCached(["lessons"], portalClient.lessons)` with `/lessons`, using SolidJS 2.0 derived-signal `now` and existing `DayLeaf`, `LessonTime`, `LessonState`, `isUpcoming`, `webAddress`, `detectTimezone`, `timezoneText`, `createWatch`, and `Unavailable`.
**Example:**

```tsx
// apps/members/src/components/NextLesson.tsx
import {
  createCached,
  createWatch,
  DayLeaf,
  isUpcoming,
  LessonState,
  LessonTime,
  Unavailable,
} from "@bubblychinese/portal-ui";
import { portalClient, webAddress } from "@bubblychinese/portal-ui/client";
import { buttonClasses, dayAt, dayText, detectTimezone, timezoneText } from "@bubblychinese/ui";
import { createSignal, Show } from "solid-js";

export function NextLesson() {
  const timezone = detectTimezone();
  const lessons = createCached(["lessons"], portalClient.lessons);
  createWatch(lessons, () => lessons.value() ?? []);
  const [now] = createSignal(() => {
    lessons.value();
    return Date.now();
  });
  const upcoming = () =>
    (lessons.value() ?? [])
      .filter((lesson) => isUpcoming(lesson, now()))
      .toSorted((a, b) => a.startsAt - b.startsAt);
  const next = () => upcoming()[0];
  const moreCount = () => Math.max(0, upcoming().length - 1);

  return (
    <section class="bc-portal-section bc-next-lesson" aria-labelledby="home-next-lesson">
      <div class="bc-next-lesson__head">
        <h2 id="home-next-lesson">Next lesson</h2>
        <Show when={lessons.value()}>
          <a id="home-all-lessons" href="/lessons" class="bc-text-button">
            All lessons
          </a>
        </Show>
      </div>
      <Show
        when={lessons.value()}
        fallback={<Unavailable status={lessons.status()} retry={lessons.refresh} />}
      >
        <Show
          when={next()}
          fallback={
            <>
              <p>No upcoming lesson booked.</p>
              <div class="bc-portal-actions">
                <a
                  id="home-next-book"
                  href="/book"
                  class={buttonClasses({ variant: "coral", size: "md" })}
                >
                  Book your next lesson
                </a>
              </div>
            </>
          }
        >
          {(lesson) => (
            <>
              <p class="bc-next-lesson__meta">Times are shown in {timezoneText(timezone)}.</p>
              <div class="bc-next-lesson__row">
                <DayLeaf startsAt={lesson().startsAt} timezone={timezone} />
                <div class="bc-next-lesson__info">
                  <h3 class="bc-next-lesson__when">
                    <LessonTime
                      startsAt={lesson().startsAt}
                      endsAt={lesson().endsAt}
                      timezone={timezone}
                    />
                  </h3>
                  <LessonState lesson={lesson()} upcoming />
                </div>
              </div>
              <div class="bc-portal-actions">
                <Show when={webAddress(lesson().zoomUrl)}>
                  {(url) => (
                    <a
                      id="home-next-zoom"
                      href={url()}
                      target="_blank"
                      rel="noopener noreferrer"
                      class={buttonClasses({ variant: "coral", size: "md" })}
                    >
                      Open Zoom <span aria-hidden="true">↗</span>
                      <span class="bc-visually-hidden">
                        for {dayText(dayAt(lesson().startsAt, timezone))}
                      </span>
                    </a>
                  )}
                </Show>
                <Show when={moreCount() > 0}>
                  <p class="bc-next-lesson__meta">And {moreCount()} more upcoming.</p>
                </Show>
              </div>
            </>
          )}
        </Show>
      </Show>
    </section>
  );
}
```

_(Note: Keep `#home-all-lessons` visible inside ready state or unconditionally — `01-UI-SPEC.md` specifies "always present in ready state". And watch `oxlint` `exactOptionalPropertyTypes` and unused variables.)_

### Anti-Patterns to Avoid

- **Putting `goToLogin()` inside `navigation.ts` calling `go()` internally:** Breaks all 11 Vitest suites mocking `go` on `@bubblychinese/portal-ui/navigation`. Put `loginPath()` in `navigation.ts` and `goToLogin()` in `session.ts`.
- **Using `leaveIfEnded` in `Settings.tsx`:** `Settings.tsx` receives `403 Forbidden` when `requireRecent` fails on a still-valid session; redirecting on `Forbidden` would break `apps/members/tests/portal.dom.test.tsx:338-347` and remove the fresh-sign-in prompt.
- **Using `sessionStorage` or `localStorage` for `next`:** Explicitly forbidden by `AGENTS.md` and `apps/members/tests/ssr.test.tsx:39` (`expect(html).not.toContain("sessionStorage")`).
- **Using `Schema.optional(...)` in contracts:** Rejected by `apps/api/tests/answers.test.ts:279`; always use `Schema.optionalKey(...)`.
- **Hand-editing `packages/contracts/src/answers/portal.gen.ts`:** Always regenerate via `pnpm --filter @bubblychinese/api exec vitest run tests/answers.test.ts -u`.
- **Adding `"Sign in"` to the `390px` mobile top bar:** Causes horizontal crowding/overflow; keep it in `#mobile-nav-drawer` (`< 768px`), header actions (`>= 768px`), and `SiteFooter` (all viewports).

## Don't Hand-Roll

| Problem                                                                     | Don't Build                                              | Use Instead                                                                                                         | Why                                                                                                                                                                |
| --------------------------------------------------------------------------- | -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| OAuth state & redirect persistence across Google login                      | Custom OAuth state cookie or `sessionStorage` key        | Better Auth `callbackURL` & `errorCallbackURL` on `/sign-in/social`                                                 | Better Auth already persists both URLs inside its tamper-proof OAuth state, validates against `trustedOrigins`, and appends `error=` automatically on failure.     |
| Browser API input/output validation                                         | Manual `if` checks in `client.ts`                        | Effect Schema in `packages/contracts` + `answers.test.ts -u`                                                        | Automatically enforces strict compile-time `RouteInput` and runtime browser checks without bundling Effect.                                                        |
| Lesson time formatting, calendar leaf, Zoom URL sanitization, settling poll | Custom date formatters or `fetch` timers in `NextLesson` | `DayLeaf`, `LessonTime`, `LessonState`, `isUpcoming`, `webAddress`, `createCached(["lessons"], ...)`, `createWatch` | Reuses exact cache key (`["lessons"]`) with `/lessons` for instant tab transitions, enforces `https:`-only Zoom URLs, and shares accessible hidden date strings.   |
| URL parsing & path normalization in `safeReturnPath`                        | Regex-only path check                                    | `URL.parse(raw, "https://return.invalid")` + explicit prefix/character guards                                       | `URL.parse` resolves `..` and `.` segments (preventing `/packages/../login` or `/packages/../api/v1/me` bypasses) consistently across Node and Cloudflare Workers. |

## Common Pitfalls

### Pitfall 1: ES Module Live-Binding Mock Bypass in `navigation.ts`

**What goes wrong:** Defining `goToLogin() { go(loginPath()); }` inside `packages/portal-ui/src/navigation.ts` causes `goToLogin()` to call the real `window.location.assign` instead of the mocked `go` spy in all 11 Vitest DOM test files (`vi.mock("@bubblychinese/portal-ui/navigation", async (original) => ({ ...(await original()), go: vi.fn() }))`).
**Why it happens:** Replacing an exported function on a mocked module namespace does not rebind internal direct calls inside that same module.
**How to avoid:** Export pure `loginPath()` from `packages/portal-ui/src/navigation.ts`, export `goToLogin()` from `packages/portal-ui/src/session.ts` calling `go(loginPath())` via its `./navigation` import, and import `goToLogin` in `cached.ts`, `private.ts`, and `Settings.tsx`.
**Warning signs:** `expect(go).toHaveBeenCalledWith("/login")` fails with `0 calls` and jsdom logs `"Not implemented: navigation"`.

### Pitfall 2: `tests/identity/access.spec.ts:133` Fails After `NAV-04`

**What goes wrong:** `ines` signs out while on `/students`, lands on `/login`, then executes `await ines.goBack(); await ines.waitForURL("**/login");` (`tests/identity/access.spec.ts:129-133`). Going back opens `/students` while signed out, which now redirects to `/login?next=%2Fstudents`. Playwright's `"**/login"` glob rejects query strings and times out.
**Why it happens:** `/students` is a non-root portal path, so the new `NAV-04` behavior preserves it in `?next=%2Fstudents`.
**How to avoid:** Update `tests/identity/access.spec.ts:133` to `await ines.waitForURL("**/login?next=%2Fstudents")`.
**Warning signs:** `TimeoutError: page.waitForURL: Timeout 10000ms exceeded. waiting for navigation to "**/login" until "load" navigated to "http://localhost:4392/login?next=%2Fstudents"`.

### Pitfall 3: `takeArrival()` Erasing `?next=` on OAuth Failure

**What goes wrong:** A student visits `/packages` while signed out -> `/login?next=%2Fpackages` -> clicks "Continue with Google" -> cancels or picks wrong account -> Better Auth redirects to `/login?next=%2Fpackages&error=access_denied` -> `takeArrival()` replaces URL with bare `/login`, wiping `?next=`. Retrying with password then lands on `/` instead of `/packages`.
**Why it happens:** `packages/portal-ui/src/navigation.ts:72` currently calls `window.history.replaceState(window.history.state, "", pathname)`.
**How to avoid:** Rebuild the cleaned URL as `next === null ? pathname : pathname + "?next=" + encodeURIComponent(next)`, and return `next` from `takeArrival()`. Also store `next` in `SignInForm` state so both password submit and `GoogleButton` use it.
**Warning signs:** Failed Google login followed by password login lands on `/` instead of `/packages`.

### Pitfall 4: `Settings.tsx` Treating `403 Forbidden` as Session Expiry

**What goes wrong:** Replacing `Settings.tsx`'s `fail` handler with `leaveIfEnded(failure)` redirects the student to `/login` when they try to change password or unlink Google on an older (valid) session, breaking `apps/members/tests/portal.dom.test.tsx:338-347`.
**Why it happens:** `apps/api/src/methods.ts` throws `Forbidden` (403) for `requireRecent`, whereas `Unauthenticated` (401) indicates a genuinely ended session.
**How to avoid:** In `Settings.tsx`, redirect with `forgetAnswers(); goToLogin();` ONLY when `failure === "Unauthenticated"`, leaving `Forbidden: STALE` untouched.

### Pitfall 5: `POST /api/auth/sign-in/google` Empty Body & Malformed Body Contract Drift

**What goes wrong:** Using `readBody` (which calls `await request.json()`) directly in `signInWithGoogle` breaks `apps/api/tests/google.ts:65` and `apps/api/tests/auth.test.ts:217` (which send empty-body POSTs), while adding `payload: GoogleSignInSchema` breaks `apps/admin/tests/request.test.ts:119` (`request("POST /api/auth/sign-in/google", {})` fails TS + runtime check) and `packages/portal-ui/src/client.ts:177`.
**Why it happens:** `signInWithGoogle` previously had no payload schema and read no body.
**How to avoid:** Use `readOptionalBody` in `apps/api/src/authRoutes.ts` (empty string -> `{}`), update `apps/api/tests/auth.test.ts:156` (`"no JSON"` -> `400`), update `apps/admin/tests/request.test.ts:119` (`{ body: {} }`), branch `"sign-in"` in `portalClient.startGoogle`, and run `pnpm --filter @bubblychinese/api exec vitest run tests/answers.test.ts -u`.

### Pitfall 6: `VITE_MEMBERS_URL` in Offline Playwright Website Tests

**What goes wrong:** Writing a Playwright test in `tests/identity/website.spec.ts` that clicks `#header-link-signin` and expects to arrive at `http://localhost:4391/login` fails because a plain `pnpm build` sets `getMembersUrl()` to `"https://members.bubblychinese.academy"`.
**Why it happens:** `VITE_MEMBERS_URL` is inlined into `apps/web/dist/` at Vite build time (`apps/web/src/lib/env.ts:18-19`), not read from Worker runtime bindings.
**How to avoid:** In `tests/identity/website.spec.ts`, assert that `#header-link-signin` (desktop), `#mobile-nav-link-signin` (phone drawer), and `#footer-link-signin` (all viewports) are visible and have `href` matching `https://members.bubblychinese.academy` (or `VITE_MEMBERS_URL`) on every public page with zero horizontal overflow. Test actual portal navigation & sign-in return flows against `ORIGINS.members` / `ORIGINS.admin` in `tests/identity/access.spec.ts`.

### Pitfall 7: `BuyPackage` & `packages.tsx` Copy Rename Breaking `tests/identity/orders.spec.ts`

**What goes wrong:** Changing `#buy-done` in `BuyPackage.tsx:134` from `"Back to your profile"` to `"Back to home"` breaks `tests/identity/orders.spec.ts:73` (`await phone.getByRole("link", { name: "Back to your profile" }).click()`).
**How to avoid:** Update `tests/identity/orders.spec.ts:73` in the same task/plan as the label update.

## Code Examples

### Shared `safeReturnPath` Helper (`packages/contracts/src/constants.ts`)

```ts
export const RETURN_PATH_MAX_LENGTH = 500;

const ENTRY_PATHS = new Set(["/login", "/activate", "/recover", "/reset"]);
const CONTROL_CHARS = /[\u0000-\u001f\u007f-\u009f]/u;
const ENCODED_SEPARATORS = /%2f|%5c/iu;

// Allows only a same-origin portal path to return to after signing in.
export function safeReturnPath(raw: string | null | undefined): string | null {
  if (typeof raw !== "string" || raw.length === 0 || raw.length > RETURN_PATH_MAX_LENGTH)
    return null;
  if (!raw.startsWith("/") || raw.startsWith("//") || raw.includes("\\") || raw.includes("#"))
    return null;
  if (CONTROL_CHARS.test(raw)) return null;
  const queryAt = raw.indexOf("?");
  const rawPath = queryAt === -1 ? raw : raw.slice(0, queryAt);
  if (ENCODED_SEPARATORS.test(rawPath)) return null;
  const parsed = URL.parse(raw, "https://return.invalid");
  if (!parsed || parsed.origin !== "https://return.invalid") return null;
  const { pathname, search } = parsed;
  if (pathname === "/") return null;
  if (pathname === "/api" || pathname.startsWith("/api/")) return null;
  for (const entry of ENTRY_PATHS)
    if (pathname === entry || pathname.startsWith(entry + "/")) return null;
  return pathname + search;
}
```

_(All edge cases verified against Better Auth's `isSafeRelativeURL` in `trusted-origins.mjs:83-94` and `01-CONTEXT.md` requirements.)_

### `SignInForm` Reading & Preserving `next` (`packages/portal-ui/src/AuthForms.tsx`)

```tsx
export function SignInForm(props: PortalProps) {
  const [problem, setProblem] = createSignal<string>();
  const [next, setNext] = createSignal<string | null>(null);
  const { busy, run } = createTask();
  onSettled(() => {
    const arrival = takeArrival();
    setNext(arrival.next);
    if (arrival.error !== null) setProblem(arrivalMessage(arrival.error, props.portal));
  });
  const submit = (event: Submit) => {
    const field = readForm(event);
    void run(async () => {
      setProblem(undefined);
      const result = await portalClient.signIn(field("email"), field("password"));
      if (result.ok) {
        go(next() ?? "/");
        return;
      }
      // ...existing error handling...
    });
  };
  return (
    <div class="bc-portal-form">
      <Show when={problem()}>{(message) => <Notice tone="problem">{message()}</Notice>}</Show>
      <GoogleButton
        start="sign-in"
        {...(next() === null ? {} : { next: next() ?? undefined })}
        onFailure={(failure) => {
          setProblem(failureMessage(failure));
        }}
      >
        Continue with Google
      </GoogleButton>
      {/* ...existing form... */}
    </div>
  );
}
```

_(Note: With SolidJS 2.0 reactivity, pass `next={next()}` as `next?: string | null` on `GoogleButton` props so `exactOptionalPropertyTypes` is satisfied cleanly without spread gymnastics, and inside `GoogleButton` call `portalClient.startGoogle(props.start, props.next ?? undefined)`.)_

## State of the Art

| Old Approach                                                                               | Current Approach                                                                | When Changed | Impact                                                                                                                                       |
| ------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------- | ------------ | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Static `/login` redirect on `401`/`403`                                                    | `/login?next=<safe-path>` with shared + server validation                       | Phase 1      | Students never lose their target page (e.g. `/packages`, `/book`, `/lessons`) across sign-in or expired sessions, with zero browser storage. |
| Hardcoded `{ done: "/", failed: "/login" }` in `signInWithGoogle`                          | Optional `{ next?: string }` validated into `callbackURL` & `errorCallbackURL`  | Phase 1      | Google OAuth preserves intended destination through Better Auth state on both success and error retry.                                       |
| Student portal `/` titled `"Your profile"` with `"Profile"` nav tab and no upcoming lesson | `"Home"` tab (`#nav-link-home`) and task-first Start Page with `<NextLesson />` | Phase 1      | Matches admin's `"Today"` pattern; students see next lesson + Zoom link immediately on sign-in.                                              |

## Assumptions Log

| #        | Claim                                                                                                                                                        | Section | Risk if Wrong |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------- | ------------- |
| _(none)_ | All factual claims in this research were verified directly against repository source files, installed `better-auth@1.7.30` source, and local runtime probes. | —       | —             |

## Open Questions

None — all technical questions, contract details, Better Auth internals, CSS breakpoints, and test impacts were fully resolved during research.

## Environment Availability

| Dependency                         | Required By                            | Available | Version                                                                                                    | Fallback                                                                                        |
| ---------------------------------- | -------------------------------------- | --------- | ---------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| Node.js 24 (`>=22`)                | CI parity, Vite 8, Vitest 5, Miniflare | ✓         | `v24.12.0` (at `/home/ubuntu/.nvm/versions/node/v24.12.0/bin/node`; default `/usr/bin/node` is `v22.22.1`) | Ensure `$HOME/.nvm/versions/node/v24.12.0/bin` is prepended to `PATH` in non-interactive shells |
| `pnpm` (`12.29.0`)                 | All workspace scripts & `pnpm check`   | ✓         | `12.29.0` (at `/home/ubuntu/.nvm/versions/node/v24.12.0/bin/pnpm`)                                         | Prepend nvm Node 24 bin dir to `PATH`                                                           |
| Playwright Chromium headless shell | `pnpm test:identity`                   | ✓         | `chromium_headless_shell-1260` in `~/.cache/ms-playwright/`                                                | `pnpm --filter @bubblychinese/identity-tests exec playwright install --only-shell chromium`     |

**Missing dependencies with no fallback:** None.

**Missing dependencies with fallback:** None (just prepend `/home/ubuntu/.nvm/versions/node/v24.12.0/bin` to `PATH` when invoking `pnpm` from bash tool calls).

## Validation Architecture

`workflow.nyquist_validation` is `true` in `.planning/config.json`. [VERIFIED: .planning/config.json:27]

### Test Framework

| Property           | Value                                                                                                                                                           |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Framework          | Vitest `^5.1.2` + `@solidjs/testing-library@1.0.0-rc.2` + `axe-core@^4.14.1` + Playwright (`@bubblychinese/identity-tests`)                                     |
| Config files       | `apps/api/vitest.config.ts`, `apps/members/vitest.config.ts`, `apps/admin/vitest.config.ts`, `apps/web/vitest.config.ts`, `tests/identity/playwright.config.ts` |
| Quick run command  | `pnpm test:unit` (deterministic Node unit tests, < 5s) or filtered `pnpm --filter @bubblychinese/<pkg> test`                                                    |
| Full suite command | `pnpm check && pnpm test:identity`                                                                                                                              |

### Phase Requirements → Test Map

| Req ID  | Behavior                                                                                                                                                                                                                                                                                                                                              | Test Type                                                             | Automated Command                                                                                                                                                                                                                                                                                                                               | File Exists?                                                                                                            |
| ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| PACK-01 | Signed-in student orders next package without name/email; idempotent; server-derived terms                                                                                                                                                                                                                                                            | API SQLite + DOM + Playwright E2E                                     | `pnpm --filter @bubblychinese/api exec vitest run tests/orders.test.ts` / `pnpm --filter @bubblychinese/members exec vitest run tests/packages.dom.test.tsx` / `pnpm --filter @bubblychinese/identity-tests exec playwright test orders.spec.ts`                                                                                                | ✅ (`orders.test.ts`, `packages.dom.test.tsx`, `orders.spec.ts` — update `orders.spec.ts:73` copy)                      |
| PACK-02 | Student sees each unpaid order with amount, reference, and payment instructions                                                                                                                                                                                                                                                                       | API SQLite + DOM + Playwright E2E                                     | Same as PACK-01                                                                                                                                                                                                                                                                                                                                 | ✅                                                                                                                      |
| NAV-01  | Website exposes `"Sign in"` (`getMembersUrl()`) on every page on phone (drawer + footer) and desktop (header + footer), passing axe-core & zero horizontal overflow                                                                                                                                                                                   | SSR + DOM + Hydration + Playwright E2E                                | `pnpm --filter @bubblychinese/web exec vitest run tests/a11y.test.tsx tests/components.dom.test.tsx tests/site.hydrate.test.tsx` + `pnpm --filter @bubblychinese/identity-tests exec playwright test website.spec.ts`                                                                                                                           | ✅ (extend `components.dom.test.tsx`, `a11y.test.tsx` or new SSR assertion, and `website.spec.ts`)                      |
| NAV-02  | Safe path validation (`safeReturnPath`) + signed-out visit to `/packages` or `/book` redirects to `/login?next=...` and returns there after password sign-in; explicit sign-out uses plain `/login`                                                                                                                                                   | Unit + DOM + Playwright E2E                                           | `pnpm --filter @bubblychinese/members exec vitest run tests/navigation.unit.test.ts tests/portal.dom.test.tsx` + `pnpm --filter @bubblychinese/identity-tests exec playwright test access.spec.ts`                                                                                                                                              | ❌ Wave 0 (`navigation.unit.test.ts`), ✅ extend `portal.dom.test.tsx` & `access.spec.ts`                               |
| NAV-03  | `POST /api/auth/sign-in/google` accepts optional `{ next }`, passes safe `callbackURL`/`errorCallbackURL`, rejects/falls back on unsafe paths, preserves `?next=` on Google error retry, and returns to intended page after Google sign-in                                                                                                            | Contract snapshot + API SQLite + Request check + DOM + Playwright E2E | `pnpm --filter @bubblychinese/api exec vitest run tests/answers.test.ts tests/auth.test.ts` + `pnpm --filter @bubblychinese/admin exec vitest run tests/request.test.ts` + `pnpm --filter @bubblychinese/members exec vitest run tests/portal.dom.test.tsx` + `pnpm --filter @bubblychinese/identity-tests exec playwright test access.spec.ts` | ✅ (update `answers.test.ts -u`, `request.test.ts:119`, extend `auth.test.ts`, `portal.dom.test.tsx`, `access.spec.ts`) |
| NAV-04  | Expired session on `createCached`, `createPrivate`, `leaveIfEnded`, `BuyPackage`, and `Settings` (`Unauthenticated`, while keeping `Forbidden: STALE`) redirects to `/login?next=<current>` and returns after re-sign-in                                                                                                                              | DOM + Playwright E2E                                                  | `pnpm --filter @bubblychinese/members exec vitest run tests/portal.dom.test.tsx tests/packages.dom.test.tsx` + `pnpm --filter @bubblychinese/admin exec vitest run tests/cached.dom.test.tsx` + `pnpm --filter @bubblychinese/identity-tests exec playwright test access.spec.ts`                                                               | ✅ (extend `portal.dom.test.tsx`, `packages.dom.test.tsx`, `cached.dom.test.tsx`, update & extend `access.spec.ts:133`) |
| HOME-01 | Portal start page `/` shows `"Home"` heading & `#nav-link-home`, earliest upcoming lesson (`DayLeaf`, `LessonTime`, `LessonState`, `#home-next-zoom` `Open Zoom ↗`, `#home-all-lessons`, `"And N more upcoming."`), empty state (`"No upcoming lesson booked."` + `#home-next-book`), and error retry; ignores past/cancelled and non-https Zoom URLs | DOM + SSR + Playwright E2E                                            | `pnpm --filter @bubblychinese/members exec vitest run tests/home.dom.test.tsx tests/ssr.test.tsx` + `pnpm --filter @bubblychinese/identity-tests exec playwright test lessons.spec.ts`                                                                                                                                                          | ❌ Wave 0 (`apps/members/tests/home.dom.test.tsx`), ✅ (`ssr.test.tsx`, extend `lessons.spec.ts` or `orders.spec.ts`)   |
| HOME-02 | Portal start page `/` shows remaining lessons, pearls, validity dates, and `<ExpiryNotice />`                                                                                                                                                                                                                                                         | DOM + Playwright E2E                                                  | `pnpm --filter @bubblychinese/members exec vitest run tests/home.dom.test.tsx tests/portal.dom.test.tsx tests/expiry.dom.test.tsx` + `orders.spec.ts`                                                                                                                                                                                           | ✅ (cover composition in `home.dom.test.tsx`)                                                                           |
| HOME-03 | Portal start page `/` shows `<OpenOrders />` when unpaid orders exist and hides it when none exist                                                                                                                                                                                                                                                    | DOM + Playwright E2E                                                  | `pnpm --filter @bubblychinese/members exec vitest run tests/home.dom.test.tsx tests/packages.dom.test.tsx` + `orders.spec.ts`                                                                                                                                                                                                                   | ✅ (cover composition in `home.dom.test.tsx`)                                                                           |
| HOME-04 | Portal start page `/` links directly to `/book` (`#profile-book-link` and empty-state `#home-next-book`), `/packages` (`#profile-packages-link`), and `/lessons` (`#home-all-lessons`)                                                                                                                                                                | DOM + Playwright E2E                                                  | `pnpm --filter @bubblychinese/members exec vitest run tests/home.dom.test.tsx` + `orders.spec.ts`                                                                                                                                                                                                                                               | ✅ (cover in `home.dom.test.tsx`)                                                                                       |

### Sampling Rate

- **Per task commit:** Filtered workspace Vitest (`pnpm --filter @bubblychinese/<pkg> test` + `typecheck`)
- **Per wave merge:** `pnpm check` (`format:check && lint && lint:design && typecheck && test && build`)
- **Phase gate:** `pnpm check && pnpm test:identity` green before `/gsd-verify-work`

### Wave 0 Gaps

- [ ] `apps/members/tests/navigation.unit.test.ts` — deterministic Node unit tests for `safeReturnPath` (valid paths, queries, `..` traversal, `//`, `\`, `#`, control chars, `%2f`/`%5c`, `/api`, `/api/v1/me`, `/login`, `/activate`, `/recover`, `/reset`, bare `/`, length limit) and `loginPath` (covers `NAV-02`, `NAV-03`, `NAV-04`)
- [ ] `apps/members/tests/home.dom.test.tsx` — DOM tests for `<NextLesson />` and `/` Start Page composition (earliest upcoming lesson selection, Zoom link + https sanitization, `"And N more upcoming."`, empty state + `#home-next-book`, error/retry, shared `["lessons"]` cache, `<ExpiryNotice />`, `<MyPackages />`, `<OpenOrders />`, `<ProfileView />`, `#nav-link-home`, direct links to `/book`, `/packages`, `/lessons`) (covers `HOME-01..04`)
- [ ] Updates to existing test files:
  - `apps/api/tests/answers.test.ts -u` (regenerates `packages/contracts/src/answers/portal.gen.ts`)
  - `apps/api/tests/auth.test.ts` (update line 156 to `400` + add Google `next` success, query, error, and malicious-path tests)
  - `apps/admin/tests/request.test.ts:119` (update `POST /api/auth/sign-in/google` call to `{ body: {} }`)
  - `apps/members/tests/portal.dom.test.tsx` & `packages.dom.test.tsx` (add `?next=` password sign-in, Google start payload, OAuth error preserving `?next=`, `BuyPackage` & `Settings` `Unauthenticated` -> `/login?next=...` while `Settings` `Forbidden` stays `STALE`)
  - `apps/web/tests/components.dom.test.tsx` (add `SiteHeader` desktop/mobile drawer and `SiteFooter` `"Sign in"` link tests)
  - `tests/identity/access.spec.ts` (update line 133 to `**/login?next=%2Fstudents` + add signed-out `/packages` -> password & Google return + expired-session return tests)
  - `tests/identity/orders.spec.ts:73` (update `"Back to your profile"` -> `"Back to home"`)
  - `tests/identity/website.spec.ts` (assert `"Sign in"` visible on phone drawer/footer and desktop header/footer across all 6 prerendered pages with zero horizontal overflow)

## Security Domain

`security_enforcement` is `true` in `.planning/config.json` (`security_asvs_level: 1`). [VERIFIED: .planning/config.json:41-43]

### Applicable ASVS Categories

| ASVS Category         | Applies | Standard Control                                                                                                                                                                                                                                                                                                                                   |
| --------------------- | ------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| V2 Authentication     | yes     | Existing Better Auth `1.7.30` password & Google OAuth; `POST /api/auth/sign-in/google` adds only an optional `next` path validated server-side before constructing `callbackURL`/`errorCallbackURL`. Explicit sign-out keeps plain `/login`.                                                                                                       |
| V3 Session Management | yes     | `__Host-members` / `__Host-admin` cookies (`Secure; HttpOnly; SameSite=Lax; Path=/`); zero browser storage (`sessionStorage`/`localStorage` forbidden); full-page reload via `go()` on sign-in, sign-out, and session expiry clears all in-memory TanStack Query cache (`forgetAnswers()`).                                                        |
| V4 Access Control     | yes     | Portal routes remain neutral SSR shells (`cache-control: private, no-store`); every API endpoint validates session + portal audience + role independently. `safeReturnPath` rejects `/api/...` and entry routes.                                                                                                                                   |
| V5 Input Validation   | yes     | Effect Schema `GoogleSignInSchema` (`Schema.optionalKey`, `isMaxLength(500)`) + shared `safeReturnPath` (`URL.parse` normalization + prefix/character/encoded-separator checks) enforced in both browser and API + Better Auth `originCheckMiddleware` (`trustedOrigins: [origin]`). Zoom URLs checked by `webAddress()` (`https:` protocol only). |
| V6 Cryptography       | no      | No cryptographic changes in Phase 1 (OAuth state & session signing remain owned by Better Auth).                                                                                                                                                                                                                                                   |

### Known Threat Patterns for This Stack

| Pattern                                                                                                                                                                                              | STRIDE                        | Standard Mitigation                                                                                                                                                                                                                                |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Open redirect via `?next=` or `POST /api/auth/sign-in/google` `{ next }` (e.g. `https://evil.example`, `//evil.example`, `/\evil.example`, `/packages/../login`, `/%2f/evil.example`, control chars) | Spoofing / Tampering          | Shared `safeReturnPath()` in `@bubblychinese/contracts/constants` enforced on BOTH client (`SignInForm`, `takeArrival`, `loginPath`) AND server (`apps/api/src/authRoutes.ts`) plus Better Auth's `trustedOrigins: [origin]` (`origin-check.mjs`). |
| Redirect loop on entry pages (`/login?next=%2Flogin`) or API paths (`/login?next=%2Fapi%2Fauth%2Fsign-out`)                                                                                          | Denial of Service / Tampering | `safeReturnPath()` explicitly rejects `/api`, `/api/...`, `/login`, `/activate`, `/recover`, `/reset` (and subpaths) after `URL.parse` `..` normalization.                                                                                         |
| Token / fragment leakage via `?next=`                                                                                                                                                                | Information Disclosure        | `safeReturnPath()` rejects any string containing `#`, and `loginPath()` reads only `location.pathname + location.search` (never `location.hash`).                                                                                                  |
| Cross-user data leakage after sign-out on shared device                                                                                                                                              | Information Disclosure        | Explicit `#sign-out` calls `me.clear()` + `go("/login")` with NO `?next=`; `goToLogin()` always triggers a full `window.location.assign` reload, emptying tab memory.                                                                              |
| `javascript:` injection in Zoom link on Start Page                                                                                                                                                   | Tampering / XSS               | `<NextLesson />` renders `#home-next-zoom` only when `webAddress(lesson.zoomUrl)` returns non-null (`URL.parse(url)?.protocol === "https:"`), with `rel="noopener noreferrer"`.                                                                    |

## Sources

### Primary (HIGH confidence)

- In-repo source files read directly in this session:
  - `AGENTS.md`, `.planning/phases/01-clear-ways-between-website-and-portal/01-CONTEXT.md`, `01-UI-SPEC.md`, `.planning/REQUIREMENTS.md`, `.planning/config.json`
  - `packages/contracts/src/auth.ts`, `accounts.ts`, `constants.ts`, `routes.ts`, `shape.ts`, `orders.ts`, `answers/portal.gen.ts`, `package.json`
  - `apps/api/src/authRoutes.ts`, `auth.ts`, `http.ts`, `orders.ts`, `package.json`
  - `apps/api/tests/answers.test.ts`, `auth.test.ts`, `google.ts`, `googleAnswers.ts`, `orders.test.ts`, `payments.test.ts`
  - `packages/portal-ui/src/AuthForms.tsx`, `GoogleButton.tsx`, `navigation.ts`, `cached.ts`, `private.ts`, `session.ts`, `client.ts`, `SignedInPage.tsx`, `Settings.tsx`, `LessonList.tsx`, `lessons.ts`, `DayLeaf.tsx`, `PackageList.tsx`, `ProfileView.tsx`, `portal.css`, `index.ts`, `package.json`
  - `apps/members/src/routes/index.tsx`, `packages.tsx`, `__root.tsx`, `lessons.tsx`, `book.tsx`, `login.tsx`, `settings.tsx`
  - `apps/members/src/components/BuyPackage.tsx`, `OpenOrders.tsx`, `MyPackages.tsx`, `ExpiryNotice.tsx`, `MyLessons.tsx`, `BuyLink.tsx`
  - `apps/members/tests/portal.dom.test.tsx`, `packages.dom.test.tsx`, `lessons.dom.test.tsx`, `ssr.test.tsx`, `portal.hydrate.test.tsx`, `lessons.hydrate.test.tsx`, `isolation.test.tsx`
  - `apps/admin/src/components/NewStudent.tsx`, `PaymentForm.tsx`, `PaymentSettings.tsx`, `CalendarPanel.tsx`, `OrderDetail.tsx`, `PackagePanel.tsx`, `HoursForm.tsx`, `InvitationPanel.tsx`, `ResetPanel.tsx`, `StudentDetail.tsx`, `Today.tsx`
  - `apps/admin/tests/request.test.ts`, `cached.dom.test.tsx`, `today.dom.test.tsx`, `lessons.dom.test.tsx`, `series.dom.test.tsx`, `directory.dom.test.tsx`
  - `apps/web/src/components/SiteHeader.tsx`, `SiteFooter.tsx`, `BookingCta.tsx`, `apps/web/src/lib/env.ts`, `apps/web/src/styles/sections.css`, `layout.css`, `apps/web/prerender.ts`, `vite.config.ts`
  - `apps/web/tests/a11y.test.tsx`, `components.dom.test.tsx`, `site.hydrate.test.tsx`, `prerender.test.ts`, `seo-ssr.test.tsx`, `buy.test.tsx`, `book.test.tsx`, `content.test.ts`
  - `tests/identity/access.spec.ts`, `activation.spec.ts`, `orders.spec.ts`, `website.spec.ts`, `fixtures.ts`, `academy.ts`
- Installed dependency runtime code inspected directly:
  - `apps/api/node_modules/better-auth/dist/api/middlewares/origin-check.mjs` (`better-auth@1.7.30`)
  - `apps/api/node_modules/better-auth/dist/auth/trusted-origins.mjs` (`better-auth@1.7.30`)
  - `apps/api/node_modules/better-auth/dist/api/routes/callback.mjs` (`better-auth@1.7.30`)

## Metadata

**Confidence breakdown:**

- Standard stack: HIGH — zero new dependencies; exact versions verified in workspace `package.json` files.
- Architecture: HIGH — every redirect call site, contract schema constraint, Better Auth 1.7.30 middleware/callback line, and cache key verified directly from source.
- Pitfalls: HIGH — all 7 gotchas discovered from direct code and test inspection (ES module mock boundary, `access.spec.ts:133`, `Settings.tsx` `Forbidden` vs `Unauthenticated`, `takeArrival()` query wiping, empty-body Google start tests, `VITE_MEMBERS_URL` in offline tests, `orders.spec.ts:73` copy rename).

**Research date:** 2026-12-26
**Valid until:** 2027-01-25 (30 days; tied to pinned workspace dependency versions)
