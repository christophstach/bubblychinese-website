# Phase 1: Clear Ways Between Website and Portal - Context

**Gathered:** 2026-12-26
**Status:** Ready for UI spec and planning
**Mode:** Autonomous (yolo) — derived from PROJECT.md, REQUIREMENTS.md, DESIGN.md, and existing codebase conventions

<domain>
## Phase Boundary

Deliver all Phase 1 requirements so students find the portal from every website page, return to the exact portal page they wanted after signing in (password, Google, or expired session), and land on a task-focused start page showing what comes next:

- `PACK-01`, `PACK-02`: Already implemented and merged in PR #20 (`feat/packages-in-portal`); verify during Phase 1 without redesigning.
- `NAV-01`: Portal sign-in link reachable from every page of `apps/web` on both phone and desktop.
- `NAV-02`, `NAV-03`, `NAV-04`: Preserve intended portal path across sign-in with password, sign-in with Google, and expired-session redirects.
- `HOME-01`, `HOME-02`, `HOME-03`, `HOME-04`: Upgrade `apps/members` `/` from a passive "Profile" page into a clear start page showing next lesson (time + Zoom link), lessons left & valid-until dates, open payments, and direct links to book a lesson or buy a package.

Out of scope:

- Recognising signed-in students on the static public website (prerendered HTML is identical for all visitors).
- Changes to email sending or Cloudflare Workers Paid (Phase 2).
- Changes to the admin portal navigation structure beyond benefiting from the shared `portal-ui` return-after-sign-in behavior.

</domain>

<decisions>
## Implementation Decisions

### Website Sign-In Entry (NAV-01)

- **Destination URL:** Use `getMembersUrl()` (consistent with `BookingCta.tsx` and `book.$kind.tsx`). Signed-out students are redirected to `/login` automatically; already signed-in students land directly on `/` without an unnecessary sign-in screen.
- **Header placement (desktop & tablet `>= 768px`):** Add a quiet `"Sign in"` link (`id="header-link-signin"`) in `SiteHeader` actions before the `"Book Free Call"` coral CTA so `"Book Free Call"` remains the sole primary CTA in the header.
- **Mobile placement (`< 768px`):** Include `"Sign in"` (`id="mobile-nav-link-signin"`) inside `#mobile-nav-drawer` in `SiteHeader` so every mobile visitor can open it from the menu on any page without crowding the 390px top bar.
- **Footer placement (all viewports):** Include a `"Student Portal"` or `"Sign in"` link (`id="footer-link-signin"`) in `SiteFooter` alongside the main page links so it is also visible at the bottom of every page without opening the mobile menu.

### Return to Intended Portal Page (NAV-02, NAV-03, NAV-04)

- **Query parameter mechanism:** Pass the intended destination as `/login?next=<encoded-path>` (no `sessionStorage` or `localStorage`, honoring the strict no-browser-storage privacy rule).
- **Safe path validation (shared + server-enforced):** A `safeReturnPath` helper accepts only same-origin relative paths starting with `/` (rejecting `//`, backslashes, control characters, `/api/...`, `/login`, `/activate`, `/recover`, `/reset`, and bare `/`). When the current path is `/` or invalid, redirect to plain `/login` without `?next=`.
- **Expired-session capture (NAV-04):** Centralize `goToLogin()` in `packages/portal-ui/src/navigation.ts` and call it from `createCached`, `createPrivate`, `leaveIfEnded`, and any form/mutation failure path that handles `Unauthenticated`/`Forbidden` so expired sessions always preserve `window.location.pathname + window.location.search`.
- **Explicit sign-out stays clean:** Clicking "Sign out" in `SignedInPage` continues to call `go("/login")` with no `?next=` parameter so a different user signing in lands on `/`.
- **Password sign-in (NAV-02):** `SignInForm` reads `next` from `takeArrival()` / `window.location.search` (preserving `?next=` when stripping `?error=`) and redirects to `next ?? "/"` on success.
- **Google sign-in (NAV-03):** Extend `POST /api/auth/sign-in/google` in `packages/contracts` and `apps/api/src/authRoutes.ts` to accept an optional `{ next?: string }` payload validated against the same safe-relative-path rule. Pass `callbackURL: origin + (next ?? "/")` and `errorCallbackURL: origin + (next ? "/login?next=" + encodeURIComponent(next) : "/login")` to Better Auth so OAuth state handles the return server-side with zero browser storage. Regenerate `packages/contracts/src/answers/*.gen.ts`.
- **Shared portal benefit:** Both `members` and `admin` portals share `SignedInPage`, `SignInForm`, `GoogleButton`, `createCached`, `createPrivate`, and `authRoutes.ts`, so return-after-sign-in works identically across both portals.

