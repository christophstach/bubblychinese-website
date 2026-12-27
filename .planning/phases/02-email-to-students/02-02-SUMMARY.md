---
phase: 02-email-to-students
plan: 02
subsystem: api
tags: [email, rate-limit, cloudflare-email, d1, admin-portal, solidjs, vitest]

requires:
  - phase: 02-email-to-students
    provides: invitation by email, and the button for a new invitation that the notice relies on (plan 02-01)
provides:
  - At most 50 attempts to send an email a day and stage, also with overlapping runs
  - Emails without a place stay queued, with no retry counted, and go out after midnight in the academy's timezone
  - Cloudflare's own daily quota uses up the day instead of failing the email
  - A notice on Today while no more emails go out
affects: [02-03, 02-04]

actuals:
  tokens: 6464
  tasks: 2
  commits: 4

commits: 4
plan_head_before: d2295b7e04a8a8913cab34ef28049e12507574a8
plan_head_after: 253c5f274f7b77c259c931ffeaf96d517186c886

tech-stack:
  added: []
  patterns:
    - "A daily cap is one row in rate_limits: one upsert checks and takes a place right before the call that costs money"
    - "Waiting is not a failure: releaseMail() clears only the lease, so the email keeps its place and its retries"

key-files:
  created:
    - apps/api/tests/mailLimit.test.ts
  modified:
    - apps/api/src/limits.ts
    - apps/api/src/outbox.ts
    - apps/api/src/mail.ts
    - apps/api/src/adminLessons.ts
    - packages/contracts/src/lessons.ts
    - packages/contracts/src/answers/admin.gen.ts
    - apps/admin/src/components/Today.tsx
    - apps/admin/tests/office.ts
    - apps/admin/tests/today.dom.test.tsx

key-decisions:
  - "The day's count is the row mail:day in rate_limits, so there is no migration, and neither the cleanup nor deleting a student touches it"
  - "Attempts count and not successes, because an email that failed or timed out may have arrived"
  - "The notice on Today names no number, because Cloudflare's own quota shows the same notice"

patterns-established:
  - "Tests write the limit as the number 50 and don't import it, so changing it fails them"

# COST-04 is shared with plan 02-03, so it stays open in REQUIREMENTS.md until that one finishes.
requirements-completed: [COST-04]

coverage:
  - id: D1
    description: "A stage hands at most 50 emails a day to Cloudflare, also with two runs at once, and every attempt counts"
    requirement: "COST-04"
    verification:
      - kind: integration
        ref: "apps/api/tests/mailLimit.test.ts#the 50th email of a day goes out and the 51st waits with its link"
        status: pass
      - kind: integration
        ref: "apps/api/tests/mailLimit.test.ts#two runs at once never pass 50 together"
        status: pass
      - kind: integration
        ref: "apps/api/tests/mailLimit.test.ts#an attempt that timed out counts, because the email may have arrived"
        status: pass
    human_judgment: false
  - id: D2
    description: "A waiting invitation stays queued and goes out at midnight, and a password link that runs out meanwhile is never sent"
    requirement: "COST-04"
    verification:
      - kind: integration
        ref: "apps/api/tests/mailLimit.test.ts#a waiting invitation goes out at midnight in Asia/Taipei"
        status: pass
      - kind: integration
        ref: "apps/api/tests/mailLimit.test.ts#a password link that runs out while it waits is never sent"
        status: pass
    human_judgment: false
  - id: D3
    description: "At Cloudflare's own daily quota the platform stops for the day, and the invitation stays queued"
    requirement: "COST-04"
    verification:
      - kind: integration
        ref: "apps/api/tests/mailLimit.test.ts#at Cloudflare's own daily quota the platform waits until the next day"
        status: pass
    human_judgment: false
  - id: D4
    description: "Ines reads on Today that no more emails go out and what she can do"
    requirement: "COST-04"
    verification:
      - kind: integration
        ref: "apps/api/tests/mailLimit.test.ts#Today says that no more emails go out, until the next day begins"
        status: pass
      - kind: automated_ui
        ref: "apps/admin/tests/today.dom.test.tsx#when no more emails go out, the page says what Ines can do"
        status: pass
    human_judgment: true
    rationale: "Nobody has looked at the notice in a real browser, on a phone or on a desktop."

duration: 7min
completed: 2026-12-27
status: complete
---

# Phase 2 Plan 02: Daily email limit Summary

**A stage hands at most 50 emails a day to Cloudflare, the rest waits queued until midnight where Ines teaches, and Today tells her so**

