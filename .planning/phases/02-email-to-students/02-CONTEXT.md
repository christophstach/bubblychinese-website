# Phase 2: Email to Students - Context

**Gathered:** 2026-12-27
**Status:** Ready for planning

<domain>

## Phase Boundary

Invitations and password links reach students by email through Cloudflare Email Service. Staging writes only to the test inbox. Costs on Workers Paid are capped, and the privacy policy names Cloudflare as the sender. No new kinds of email.

</domain>

<decisions>

## Implementation Decisions

### Invitation in the admin portal

- **D-01:** Email comes first. Ines presses "Send invitation" and then sees whether the email is on its way, sent or failed.
- **D-02:** The link to copy stays below as a fallback, in case the email doesn't arrive. The text no longer tells her to send it herself first.

### Emails per day

- **D-03:** Each stage sends at most 50 emails a day. Staging and production count separately.

### Cost protection in the Cloudflare dashboard

- **D-04:** The spending limit for Workers is $5 a month of usage charges, on top of the plan's fee. It needs a notification address, because a limit made in the dashboard has none by default and then sends no warning.
- **D-05:** The budget alert for the whole account is $1.
- **D-06:** The user books Workers Paid and sets both. The plan needs a checkpoint with exact steps for this. Everything else is built and tested without waiting for it.

### Claude's Discretion

- **At the daily limit:** Queued invitations wait for the next day and are not marked as failed. A reset link lasts 30 minutes, so its email lapses. Ines sees a notice on **Today** and can hand out links herself.
- **CPU limit (COST-03):** Choose a small value from the measured CPU time, with room for sign-in and planning 24 lessons. It applies to every Worker.
- **Privacy text (MAIL-04):** Say that Cloudflare sends the emails and receives the address and the content, including the one-time link.
- The existing panel for reset links made by Ines stays as it is.
- **Protecting the daily limit:** One address can ask for a password link at most 5 times a day, counted for every address whether or not it has an account. Otherwise a stranger could use up the day's emails.
- **Order (from research):** Workers Free refuses a deployment with a CPU limit, and a push to `main` deploys staging. The CPU limit is therefore the last change, committed only after the user confirms Workers Paid.
- **Email preview:** The checkpoint recommends turning it off at Cloudflare, because it keeps whole emails with their one-time links for about seven days.

</decisions>

<canonical_refs>

## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Project

- `.planning/ROADMAP.md` — Phase 2 success criteria and notes
- `.planning/REQUIREMENTS.md` — MAIL-01 to MAIL-04 and COST-01 to COST-04
- `AGENTS.md` — rules for code, tests, logging and privacy
- `DESIGN.md` — visual design and voice

### Operations

- `infra/README.md` section 6 — mail settings per stage
- `docs/superpowers/identity-staging-checklist.md` — manual mail checks on staging

### Cloudflare, read on 2026-12-27

- https://developers.cloudflare.com/email-service/platform/pricing/ — 3,000 emails a month included per account, then $0.35 per 1,000
- https://developers.cloudflare.com/email-service/platform/limits/ — new accounts have an undocumented daily quota. Above it the binding fails with `E_DAILY_LIMIT_EXCEEDED`
- https://developers.cloudflare.com/billing/manage/spend-management/ — Billing > Spend Management > Workers. Warnings at 80% and 100% only with a notification address
- https://developers.cloudflare.com/workers/platform/spend-management/ — at the limit, Workers answer with error 1103 and scheduled runs stop
- https://developers.cloudflare.com/billing/manage/budget-alerts/ — Manage Account > Billing > Billable Usage > Create budget alert
- https://developers.cloudflare.com/workers/platform/limits/ — CPU limits. Versions uploaded on the free plan keep its limit until the next deployment

</canonical_refs>

<code_context>

## Existing Code Insights

### Reusable Assets

- `apps/api/src/mail.ts` — sends, retries, and redirects everything to `MAIL_REDIRECT` outside production
- `apps/api/src/outbox.ts` — the queue, with leases and the states queued, sent, failed and cancelled
- `apps/api/src/recovery.ts` — password links after a request
- `apps/admin/src/components/InvitationPanel.tsx` and `OneTimeLink.tsx` — the invitation screen and the link to copy
- `apps/admin/src/components/Today.tsx` — place for the notice about the daily limit
- `apps/web/src/routes/privacy.tsx` — the privacy policy, a finished page

### Established Patterns

- A schedule runs every minute and sends up to five emails.
- The invitation is queued in the same batch that creates it.
- Migrations are generated, and applied files never change.

### Integration Points

- `infra/src/identity.ts` declares the email binding and the API Worker. No CPU limit is set in `infra/src` yet.
- After changing a contract, the files in `packages/contracts/src/answers` are generated again.

</code_context>

<specifics>

## Specific Ideas

No specific requirements beyond the decisions above.

</specifics>

<deferred>

## Deferred Ideas

None — discussion stayed within phase scope

</deferred>

---

_Phase: 02-email-to-students_
_Context gathered: 2026-12-27_