### Student Portal Start Page (HOME-01, HOME-02, HOME-03, HOME-04)

- **Navigation & page framing:** Rename the first `members` nav tab in `SignedInPage.tsx` from `"Profile"` to `"Home"` (`id="nav-link-home"`). Title the `/` route `"Home"` (matching admin's `"Today"`). Update back-links in `packages.tsx`, `BuyPackage.tsx`, and `apps/members/src/routes/__root.tsx` to refer to `"Home"` instead of `"Your profile"`.
- **Next lesson card/section (HOME-01):** Add a `<NextLesson />` component on `/` backed by `createCached(["lessons"], portalClient.lessons)` (reusing the exact cache key as `/lessons`). Display the single earliest upcoming lesson (`isUpcoming(lesson, now)` sorted by `startsAt`) with its `DayLeaf`, `LessonTime` in the student's detected timezone, `LessonState` badge, Zoom link (`Open Zoom ↗` via `webAddress(lesson.zoomUrl)`), and a link to `"All lessons"` (`/lessons`). Show a helpful empty state (`"No upcoming lesson booked."` + link to `/book`) when none is scheduled.
- **Lessons left & validity (HOME-02):** Keep `<ExpiryNotice />` and `<MyPackages />` on `/` so students immediately see remaining lessons, pearls, and validity dates (`Valid from ... to ...`).
- **Open payments (HOME-03):** Keep `<OpenOrders />` on `/` so every unpaid order is shown with package size, amount, reference, and payment instructions.
- **Direct actions (HOME-04):** Keep direct `"Book a lesson"` (`/book`) and `"Buy a package"` (`/packages`) actions clearly accessible from `/`.
- **Account details:** Keep `<ProfileView />` (`"Your details"`) in the secondary column so students can still see their name and email on `/` without crowding the action-first primary column.

### Verification of PACK-01 & PACK-02

- Confirm PR #20 (`BuyPackage`, `OpenOrders`, `POST /api/v1/member/orders`, `GET /api/v1/member/orders`, and `tests/identity/orders.spec.ts`) continues to pass and satisfies PACK-01 and PACK-02 after start-page label updates.

### Agent's Discretion

- Exact CSS classes and spacing tokens in `packages/portal-ui/src/portal.css` and `apps/web/src/styles/sections.css` (governed by `01-UI-SPEC.md` and `DESIGN.md`).
- Whether `NextLesson` shows a compact summary count of additional upcoming lessons (e.g. "and N more" / "See all lessons") alongside the next lesson.

</decisions>

<canonical_refs>

## Canonical References

**Downstream agents MUST read these before designing, planning, or implementing:**

- `DESIGN.md` — Project-wide visual design system specification
- `AGENTS.md` — Stack guardrails (SolidJS 2.0, Effect v4, TanStack Router 2, oxlint strictness, CSS cascade layers)
- `.planning/REQUIREMENTS.md` — Requirements `PACK-01..02`, `NAV-01..04`, `HOME-01..04`
- `apps/web/src/components/SiteHeader.tsx` & `SiteFooter.tsx` & `apps/web/src/styles/sections.css` — Website chrome
- `packages/portal-ui/src/SignedInPage.tsx`, `AuthForms.tsx`, `GoogleButton.tsx`, `navigation.ts`, `cached.ts`, `private.ts`, `session.ts`, `client.ts`, `LessonList.tsx`, `portal.css` — Shared portal UI & auth flow
- `packages/contracts/src/auth.ts` & `packages/contracts/src/accounts.ts` — API auth contracts
- `apps/api/src/authRoutes.ts` — Google OAuth start & callback handling
- `apps/members/src/routes/index.tsx`, `packages.tsx`, `__root.tsx`, and `apps/members/src/components/*` — Student portal start page & components
- `tests/identity/orders.spec.ts`, `tests/identity/access.spec.ts`, `tests/identity/website.spec.ts` — End-to-end Playwright journeys

</canonical_refs>

<deferred>
## Deferred Ideas

None — all items belong cleanly to Phase 1 or subsequent roadmap phases.

</deferred>

---

_Phase: 01-clear-ways-between-website-and-portal_
_Context gathered: 2026-12-26_
