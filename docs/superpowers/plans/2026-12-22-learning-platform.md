# Bubbly Chinese Platform Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let a visitor book with Ines or buy a package on the website, then manage it in real student and admin portals on their own subdomains.

**Architecture:** Develop on `feat/academy-platform`. Every screen uses the private API Worker and D1 from its first version. Staging runs the same code as production with its own database, credentials, test calendar and redirected mail. There is no demo, sample data or browser-only state. Production receives a revision only after that revision passes on staging.

**Tech Stack:** Node 24, pnpm 12, SolidJS 2, TanStack Solid Router 2, Vite 8, Effect 4, Better Auth, D1, Drizzle, Alchemy 2, Vitest 5.

**Spec:** [Approved platform design](../specs/2026-12-22-bubbly-chinese-platform-design.md)

## Global Constraints

- English copy, existing design tokens and components, stable IDs, keyboard navigation, SSR and hydration. Generate the route tree through Vite.
- Keep Calendly live in production until native booking passes staging acceptance. Never show sample data or simulate a success on any stage.
- Serve the public site, `members.` and `admin.` as separate sites. Staging uses single-level names, `staging.`, `staging-members.` and `staging-admin.`.
- Use the catalog in `apps/web/src/data/content.ts` for current prices, snapshot purchased terms and never add payment surcharges.
- No deployment, production migration or communication to real students from development.
- Build the milestones in order. Each needs its own execution plan with failure and recovery cases before implementation.

## Review Focus

- Invalid package URLs must not default to an unintended purchase.
- Repeating a payment confirmation must not grant credits twice.
- Two different lesson lengths must respect the same 15-minute gap.
- A student's timezone must never change the booked instant.
- Staging must never reach production data or a real student's inbox.

---

## Milestones

The earlier browser-only milestone was dropped on 22 December 2026. Its checkout, booking and account screens are rebuilt inside the milestones below, against the API. Start each with failing contract tests and commit once its checks pass.

### Identity and storage

Follow the [identity plan](2026-12-22-identity-database-api.md). All tasks are complete. Open staging checks are in the [checklist](../identity-staging-checklist.md).

- [x] Add `apps/api/src/{index,auth,db}.ts`, committed migrations and tests for verified invitations, expired tokens, cross-student denial. Bind one D1 per environment and private API access in `infra/src/alchemy.run.ts`.
- [x] Move member and admin screens to `apps/members` and `apps/admin` with shared UI. Serve separate subdomains and host-specific sessions. Use typed same-origin requests. Extend root build and CI. Verify staging isolation and no indexing.

### Orders, credits and notifications

Follow the [orders plan](2026-12-23-orders-credits.md).

- [ ] Build the public **Buy** page, order review in the admin portal and the balance in the student portal on this API.
- [ ] Implement `apps/api/src/{orders,credits,mail}.ts` and integration tests. Enforce server-side prices, atomic grants, per-student exceptions, expiry, manual settlement and audited overrides. Race two confirmations and assert a single grant.
- [ ] Deliver private payment instructions, invitations, reminders and management links via retryable D1 work. Test failures and redelivery without duplicate payments. Keep Stripe deferred.

### Google Calendar and recurring lessons

- [ ] Build public intro and trial booking and member lesson booking on this API.
- [ ] Implement `apps/api/src/{availability,bookings,calendar}.ts`. Add encrypted Google connection, free/busy reads, hours, exceptions, stable event IDs, atomic holds, Zoom details and reconciliation. Test overlapping requests, lost consent and write uncertainty.
- [ ] Add timezone-aware series preview, alternatives, skip and extension to booking. Test daylight-saving boundaries, rollback of partial series edits, the 24-hour cutoff, no-shows and history.
- [ ] Verify on a staging calendar with test mail after explicit deployment authorization. Reconcile balances, legacy appointments and intro allowances before replacing Calendly links, configuration, privacy copy and metadata together. Preserve redirects.

### Later learning integration

- [ ] Inspect the separate repository once available. Verify identity mapping and content rights before any migration. Compare historical completion and vocabulary counts against exported data before showing them beside attended lessons. Keep the existing app independent until then.
