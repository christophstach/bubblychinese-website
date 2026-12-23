# Packages, Payments and Lesson Credits Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task by task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** A visitor orders a package on the website, Ines confirms the payment in the admin portal, and the student sees their lessons and expiry date in the student portal.

**Architecture:** New modules in the private API Worker and one new migration. The website gets a **Buy** page that sends orders through its own `/api/v1/guest/*` path over a private binding. Money moves outside the platform. The platform only records it.

**Spec:** [Platform design](../specs/2026-12-22-bubbly-chinese-platform-design.md), "What students see at payment" and "Credits and manual payments"

## Global Constraints

- The rules in `AGENTS.md` apply: no feature toggles, one administrator, zero lint warnings, no deployment without confirmation.
- `0000_identity.sql` is live on staging. Schema changes go into `0001_orders.sql`.
- Works on Workers Free: 10 ms CPU per request and no email. Everything Ines must send can be copied. The same messages are queued for email, so nothing changes here once mail works.
- Prices are whole US cents and come from the server. A browser sends only the package ID.
- No bank details on public pages or in public responses.
- Calendly stays for booking lessons.

## Review Focus

- An unknown package address must show "not found" and never another package.
- Two confirmations of one payment, at once or repeated, must grant lessons once.
- A price change after ordering must not change the order.
- Public answers must not show whether an email address belongs to a student.
- The last valid day must be right in Ines's timezone, across daylight-saving changes too.

## Decisions

- **Offers move to `packages/contracts/src/offers.ts`.** The website and API read the same list. `content.ts` keeps the texts and takes its numbers from there.
- **Ines chooses the student when she confirms a payment.** The screen suggests a student with the same address, or a new one. A matching address never links by itself.
- **The balance is always calculated from entries** (`grant`, `reserve`, `release`, `consume`, `correct`). No stored total can drift. This milestone writes `grant` and `correct`. Booking adds the others.
- **Unpaid single lessons wait for the booking milestone,** because they belong to a booked lesson.
- **A confirmed payment can't be undone.** Ines corrects the lessons with a written reason, and both entries stay visible.

## Data (`0001_orders.sql`)

| Table            | Holds                                                                                         | Rules in the database                                       |
| ---------------- | --------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| `orders`         | reference, buyer name and email, method, copied terms (package, lessons, weeks, cents), state | unique reference, state is `pending`, `paid` or `cancelled` |
| `packages`       | student, order, lessons, first day, expiry instant                                            | one package per order, lessons above 0                      |
| `payments`       | order, amount, currency, method, day received                                                 | one payment per order, amount above 0                       |
| `credit_entries` | package, kind, lessons, reason, actor                                                         | one `grant` per package, never updated or deleted           |
| `settings`       | teaching timezone, payment instructions per method                                            | one row per key                                             |

## Tasks

### Task 1: Offers and schema

**Files:** Create `packages/contracts/src/offers.ts`, `apps/api/src/schema/orders.ts`, `apps/api/migrations/0001_orders.sql`. Modify `apps/web/src/data/content.ts`. Test `apps/api/tests/orders.schema.test.ts`, `apps/web/tests/content.test.ts`.

**Produces:** `OFFERS: readonly Offer[]`, `findOffer(id): Offer | null`, with `Offer = { id: "pack-6" | "pack-10" | "pack-24"; lessons; weeks; lessonCents }`.

- [x] Write failing tests: the page shows the same numbers as `OFFERS`; a second grant, payment or package for one order is rejected; applying 0001 to a database with accounts from 0000 keeps them.
- [x] Add offers, schema and the generated migration. Run the API and web tests. Commit `Add package offers and order tables`.

### Task 2: Place an order

**Files:** Create `packages/contracts/src/orders.ts`, `apps/api/src/orders.ts`. Modify `apps/api/src/{http,index}.ts`, `infra/src/{alchemy.run,identity}.ts`, `apps/web/src/server/middleware.ts`. Test `apps/api/tests/orders.test.ts`, `packages/site-api` and infra tests.

**Produces:** `POST /api/v1/guest/orders` with `{ packageId, name, email, method }` and an `Idempotency-Key`. Answers `{ reference }`.

- [x] Write failing tests: terms are copied from the server; a sent price is refused; an unknown package or method gives `Validation`; a repeated key gives the same reference; the answer is identical for students and strangers; the eleventh order in ten minutes from one source is refused; the public site reaches no other API path.
- [x] Implement, using `commitChange` and the existing limits. References look like `BCA-7K4M9Q`, without characters that are easily confused.
- [x] Bind the API to the website in Alchemy. Run tests and `alchemy dev`. Commit `Take package orders from the website`.

