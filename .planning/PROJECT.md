# Bubbly Chinese Academy

## What This Is

The website and learning platform of Ines, who teaches Mandarin 1-on-1 on Zoom. Visitors get to know her, book a free call or a trial lesson and order a first package. Students book their lessons and buy further packages in a private student portal. Ines runs everything in an admin portal.

## Core Value

A student does everything in the portal, never enters what we already know, and arrives exactly where they wanted to go after signing in.

## Business Context

- **Customer**: Adults who learn Mandarin 1-on-1 with Ines online
- **Revenue model**: Trial lessons ($20) and packages of 6, 10 or 24 lessons, paid outside the platform with Wise, PayPal or a Taiwanese bank transfer
- **Success metric**: Ines teaches her real students through the platform, without Calendly

## Requirements

### Validated

Built and running on staging. None of it has been used by real students yet.

- ✓ Public website with classes, pricing, about, imprint and privacy — existing
- ✓ Visitors book, move and cancel a free call or trial lesson without an account — existing
- ✓ Visitors order a package, and Ines confirms the payment by hand — existing
- ✓ Students activate an invitation and sign in with a password or Google — existing
- ✓ Students see their packages and are told before lessons expire — existing
- ✓ Students book single lessons and weekly series, move and cancel them — existing
- ✓ Lessons are kept in sync with Ines's Google Calendar — existing
- ✓ Ines manages students, orders, payments, lessons, hours and settings — existing

- ✓ Students buy their next package in the portal and see at once how to pay — Phase 1 (PR #20 verified)
- ✓ A student finds the way into the portal from every page of the website — Phase 1
- ✓ After signing in, a student arrives at the page they wanted (password, Google, or expired session) — Phase 1
- ✓ The portal opens with what matters next: next lesson, lessons left and open payments — Phase 1

### Active

- [ ] Invitations and password links reach students by email through Cloudflare Email Service
- [ ] Costs on Workers Paid are capped, and a warning comes before the cap is reached
- [ ] The privacy policy says that Cloudflare sends the emails and what it receives
- [ ] Every journey of a visitor, a student and Ines has been walked through on staging, and confusing places are fixed
- [ ] CPU time on Cloudflare has been measured on staging, and no request is aborted
- [ ] The platform runs in production with Ines's real details, and Calendly is replaced

### Out of Scope

- Online payment — Ines confirms each payment by hand, and nothing is charged automatically
- Other teachers, staff or further roles — Ines works alone
- Feature flags or toggles — unfinished work stays on its branch
- Resend or another separate mail provider — Cloudflare already sends the mail in the code, and one provider fewer sees student data
- Recognising signed-in students on the public website — its pages are finished files that look the same for everyone, so it leads students into the portal instead
- Linking website bookings to students automatically — anyone can type any address, so Ines only gets a hint

## Context

- **State:** The platform runs on staging. Production still shows the old website with Calendly (since 2026-12-19).
- **What started this milestone:** While trying it out, buying a package felt confusing. A signed-in student was sent back and forth between portal and website, and had to type their email again.
- **Known gaps from the code:** The website has no sign-in link in its header or footer. Signing in always leads to the profile (`packages/portal-ui/src/AuthForms.tsx`). Packages are under "Profile" and lessons under "Lessons", and no page shows what comes next.
- **Email:** The code already sends through Cloudflare Email Service (`apps/api/src/mail.ts`). On Workers Free it reaches only verified addresses, so writing to students needs Workers Paid. That plan costs at least $5 a month and includes 3,000 emails, 10 million requests and 30 million ms of CPU time (Cloudflare documentation, 2026-12-26).
- **Cost protection:** Cloudflare can block all Workers of the account at a spending limit. The limit covers requests and CPU time, not email, D1 or the plan's fee, and it takes effect with a delay. Budget alerts cover the whole account but only send an email.
- **Still needed from Ines:** payment details, terms for refunds and withdrawal, and her Google address for production.
- **Launch:** `docs/superpowers/identity-staging-checklist.md` lists the manual checks and the order for leaving Calendly. The GitHub environment `production` has only the two Cloudflare secrets so far.
- **Codebase map:** `.planning/codebase/`. Rules for agents: `AGENTS.md`.

## Constraints

- **Budget**: Cloudflare Workers Paid, $5 a month plus tax. Usage should stay within what is included, and safeguards keep surprise bills away
- **Tech stack**: The default stack (Solid 2, TanStack Router 2, Effect 4, Drizzle 1, D1, Better Auth, Alchemy 2) — audited on 2026-12-26, and it stays
- **Types**: Complete TypeScript coverage from the database to the browser — the most important criterion for technical choices
- **Privacy**: No student data in server-rendered HTML, logs, addresses or browser storage
- **Design**: Looks good on phone and desktop, matches the website and uses the available space (`DESIGN.md`)
- **Deployment**: Every production deployment needs explicit approval. A push to `main` deploys staging
- **Dependencies**: The launch depends on answers from Ines

## Key Decisions

| Decision                                                               | Rationale                                                                                                         | Outcome          |
| ---------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- | ---------------- |
| The website sells the first package, the portal every further one      | One clear place for each group, and nobody types known details again                                              | ✓ Good (Phase 1) |
| The website points students to the portal but still takes their orders | An old link must not end in a dead end                                                                            | ✓ Good (Phase 1) |
| Improve confusing flows before the launch                              | Changes don't affect real students yet                                                                            | — Pending        |
| Workers Paid with cost protection instead of Resend                    | The user chose it on 2026-12-26. It reaches every address without another provider, and lifts the 10 ms CPU limit | — Pending        |

## Evolution

This document evolves at phase transitions and milestone boundaries.

**After each phase transition** (via `/gsd-transition`):

1. Requirements invalidated? → Move to Out of Scope with reason
2. Requirements validated? → Move to Validated with phase reference
3. New requirements emerged? → Add to Active
4. Decisions to log? → Add to Key Decisions
5. "What This Is" still accurate? → Update if drifted

**After each milestone** (via `/gsd-complete-milestone`):

1. Full review of all sections
2. Core Value check — still the right priority?
3. Audit Out of Scope — reasons still valid?
4. Update Context with current state

---

_Last updated: 2026-12-26 after initialization_