## Performance

- **Duration:** 7 min
- **Started:** 2026-12-27T09:11:28Z
- **Completed:** 2026-12-27T09:18:00Z
- **Tasks:** 2
- **Files modified:** 10

## Accomplishments

- Every attempt takes a place in one atomic statement right before it is handed to Cloudflare. A message that can't be built takes none.
- An email without a place is released as it was. Later runs of that day claim nothing.
- `E_DAILY_LIMIT_EXCEEDED` fills the day. Every other error is repeated as before. The log holds only `Mail.retry` with its failure tag.
- Today answers with `emailsUsedUp`, shows a notice with a link to the students, and doesn't say that nothing is waiting.

## Task Commits

1. **Task 1: The 51st email of a day waits and goes out the next day** (tracer)
   - RED - `8e21463` (test)
   - GREEN - `3c24b77` (feat)
2. **Task 2: Ines sees on Today that no more emails go out**
   - RED - `525e1e6` (test)
   - GREEN - `253c5f2` (feat)

No refactor commit was needed.

**Tracer gate:** auto mode was active. The four test files of Task 1 passed again after the commit, 51 of 51.

## TDD Evidence

- **Task 1 RED:** `vitest run tests/mailLimit.test.ts --reporter=junit` in `apps/api` exited 1 with 1 passed and 10 failed. `check tdd-red-evidence` answered `RED_EVIDENCE_OK` for "the 50th email of a day goes out and the 51st waits with its link".
- **Semantic assessment:** the target ran and failed because both emails were sent (`expected 2 to be 1`). The one passing test, "a message that can't be built takes no place", guards against a wrong implementation and can't fail without a limit.
- **Task 2 RED:** `vitest run tests/today.dom.test.tsx` in `apps/admin` exited 1 with 45 passed and 1 failed, `RED_EVIDENCE_OK`. The page had no notice. The API test failed too, with `expected undefined to be false`.

## Checks

| Check                                                                                | Result                           |
| ------------------------------------------------------------------------------------ | -------------------------------- |
| `mailLimit`, `schedule`, `recovery` and `removal` tests (API)                        | 4 files, 51 passed, 0 failed     |
| `mailLimit.test.ts` with the limit set to 49, then undone                            | 6 failed, 5 passed, as intended  |
| `answers` (without `-u`), `mailLimit` and `adminLessons` tests (API)                 | 3 files, 63 passed, 0 failed     |
| `today.dom.test.tsx` and `portal.hydrate.test.tsx` (admin)                           | 2 files, 47 passed, 0 failed     |
| `today.dom.test.tsx` without the condition that hides the empty message, then undone | 1 failed, 45 passed, as intended |
| `pnpm --filter @bubblychinese/api typecheck` (Task 1) and `pnpm typecheck` (Task 2)  | exit 0, no `error TS`            |
| `pnpm lint`                                                                          | exit 0, no warnings              |
| `pnpm format:check`                                                                  | exit 0, 503 files                |
| `git grep -n "emailsUsedUp" -- packages/contracts/src/answers/admin.gen.ts`          | prints a line                    |

No existing test in `schedule.test.ts` changed, and no migration was added.

Not run: `pnpm check`, `pnpm test:identity` and `test:d1`. The plan leaves them to the end of plan 02-03.

## Decisions Made

See `key-decisions`. All follow the plan.

## Deviations from Plan

The code is as planned.

- **Two tests beyond the listed behaviors:** the midnight test also runs with the timezone set to UTC, so a fixed Taipei midnight would fail it, and a message that can't be built is checked to take no place.
- **Commits on `main`.** The executor's generic commit guard reports `main` as protected. The user approved working on `main`, so the commits were made there. No configuration was changed.

## Issues Encountered

- While an invitation waits for the next day, its panel on the student page still says that the email is on its way. Only Today says that it is sent tomorrow. The plan doesn't ask for more.
- The comment on `BATCH` in `mail.ts` still speaks of the free plan's CPU limit. The research lists it with the comments to update at the switch to Workers Paid.

## Threat Flags

None. The plan's threat model covers the new field and the count.

## User Setup Required

None.

## Next Phase Readiness

- Ready for 02-03. COST-04 stays open until that plan limits how often one address can ask for a password link.
- The new tests still have to run on the real D1, together with `pnpm check` and `pnpm test:identity`, at the end of 02-03.

---

_Phase: 02-email-to-students_
_Completed: 2026-12-27_

## Self-Check: PASSED

All four commits are ancestors of HEAD, and every listed file exists.