### Task 3: Buy page

**Files:** Create `apps/web/src/routes/buy.$id.tsx`, `apps/web/src/components/OrderForm.tsx`. Modify `PricingGrid.tsx`, `privacy.tsx`, `content.ts`, `server/http.ts`. Test `apps/web/tests/{buy.dom,ssr,a11y,buy.hydrate}.test.tsx`.

- [x] Write failing tests: each package shows its own price, lessons and validity; `/buy/anything` answers 404; all three methods can be chosen by keyboard; a failed request keeps what was typed and a retry sends the same key; the page is `noindex` and outside the sitemap.
- [x] Build the page. After ordering it shows the reference and says Ines will send the payment details. Package cards link here instead of to Calendly. The free call and trial stay with Calendly.
- [x] Update the privacy page and the "pay only after confirming your schedule" texts. Commit `Let visitors order a package`.

### Task 4: Confirm a payment

**Files:** Create `apps/api/src/{payments,credits,academyTime}.ts`. Test `apps/api/tests/{payments,academyTime}.test.ts`.

**Produces:** `GET /api/v1/admin/orders`, `GET .../orders/:id`, `POST .../orders/:id/confirm` with `{ student: { id } | { new: true }, amount, currency, receivedOn, startsOn }`, `POST .../orders/:id/cancel`, `expiryOf(startsOn, weeks, timezone): number`.

- [x] Write failing tests: two confirmations at once leave one payment, package and grant; a repeated key returns the first result; a cancelled order can't be confirmed, nor a paid one cancelled; a failure halfway leaves nothing behind; a suspended student is refused; members and guests are refused; expiry is local midnight after the last day in Taipei, and in Berlin across both clock changes.
- [x] Implement confirmation as one batch: student if new, payment, package, grant, audit. Commit `Record payments and grant lessons once`.

### Task 5: Orders in the admin portal

**Files:** Create `apps/admin/src/routes/{orders.index,orders.$id,academy}.tsx`, `apps/admin/src/components/{OrderList,OrderDetail,PaymentForm,PaymentSettings}.tsx`. Test `apps/admin/tests/orders.dom.test.tsx`.

- [x] Write failing tests: waiting orders come first; **Copy payment message** contains amount, reference and the chosen method's instructions; without instructions the page links to where Ines enters them; a double click confirms once; a new student leads straight to the invitation link.
- [x] Build the order list, order page and the form for timezone and payment instructions. Commit `Let Ines handle orders`.

### Task 6: Lessons on both portals

**Files:** Modify `apps/api/src/{credits,directory,http}.ts`, `apps/admin/src/components/StudentDetail.tsx`, `apps/members/src/routes/index.tsx`. Create `packages/portal-ui/src/Packages.tsx`, `apps/admin/src/components/PackagePanel.tsx`.

**Produces:** `GET /api/v1/member/packages`, `GET` and `POST /api/v1/admin/students/:id/packages`, `POST /api/v1/admin/packages/:id/correct`.

- [x] Write failing tests: a student sees only their own packages; expired lessons don't count as available; a correction needs a reason and can't go below zero, also when two arrive at once; Ines can enter an existing student's remaining lessons and expiry without an order.
- [x] Build the balance on both portals and the correction and opening balance forms. Commit `Show lessons and expiry to students`.

### Task 7: Messages and release gate

**Files:** Modify `apps/api/src/{mail,outbox}.ts`, `docs/superpowers/identity-staging-checklist.md`. Create `tests/identity/orders.spec.ts`.

- [ ] Queue the payment message, receipt and invitation with one delivery key each. Test that repeats queue nothing and that a failed delivery never touches the order.
- [x] Add the browser journey: order on a phone, confirm in the admin portal, activate, see 10 lessons. Add the website to the test academy.
- [x] Extend the staging checklist. Run `pnpm check` and `pnpm test:identity`. Review the whole change. Commit `Verify orders from website to student portal`.

## What changed while building

- Order messages are not queued. No email can reach students yet, so Ines copies the payment message and the invitation link. Queue them when the email decision is made.
- The admin home page shows how many orders wait for payment, because nothing notifies Ines.
- Corrections use `POST /api/v1/admin/packages/:id/change`, and the shared list is `packages/portal-ui/src/PackageList.tsx`.

## Needed from Ines before production

- The payment instructions for Wise, PayPal and Taiwanese bank transfer. She enters them in the admin portal, never in code.
- Her teaching timezone. Staging starts with `Asia/Taipei`.
- Terms for sales to consumers, for example refunds, withdrawal and the wording on the order button. These depend on where she and her students live and need her own advice.
