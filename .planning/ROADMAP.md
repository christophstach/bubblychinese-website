# Roadmap: Bubbly Chinese Academy

## Overview

The platform already runs on staging, and nobody has used it for real yet. This milestone removes the confusing ways between website and portal, sends emails to students, tries everything out on staging and then puts it into production in place of Calendly. The phases run in the agreed order. Phase 2 needs nothing from Phase 1. The trial run needs both, because it walks through the finished journeys.

## Phases

**Phase Numbering:**

- Integer phases (1, 2, 3): Planned milestone work
- Decimal phases (2.1, 2.2): Urgent insertions (marked with INSERTED)

Decimal phases appear between their surrounding integers in numeric order.

- [x] **Phase 1: Clear Ways Between Website and Portal** - Students find the portal, arrive where they wanted to go and see what comes next (completed 2026-12-26)
- [x] **Phase 1.1: Consolidate UI Packages** (INSERTED) - Keep only reusable components in `packages/ui` and move app-specific components directly into their apps (completed 2026-12-27)
- [ ] **Phase 2: Email to Students** - Invitations and password links arrive by email through Cloudflare, and costs are capped
- [x] **Phase 3: Trial Run on Staging** - Every journey is walked through, and confusing places are fixed
- [ ] **Phase 4: Launch** - Ines teaches her real students through the platform, without Calendly

## Phase Details

### Phase 1: Clear Ways Between Website and Portal

**Goal:** As a student, I want to get from the website to the right portal page, so that I see at once what comes next.
**Mode:** mvp
**Depends on**: Nothing
**Requirements**: PACK-01, PACK-02, NAV-01, NAV-02, NAV-03, NAV-04, HOME-01, HOME-02, HOME-03, HOME-04
**Success Criteria** (what must be TRUE):

1. A student can open the portal's sign-in from every page of the website, on phone and desktop
2. A student who opens a portal page while signed out, or whose session ends there, is on that same page after signing in, with a password or with Google
3. The first page after signing in shows the next lesson with its time and Zoom link, the lessons left with their last valid day, and the open payments
4. From that first page, a student goes directly to booking a lesson or buying a package
5. A signed-in student orders the next package without typing a name or email, and sees every unpaid order with the amount and how to pay

**Notes**:

- PACK-01 and PACK-02 are already built in pull request #20 (branch `feat/packages-in-portal`), which is still open. This phase starts after it is merged and only verifies them.

**Plans**: 5 plans

Plans:

- [x] 01-01-PLAN.md — Website Sign-In Entry (`NAV-01`)
- [x] 01-02-PLAN.md — Safe Return Path & Google OAuth Return Contract/API (`NAV-02`, `NAV-03`)
- [x] 01-03-PLAN.md — Portal Navigation, Return-After-Sign-In & Expired-Session Handling (`NAV-02`, `NAV-03`, `NAV-04`)
- [x] 01-04-PLAN.md — Student Portal Start Page (`HOME-01`, `HOME-02`, `HOME-03`, `HOME-04`, `PACK-01`, `PACK-02`, `NAV-04`)
- [x] 01-05-PLAN.md — End-to-End Browser Journeys & Full Phase Verification (`PACK-01..02`, `NAV-01..04`, `HOME-01..04`)
      **UI hint**: yes

### Phase 1.1: Consolidate UI Packages (INSERTED)

**Goal:** Keep `packages/ui` strictly for reusable UI components and move app-specific components directly into their owning apps (`apps/web`, `apps/members`, `apps/admin`), removing the split across multiple UI packages.
**Depends on**: Phase 1
**Requirements**: None (architectural refactor — preserves existing behavior and tests)
**Success Criteria** (what must be TRUE):

1. Only one UI package (`packages/ui`) exists for reusable UI components; no app-specific components remain under `packages/`
2. Single-app components (`ProfileView` and `SeriesPlanner`) live directly under their owning app's `src/components/`. `WeekdayChoice`, `DayLeaf` and `LessonTime` stay shared, because both portals use them
3. Non-UI shared portal utilities (`client.ts`, `server.ts`, `navigation.ts`, `cached.ts`, `private.ts`, `session.ts`, etc.) are cleanly separated from UI components, with no redundant `@bubblychinese/ui` re-exports
4. `AGENTS.md`, workspace dependencies, and imports reflect the consolidated structure, and `pnpm check` and `pnpm test:identity` pass

**Notes**:

- Promoted from todo `.planning/todos/done/2026-12-26-consolidate-ui-packages-and-relocate-app-specific-components.md`.
- Runs immediately after Phase 1 so the UI package boundary is clean before further portal, email, and trial-run work.

**Plans**: 1 plan

Plans:

- [x] 01.1-01-PLAN.md — Consolidate the UI into `packages/ui`

**UI hint**: yes

### Phase 2: Email to Students

**Goal:** As a student, I want to receive invitations and password links by email, so that I can get into the portal myself.
**Mode:** mvp
**Depends on**: Phase 1
**Requirements**: MAIL-01, MAIL-02, MAIL-03, MAIL-04, COST-01, COST-02, COST-03, COST-04
**Success Criteria** (what must be TRUE):

1. When Ines invites a student, the invitation arrives by email, and the student activates the account with its link
2. A student who asks for a password link receives it by email and can choose a new password with it
3. On staging, every email arrives in the test inbox, whatever address the student has, and nobody else receives one
4. A visitor can read in the privacy policy that Cloudflare sends the emails and which data it receives
5. Costs are protected: a spending limit stops the Workers, warnings arrive by email, and both a single request and the emails per day have a fixed limit

**Notes**:

