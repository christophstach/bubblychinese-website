# Bubbly Chinese platform design

Approved for implementation · 22 December 2026

## What success looks like

Students can see when Ines is available on the academy website, choose a time and receive a confirmed booking on her Google Calendar without leaving for Calendly. Ines can keep taking payments manually. She and her students can see upcoming lessons, credits and lesson history in one place. The existing learning app can continue operating independently.

The first release covers scheduling and the member and admin areas needed to operate it. Integrating or rewriting the learning app and automating payment collection are separate later projects.

## Decisions and assumptions

Agreed requirements

- Replace Calendly with direct booking, automatic confirmation, Google Calendar availability and a 15-minute buffer.
- Guests can book an intro or trial without registering. Regular lessons are for members. Make credit enforcement configurable per student.
- Anyone can buy a package without signing in or taking an introductory call. **Buy** opens a second page for choosing the payment method. New students receive a membership invitation.
- Keep Wise, PayPal and Taiwanese bank transfer as the three payment options at launch. Ines verifies receipt manually. She would prefer Stripe for future automation and does not have a Stripe account yet.
- Default to a configurable 24-hour cancellation and rescheduling window. Members and Ines can book recurring lessons. Students choose how to resolve conflicts.
- Give members and admins separate subdomains. Ines teaches initially. Keep teacher ownership explicit so others can join later.
- Track lesson history now, then learning material completion and vocabulary learned when the existing app is integrated.
- Use the default stack and one central API Worker. Simplicity is the deciding criterion.

The remaining details below are proposed defaults for review. In particular, Ines specified the buffer length. The exact placement of that buffer is a proposal.

## What students see at payment

Free introductions have no payment step. A trial confirmation shows the booking as confirmed and payment as pending. Trial bookings alone do not trigger a membership invitation.

1. Choose a package on the pricing page and select **Buy**. The second page shows the chosen package, price, validity and three choices — Wise, PayPal and Taiwanese bank transfer.
2. Enter name and email, select a method and submit. The API checks the current offer and creates a pending order with a unique reference. Email private instructions with the amount, currency and reference. Keep bank details off public pages. An order reserves no appointment.
3. Ines checks receipt outside the platform and marks the order paid in admin. This assigns the purchased credits once. Pending orders grant no credits or account access.
4. Send new students a single-use invitation to the purchase email. Accepting it verifies the address and gives access to the purchased package. Existing members receive a receipt and can sign in to use their credits. Never reveal account status at public checkout. Resending an invitation must preserve the original order and balance.

