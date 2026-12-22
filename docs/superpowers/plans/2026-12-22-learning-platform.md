# Bubbly Chinese Platform Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let a visitor book with Ines or buy a package directly from the existing website, then follow that transaction through administration and membership.

**Architecture:** Develop directly on `feat/learning-platform`. Use the real site routes and shared UI from the first change. A browser session supplies temporary data for local and staging journeys until the central API Worker owns storage, authorization and external effects.

**Tech Stack:** Node 24, pnpm 12, SolidJS 2, TanStack Solid Router 2, Vite 8, Effect 4, Better Auth, D1, Drizzle, Alchemy 2, Vitest 5.

**Spec:** [Approved platform design](../specs/2026-12-22-bubbly-chinese-platform-design.md)

## Global Constraints

- English copy, existing design tokens and components, stable IDs, keyboard navigation, SSR and hydration. Generate the route tree through Vite.
- Keep production booking functional until real integrations pass staging acceptance. No extra prototype application or URL. Preview screens are noindex and clearly identify local-only actions.
- Use the catalog in `apps/web/src/data/content.ts` for current prices, snapshot purchased terms and never add payment surcharges.
- No deployment, production migration or communication to real students from development.
- Execute the first milestone now. Schedule the independent production subsystems below as follow-up work after Ines tries the branch.

## Review Focus

- Invalid package URLs must not default to an unintended purchase (Task 2).
- Repeating a payment confirmation must not grant credits twice (Task 1).
- Closing and reopening a screen in the same tab should preserve pending orders (Task 2).
- Two different lesson lengths must respect the same 15-minute gap (Task 3).
- A student's timezone must never change the booked instant (Task 3).

---

## First milestone — connected branch screens

### Task 1: Order and credit rules

**Files:** Create `apps/web/src/platform/orders.ts` and `apps/web/tests/orders.test.ts`.

**Interfaces:** Consume PRICING_TIERS. Export package lookup, payment methods, Order, confirmPayment(orders: Order[], id: string): Order[] and available credit calculations per contact.

- [ ] Test `expect(findPackage("trial")).toBeUndefined()`, `expect(findPackage("pack-10")?.totalUsd).toBe(400)` and `expect(confirmPayment(paid, id)).toEqual(paid)`. Verify pending and other contacts grant zero credits.
- [ ] Run `pnpm --filter @bubblychinese/web exec vitest run tests/orders.test.ts`. Expect missing module.
- [ ] Snapshot package terms and normalized email at purchase. Make confirmation idempotent and derive credits from paid orders.
- [ ] Repeat the focused test. Expect all cases green.
- [ ] Commit the rules and tests as `Model manual package orders and student credits`.

### Task 2: Buy, confirm receipt and activate membership

**Files:** Create `apps/web/src/routes/checkout.$plan.tsx`, `members.tsx`, `admin.tsx` in the same directory, `src/platform/{session,links}.ts`, `src/components/Platform.tsx`, `src/styles/platform.css` and `tests/platform.dom.test.tsx` within apps/web. Update PricingGrid, pricing, SiteHeader and route accessibility tests.

**Interfaces:** Consume Task 1. Export `createSession()` with reactive session data and an update operation, `platformEnabled(origin: string): boolean` and shared page layout. Store data only in the current tab. Avoid global signals.

- [ ] Test `expect(screen.getByText("Payment pending")).toBeVisible()` after Buy, re-open as admin, confirm once, accept the invitation, assert ten credits. Check all three methods and invalid package fallback.
- [ ] Run the DOM suite with `pnpm --filter @bubblychinese/web exec vitest run tests/platform.dom.test.tsx`. Expect missing components.
- [ ] Replace branch package links with Buy, show terms, method and contact inputs, then a pending receipt. Let Ines confirm, expose invitation acceptance for local testing and show the member's balance. Keep demo state off the production origin and avoid network submission.
- [ ] Generate routes via `pnpm build`, rerun DOM tests and check mobile layout. Expect a single grant and no overflow.
- [ ] Commit as `Connect package checkout with payment review and membership`.

### Task 3: Direct lesson booking

**Files:** Create `apps/web/src/routes/booking.$session.tsx`, `src/platform/schedule.ts`, `tests/schedule.test.ts` within apps/web. Update session, members, admin, platform CSS, public booking links, SEO offers and a11y tests.

**Interfaces:** Consume Task 2 session and Task 1 credit balance. Export `isAvailable(start: number, minutes: number, busy: Interval[]): boolean` on epoch milliseconds. Bookings retain contact, session kind, instant and duration.

- [ ] Test `expect(isAvailable(after14, 30, busy)).toBe(false)`, `expect(isAvailable(after15, 50, busy)).toBe(true)`. Test timezone formatting at a date boundary and restoration of a cancelled reservation.
- [ ] Run `pnpm --filter @bubblychinese/web exec vitest run tests/schedule.test.ts`. Expect missing scheduling rules.
- [ ] Build intro, trial and member selection, local availability, timezone display, contact review, confirmation and cancellation. Show appointments in admin and member views. Preserve /book redirects and isolate the sample timetable from live customers.
- [ ] Regenerate routes. Run focused tests, browser journeys at phone and desktop sizes and `pnpm check`. Expect accessible routes, no live submission and unchanged production links.
- [ ] Commit as `Connect direct booking to the student and teacher schedules`.

## Production milestones after branch feedback

Each milestone below needs its own execution plan before implementation. Use the linked design for failure and recovery cases. Start each with failing contract tests, commit independently once its checks pass and keep production on the current provider until cutover.

### Identity and storage

- [ ] Add `apps/api/src/{index,auth,db}.ts`, committed migrations and tests for verified invitations, expired tokens, teacher assignments and cross-student denial. Bind one D1 per environment and private API access in `infra/src/alchemy.run.ts`.
- [ ] Move member and admin screens to `apps/members` and `apps/admin` with shared UI. Serve separate subdomains and host-specific sessions. Replace browser data with typed same-origin requests. Extend root build and CI. Verify staging isolation and no indexing.

### Orders, credits and notifications

- [ ] Implement `apps/api/src/{orders,credits,mail}.ts` and integration tests. Enforce server-side prices, atomic grants, per-student exceptions, expiry, manual settlement and audited overrides. Race two confirmations and assert a single grant.
- [ ] Deliver private payment instructions, invitations, reminders and management links via retryable D1 work. Test failures and redelivery without duplicate payments. Keep Stripe deferred.

### Google Calendar and recurring lessons

- [ ] Implement `apps/api/src/{availability,bookings,calendar}.ts`. Add encrypted Google connection, free/busy reads, hours, exceptions, stable event IDs, atomic holds, Zoom details and reconciliation. Test overlapping requests, lost consent and write uncertainty.
- [ ] Add timezone-aware series preview, alternatives, skip and extension to booking. Test daylight-saving boundaries, rollback of partial series edits, the 24-hour cutoff, no-shows and history.
- [ ] Verify on a staging calendar with test mail after explicit deployment authorization. Reconcile balances, legacy appointments and intro allowances before replacing Calendly links, configuration, privacy copy and metadata together. Preserve redirects.

### Later learning integration

- [ ] Inspect the separate repository once available. Verify identity mapping and content rights before any migration. Compare historical completion and vocabulary counts against exported data before showing them beside attended lessons. Keep the existing app independent until then.
