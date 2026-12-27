---
gsd_state_version: "1.0"
current_phase: 2
current_phase_name: Email to Students
status: executing
stopped_at: Completed 04-01-PLAN.md
last_updated: "2026-12-27T18:01:10.656Z"
last_activity: 2026-12-27
last_activity_desc: Phase 2 execution started
state_head: 57441dd218df09b6fc5616a6b6beec34b2986aa0
progress:
  total_phases: 5
  completed_phases: 3
  total_plans: 16
  completed_plans: 10
  percent: 60
---

# Project State

## Project Reference

See: .planning/PROJECT.md (updated 2026-12-26)

**Core value:** A student does everything in the portal, never enters what we already know, and arrives exactly where they wanted to go after signing in.
**Current focus:** Phase 2 — Email to Students

## Current Position

Phase: 2 (Email to Students) — EXECUTING
Plan: 4 of 4
Status: Ready to execute
Last activity: 2026-12-27 — Phase 2 execution started

Progress: [██████░░░░] 60%

## Performance Metrics

**Velocity:**

- Total plans completed: 0
- Average duration: -
- Total execution time: -

**By Phase:**

| Phase | Plans | Total | Avg/Plan |
| ----- | ----- | ----- | -------- |
| -     | -     | -     | -        |

**Recent Trend:**

- Last 5 plans: -
- Trend: -

_Updated after each plan completion_
**Per-Plan Metrics:**

| Plan         | Duration | Tasks   | Files    |
| ------------ | -------- | ------- | -------- |
| Phase 02 P01 | 14 min   | 2 tasks | 10 files |
| Phase 02 P02 | 7 min    | 2 tasks | 10 files |
| Phase 02 P03 | 78 min   | 3 tasks | 7 files  |
| Phase 04 P01 | 24 min   | 3 tasks | 15 files |

## Accumulated Context

### Decisions

Decisions are logged in PROJECT.md Key Decisions table.
Recent decisions affecting current work:

- [Phase 1]: The website sells the first package, the portal every further one
- [Phase 1]: The website points students to the portal but still takes their orders
- [Phase 2]: Workers Paid with cost protection sends the mail to students, not Resend
- [Phase 3]: Confusing flows are improved before the launch
- [Phase 02]: The invitation panel reads the status again itself while the email waits, and createWatch stays about lessons
- [Phase 02]: At most 50 email attempts a day and stage; a waiting email stays queued without counting a retry
- [Phase 02]: One address gets five password links a day, counted after the form check and without looking the address up
- [Phase 04]: Step limits of the deployed checks close the page, because the limit of test.step leaves the call running and it then prints the private link
- [Phase 04]: A website with a custom domain gets workersDev false, which also turns off preview addresses

### Pending Todos

None yet.

### Blockers/Concerns

- [Phase 2, Phase 4]: The user moves the domain to Cloudflare later (2026-12-27). Until then no email can be tested, and the launch waits.
- [Phase 4]: The existing app, with `admin.bubblychinese.academy`, keeps its addresses until the user moves it (confirmed 2026-12-27). Suggested for the launch until then, not yet confirmed: website `www.`, student portal `members.`, admin portal `manage.`. Only variables of the GitHub environment `production` are needed: `CUSTOM_DOMAIN=www.bubblychinese.academy`, `MEMBERS_URL`, `ADMIN_URL` and `VITE_APP_URL`. The Google clients need the same addresses.
- [Phase 4]: The website's "Learning App" links lead to `bubblychinese.academy`, where the app runs now. Change them before the website takes that address.
- [Phase 2]: On 2026-12-27 the user chose to stay on Workers Free for now and to book Workers Paid shortly before the launch. Plan 02-04 waits until then, so no commit may contain a CPU limit. Phase 3 can begin before it.
- [Phase 3]: The user leaves out the walkthrough and fixes errors when they show up in use. Findings are in `03-WALKTHROUGH.md`. No email has been tested on staging yet.
- [Phase 4]: `bubblychinese.academy` has its DNS at Namecheap. Email through Cloudflare and the production addresses need it at Cloudflare. The domain and `admin.` show another app on Firebase, and the user will bring it into this monorepo later but doesn't have its source code yet (2026-12-27). It must keep running until then, so nothing may take over its addresses before the user agrees.
- [Phase 3]: Runs on Workers Free. Requests over 10 ms of CPU time can be aborted there. CPU time has to be measured again after the switch to Workers Paid.
- [Phase 4]: Must not begin real operation before plan 02-04 is done, because Workers Free only sends email to confirmed addresses.
- [Phase 4]: Needs payment details, terms for refunds and withdrawal, and the production Google address from Ines.
- [Phase 4]: Every production deployment needs the user's explicit approval.

## Deferred Items

Items acknowledged and deferred at milestone close, most recent first:

| Category | Item | Status | Deferred At | Milestone |
| -------- | ---- | ------ | ----------- | --------- |
| _(none)_ |      |        |             |           |

## Session Continuity

Last session: 2026-12-27T18:02:00.000Z
Stopped at: Completed 04-01-PLAN.md
Resume file: None