- On 2026-12-27 the user decided to stay on Workers Free for now and to book Workers Paid shortly before the launch. Plan 02-04 waits until then. Phase 3 can begin before it, Phase 4 can't end without it.
- The user books Workers Paid and sets the spending limit and budget alert in the Cloudflare dashboard. After the switch, every Worker has to be deployed again, because versions uploaded before keep the free plan's CPU limit.
- The spending limit counts for the whole account, so staging can also stop production.
- On staging, criteria 1 and 2 are checked in the test inbox. Emails go to students' own addresses only in production.

**Plans**: 3/4 plans executed

Plans:
**Wave 1**

- [x] 02-01-PLAN.md — Invitations by Email with Their Status (`MAIL-01`, `MAIL-02`, `MAIL-03`)

**Wave 2** _(blocked on Wave 1 completion)_

- [x] 02-02-PLAN.md — At Most 50 Emails a Day (`COST-04`)

**Wave 3** _(blocked on Wave 2 completion)_

- [x] 02-03-PLAN.md — Limit for Password Links, Privacy Policy & Full Check (`MAIL-02`, `MAIL-04`, `COST-04`)

**Wave 4** _(blocked on Wave 3 completion)_

- [ ] 02-04-PLAN.md — Workers Paid, Cost Limits & CPU Limit, starts with steps for the user (`COST-01..03`, `MAIL-01..03`)

### Phase 3: Trial Run on Staging

**Goal:** As a teacher, I want to have every journey tried on staging first, so that my students don't get stuck.
**Mode:** mvp
**Depends on**: Phase 1, Phase 2
**Requirements**: TRIAL-01, TRIAL-02, TRIAL-03, TRIAL-04, TRIAL-05, TRIAL-06
**Success Criteria** (what must be TRUE):

1. A visitor orders a package and books, moves and cancels a call or trial lesson, and a student gets from the invitation to a booked, moved and cancelled lesson, both without getting stuck
2. Ines can do her daily work in the admin portal: invite students, confirm payments, manage lessons and hours
3. Calendar invitations, changes and cancellations arrive in the test inbox and read well
4. Cloudflare's metrics show no request aborted for using too much CPU time, including sign-in and planning 24 lessons
5. Every confusing place found in these runs is fixed or deliberately accepted

**Notes**:

- Closed on 2026-12-27 without manual tests, by the user's decision. See `03-VERIFICATION.md` for the accepted gaps.
- The steps are in `docs/superpowers/identity-staging-checklist.md`.
- Fixes for CPU time must work within the CPU limit set in Phase 2.

**Plans**: TBD
**UI hint**: yes

### Phase 4: Launch

**Goal:** As a teacher, I want to run my real lessons on the platform, so that I no longer need Calendly.
**Mode:** mvp
**Depends on**: Phase 3
**Requirements**: LIVE-01, LIVE-02, LIVE-03, LIVE-04, LIVE-05, LIVE-06
**Success Criteria** (what must be TRUE):

1. Production runs with its own secrets and Google projects, and the password pepper is backed up outside GitHub
2. Ines signs in to production with her own Google address, and her payment details, hours and Zoom link are entered
3. A visitor can read the terms for refunds and withdrawal on the website
4. An existing student finds their remaining lessons in the portal, and Calendly takes no new bookings
5. A visitor books a free call on the production website and cancels it again, and an invitation from production arrives at a real address outside the spam folder

**Notes**:

- Every production deployment needs the user's explicit approval. An automatic run must stop and ask before it.
- Ines still has to give her payment details, her terms for refunds and withdrawal, and her Google address for production.
- The order for leaving Calendly is in `docs/superpowers/identity-staging-checklist.md`.
- The CPU limit for each request from Phase 2 reaches production with this phase's first deployment.

**Plans**: 6 plans

Plans:
**Wave 1** _(04-01 can start at once, 04-03 as soon as the user wants to move the domain)_

- [ ] 04-01-PLAN.md — Checks by Command, Random Secrets & One Address for the Website (`LIVE-01`, `LIVE-05`)
- [ ] 04-03-PLAN.md — The Domain Moves to Cloudflare, starts with steps for the user (`LIVE-01`, `LIVE-06`)

**Wave 2** _(blocked on Wave 1 completion. Plan 02-04 with Workers Paid belongs here, after 04-03 and before the second task of 04-04)_

- [ ] 04-02-PLAN.md — Page with the Terms, starts with Ines's text (`LIVE-03`)
- [ ] 04-04-PLAN.md — Google Projects & Settings for Production, starts with steps for the user (`LIVE-01`)

**Wave 3** _(blocked on Wave 2 completion and on plan 02-04)_

- [ ] 04-05-PLAN.md — Production Deployment, starts with the user's approval (`LIVE-01`, `LIVE-03`)

**Wave 4** _(blocked on Wave 3 completion)_

- [ ] 04-06-PLAN.md — Ines Moves In & Calendly Closes, starts with steps for Ines (`LIVE-02`, `LIVE-04..06`)

**UI hint**: yes

## Progress

**Execution Order:**
Phases execute in numeric order: 1 → 1.1 → 2 → 3 → 4

| Phase                                    | Plans Complete | Status      | Completed  |
| ---------------------------------------- | -------------- | ----------- | ---------- |
| 1. Clear Ways Between Website and Portal | 5/5            | Complete    | 2026-12-26 |
| 1.1. Consolidate UI Packages             | 1/1            | Complete    | 2026-12-27 |
| 2. Email to Students                     | 3/4            | In Progress | -          |
| 3. Trial Run on Staging                  | 0/TBD          | Not started | -          |
| 4. Launch                                | 0/6            | Not started | -          |