Do not show Stripe at launch. Revisit [Stripe availability](https://stripe.com/global) when Ines can open an eligible account. A future integration should record verified payments against the same lessons and packages without changing booking or credit rules.

## Approaches

- **Central API Worker, selected.** One extra deployment gives every interface the same place to check availability, apply credit rules and update Google Calendar. Keep one backend and one database per environment. No separate scheduling, identity or notification services to operate.
- **Shared packages inside each site Worker.** Fewer deployments, but each site would need to coordinate its own access to the database and integrations. A change to a booking rule could roll out at different times across sites.
- **Independent backend services.** These can evolve separately, at the cost of more interfaces and recovery paths for a single booking. That overhead would make the first release harder to run.

## Who can do what

- **Public site** at bubblychinese.academy. Show the correct booking form for a free 30-minute intro or a USD 20, 50-minute trial. Show local dates, timezone, price and cancellation terms before submission. Collect name, email and timezone, with optional learning goals. Package links open the public payment selection page.
- **Guest**. Offer one intro and one trial per normalized email with an admin exception. A timely cancellation releases that allowance. Send a private link limited to that booking for cancellation or rescheduling. Booking creates a contact and appointment, never a login.
- **Member** at members.bubblychinese.academy. Ines can invite a guest or an existing student. After email verification, associate only records explicitly included in that invitation. Show upcoming lessons, Zoom access, history, available and reserved credits, expiry and booking actions. Apply the same intro and trial limits across guest and member history.
- **Ines** at admin.bubblychinese.academy. Show today's schedule, unpaid lessons and sync problems first. Provide calendar, availability, student profiles, invitations, packages, pending orders, payments and policy settings. Allow manual bookings, attendance updates, cancellation, rescheduling and audited overrides. Ines holds admin and teacher roles. Administrators manage all records. Teachers can manage their own schedule and assigned students. No teacher chooser or teacher onboarding in the first release.

## Availability and the 15-minute break

Ines connects her Google account from admin and chooses one writable calendar to check and book. Set her teaching timezone, weekly hours, date exceptions, holidays, notice period and advance booking horizon in admin. Require explicit working hours before opening bookings. Proposed slot starts are every five minutes within those hours.

**Proposed rule** — leave one clear 15-minute gap between a lesson and any adjacent busy interval, whether a lesson or personal appointment. A 10:00–10:50 lesson permits an 11:05 start. A personal appointment starting at 12:00 requires the previous lesson to finish by 11:45. Never double the gap when the same booking appears in both systems. Only the lesson itself appears as the calendar event. The gap can fall outside teaching hours.

Compute slots from teaching hours minus exceptions, local holds, confirmed lessons and live [Google Calendar free/busy intervals](https://developers.google.com/workspace/calendar/api/v3/reference/freebusy/query). Include the gap at query boundaries. Expose available slots only. Recheck on submission. If the calendar is unreachable or returns an error, pause new confirmations and tell Ines how to reconnect. Never assume a failed read means the day is free.

Store instants in UTC with the original IANA timezone. Show students their detected timezone with a selector. Expand weekly repeats in the student's chosen local time and check each date against Ines's local rules. Flag ambiguous or missing daylight-saving times for explicit selection.

## Booking and series

1. Select the session and a time. For regular lessons, members and Ines can also choose weekdays, a local time and an end date or lesson count.
2. Preview every occurrence with local dates, credit impact and conflicts. The student can replace a time, skip it or extend the series within the booking horizon and applicable validity. Ines gets the same preview for assisted bookings. Never silently substitute dates. Previewing makes no reservation.
3. Revalidate the chosen set together. If a date or credit is no longer available, return the affected dates for review without committing a partial selection.
4. Reserve the times and credits, create Google events and confirm automatically once all writes succeed. Show pending status during recovery. Send the final schedule to both parties with Zoom access, calendar invitation and management links. Use a teacher-configured Zoom link initially. Keep meeting links off public pages.
5. Give each occurrence its own booking and event ID under a common series ID. A student can change one appointment independently. Ines can also edit future occurrences together after reviewing conflicts. Preserve past history.

## Credits and manual payments

Use the offers in `apps/web/src/data/content.ts`. Each package lesson lasts 50 minutes. Current rates are in USD.

- 6 lessons over 6 weeks at $45 each ($270 total).
- 10 lessons over 10 weeks at $40 each ($400 total).
- 24 lessons over 16 weeks at $35 each ($840 total).

Snapshot the package terms when an order is submitted or Ines assigns a package directly. Honor those terms if prices change before payment. Ines records payment status, amount, date and method such as PayPal, Wise or bank transfer. A trial can be confirmed before payment. Record payments and credit grants separately. For a package order, confirming receipt performs both in one operation.

- Ines sets the package start date, defaulting to assignment day in her teaching timezone. Expire at local midnight after the last valid day. Check each lesson start against validity and reserve from the earliest expiring eligible package.
- Default to requiring one available credit per regular lesson. With enforcement disabled, allow uncovered occurrences and show each as outstanding until settled by Ines. Never silently extend expired packages.
- Show outstanding lessons as a count. There is no published standalone regular lesson rate. Ines can apply a later package covering the lesson date, enter the actual payment amount and method, or waive the balance with a reason. Settlement closes that item exactly once. Applying a package reserves or consumes one credit according to attendance. A manual payment or waiver uses no package credit. Flag any paid cancellation for manual reconciliation.
- Reserve on booking. Convert the reservation to a consumed credit when Ines marks attendance, a no-show or a late cancellation. Count only attended lessons as completed. Maintain an auditable history of grants, reservations, releases, consumption and corrections.
- Measure the cutoff from each appointment's start. At exactly 24 hours under the default policy, a student can still cancel or move it. Return the reservation to its original package on timely cancellation. Recheck eligibility on a move and keep the original appointment if the move fails.
- Inside the window, warn before a late cancellation and require Ines to authorize a move. Late cancellations and no-shows use one credit or retain the outstanding lesson. For guests, record the outcome for manual follow-up. Never initiate a charge or refund.
- A teacher cancellation releases the reservation or clears the outstanding lesson. Ines can extend expiry and override penalties with a recorded reason. Save the cancellation window at confirmation so policy changes apply prospectively.

## Architecture and data ownership

Keep apps/web and packages/ui. Add apps/members and apps/admin using the same SolidJS 2, TanStack Solid Router 2, Vite 8, CSS tokens and accessible controls. Route same-origin /api requests from each site through a private Worker binding to apps/api. This keeps the current browser CSP and avoids a public API host. The site Workers render pages and forward requests. They have no database credentials or Google tokens.

Use Effect v4 services, Schema validation and tagged errors inside the API Worker. Start with modules for identity, bookings, calendar, credits and messaging. Share only necessary request and response types across applications. Use Better Auth with Drizzle and one Cloudflare D1 database per stage. Commit SQL migrations. Model these relationships explicitly.

- Users, sessions and roles are separate from student contacts, teacher profiles, assignments and invitations. A contact can exist before registration.
- Each teacher owns working hours, overrides and a calendar connection. Each booking references a teacher, student, session type, time interval, state, policy snapshot and optional series. Persist the Google event ID and synchronization state per occurrence.
- Packages belong to students. Orders link a buyer contact, offer snapshot and payment method to a payment and, once paid, a single package. Payments and credit entries can also reference individual lessons. Record unique operation IDs and actors so retries cannot apply a change twice.
- Keep pending calendar and email work in D1 with retry status. Use the same Worker's scheduled handler for recovery and reminders. No additional application services initially.

Use invitation-only accounts with verified email sign-in, host-specific sessions and a single role directory. Bootstrap Ines through an explicitly configured admin identity. Authorize every action and resource in the API, including teacher and student ownership. Check request origins on mutations. Limit guest requests, store only digests of expiring management tokens, require deliberate confirmation for changes and revoke links on cancellation. Keep private responses out of caches, secrets out of logs and Google credentials encrypted with a Worker secret. Use separate staging credentials, test calendars and redirected test mail.

## Calendar consistency and failures

The platform owns lesson status and credits. Google owns external busy time. Connect with server-side OAuth and request only the calendar access needed. Availability reads alone cannot prevent races.

- Acquire local time holds and reserve credits atomically using database constraints and conditional writes. Reject overlapping durations including the gap even when start times differ. Repeated submissions with the same request ID return the original result.
- Assign a stable [Google event ID](https://developers.google.com/workspace/calendar/api/guides/create-events) per occurrence. On an uncertain write, check the event before retrying. Keep affected slots blocked until the outcome is known. If a series definitively fails, remove its newly created events and release its holds and credits. Escalate unresolved cleanup to Ines. Do not send confirmation for an incomplete series.
- For a move, exclude only the original event by ID when checking overlapping times. Use a limited [events query](https://developers.google.com/workspace/calendar/api/v3/reference/events/list) where event identity is needed. Update the same Google event. Keep the prior slot protected until success. On cancellation, record the request time for the cutoff and keep the slot blocked until calendar cleanup succeeds.
- Treat a series edit as one change. Protect both schedules and any additional credits until the outcome is known. Save the original event details before writing. If any change fails definitively, restore changed events to their prior times before releasing the new holds. Show unresolved recovery in admin and keep the student informed of pending status. Send a revised schedule only after the entire change succeeds.
- A personal event can still be added during confirmation. Reconcile upcoming events periodically and flag overlaps or externally edited or deleted lessons to Ines. Make booking changes in the platform. Never infer a credit change from an external edit.
- After confirmation, send email through a transactional sender able to reach arbitrary students. The current inquiry binding targets a fixed recipient. Use one invitation source to avoid duplicates. Retry failed messages independently of bookings. Provide admin resend and a configurable reminder before the session.

## Learning app boundary

Keep app.bubblychinese.academy pointed at the existing application. Its repository, accounts and database remain independent. Show attended lesson history to students and Ines from launch. Hide material completion and vocabulary counts until there is real data.

When access becomes available, inspect identity, content rights, exports and progress semantics before choosing a rewrite or migration. Map verified legacy identities to stable student IDs. Never merge accounts based solely on matching email addresses. Reconcile historical progress before switching traffic. Agree on what qualifies as a completed material or learned word at that point. No guesses about the legacy schema or shared login during this release.

## Existing students and appointments

Proposed handover for a manual business

- Start platform lesson history at cutover. Ines enters existing students, package expiry dates and opening balances. Mark previously used intro and trial allowances where known. Allow corrections. No bulk import of historical appointments.
- For each student, reconcile future Calendly sessions already in Google Calendar. Keep those events in place. Enter a read-only reference to each prepaid future lesson and record only the remaining **uncommitted** credits as available. For example, five unused credits with two existing reservations means three available and two already allocated. Never generate another event or decrement the opening balance again on attendance.
- Ines handles legacy changes manually. Record each cancellation or completion against the reference once, returning a credit only for an eligible prepaid cancellation. Reconcile again at the moment new Calendly bookings stop so both schedulers do not sell the same time.

## Release criteria

- Provision through Alchemy v2 with isolated staging and production resources, single-level staging subdomains and no indexing of private areas. Keep the public site's SEO, accessibility, stable control IDs and strict headers. Extend the root build to cover all new deployables.
- Test guest and member purchases with all three payment methods. Verify paid orders unlock regular booking after sign-in, duplicate confirmations never double credits, and expired invitations can be reissued without a second purchase.
- Exercise public booking through confirmation, calendar creation, email delivery, rescheduling and cancellation against a staging Google calendar. Check a 14-minute gap fails and a 15-minute gap succeeds. Verify holidays, busy personal events, all-day blocks and timezone changes.
- Test simultaneous bookings, duplicate submissions, a failed Google write halfway through a series, lost calendar consent, notification retries, expiry, exact cutoff, admin overrides and denied cross-student access. Run SSR, hydration, keyboard and accessibility checks plus pnpm check.
- Before retiring Calendly, reconcile existing future appointments with Ines. Keep their Google events blocking time and handle changes to legacy appointments manually. Avoid creating duplicate events. Replace public links, structured offers, privacy and imprint copy, configuration and tests together. Preserve legacy site redirects. Cut over only after native booking works end to end.

## Left to the builder

Choose module filenames, endpoint naming, database indexes and the precise atomic reservation strategy, retry timing, accessible calendar controls and email transport within the default stack. Verify provider configuration before launch. The teaching schedule, Zoom link, Google authorization and initial student balances are setup inputs from Ines.
