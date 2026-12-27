---
phase: 02-email-to-students
plan: 01
subsystem: ui
tags: [solidjs, admin-portal, email, invitations, vitest, playwright]

requires:
  - phase: 01.1-student-portal
    provides: the admin portal with the student page and its invitation panel
provides:
  - Invitation by email with its status first and the link to copy below as a fallback
  - A status that changes by itself while the email waits (every 10 seconds, at most 3 minutes)
  - A test through the real mailer that staging writes only to the test inbox
affects: [02-02, 02-03, 02-04]

actuals:
  tokens: 21462
  tasks: 2
  commits: 3

commits: 3
plan_head_before: 520d07754616c0cb5ee5201f374d3bdaddad2ccd
plan_head_after: 448c49e747083b0ed92757fbcb080c080d84a948

tech-stack:
  added: []
  patterns:
    - "Repeated reading of one answer: a memo of the waiting ID, a two-argument effect, and the next timer only after reload() has answered"

key-files:
  created: []
  modified:
    - apps/admin/src/components/InvitationPanel.tsx
    - apps/admin/src/components/NewStudent.tsx
    - apps/admin/src/components/StudentList.tsx
    - apps/admin/tests/directory.dom.test.tsx
    - apps/api/tests/schedule.test.ts
    - tests/identity/fixtures.ts
    - tests/identity/activation.spec.ts
    - tests/identity/access.spec.ts
    - tests/identity/lessons.spec.ts
    - tests/identity/orders.spec.ts

key-decisions:
  - "The status paragraph is shown for every open invitation and only its text changes, so aria-live announces the change"
  - "The repeated reading lives in InvitationPanel; createWatch stays about lessons"

patterns-established:
  - "Timer tests move the fake clock in 10-second steps, so each answer arrives before the next look is due"

# Shared with later plans of this phase, so they stay open in REQUIREMENTS.md until those finish.
requirements-completed: [MAIL-01, MAIL-02, MAIL-03]

coverage:
  - id: D1
    description: "Ines sends an invitation by email and reads whether it is on its way, was sent or couldn't be sent, with the link below"
    requirement: "MAIL-01"
    verification:
      - kind: automated_ui
        ref: "apps/admin/tests/directory.dom.test.tsx#Ines sends an invitation, sees that the email is on its way, and can still copy the link"
        status: pass
      - kind: automated_ui
        ref: "apps/admin/tests/directory.dom.test.tsx#a sent email is reported, and the link stays as a fallback"
        status: pass
      - kind: automated_ui
        ref: "apps/admin/tests/directory.dom.test.tsx#a failed email points to the link below"
        status: pass
    human_judgment: false
  - id: D2
    description: "The status changes by itself, and the reading stops after sent, after three minutes and on leaving"
    requirement: "MAIL-01"
    verification:
      - kind: automated_ui
        ref: "apps/admin/tests/directory.dom.test.tsx#the status changes to sent by itself, and then the page stops asking"
        status: pass
      - kind: automated_ui
        ref: "apps/admin/tests/directory.dom.test.tsx#an email that stays on its way is asked about for three minutes"
        status: pass
      - kind: automated_ui
        ref: "apps/admin/tests/directory.dom.test.tsx#a look that fails changes nothing, and the next one still comes"
        status: pass
      - kind: automated_ui
        ref: "apps/admin/tests/directory.dom.test.tsx#leaving the page ends the looks at the email"
        status: pass
    human_judgment: false
  - id: D3
    description: "On staging, an invitation, a password link and Google help reach only the test inbox, and the links work"
    requirement: "MAIL-03"
    verification:
      - kind: integration
        ref: "apps/api/tests/schedule.test.ts#on staging, an invitation, a password link and Google help reach only the test inbox"
        status: pass
    human_judgment: false
  - id: D4
    description: "Browser journeys press Send invitation, and the first one expects the email to be on its way"
    requirement: "MAIL-01"
    verification:
      - kind: other
        ref: "pnpm --filter @bubblychinese/identity-tests typecheck (journeys not run yet)"
        status: pass
    human_judgment: true
    rationale: "Only the types are checked here. The journeys run at the end of plan 02-03."

duration: 14min
completed: 2026-12-27
status: complete
---

# Phase 2 Plan 01: Invitation by email Summary

**Ines sends an invitation with one button, watches it go from "on its way" to "sent" without reloading, and a test through the real mailer proves that staging writes only to the test inbox**

## Performance

- **Duration:** 14 min
- **Started:** 2026-12-27T08:55:05Z
- **Completed:** 2026-12-27T09:09:19Z
- **Tasks:** 2
- **Files modified:** 10

## Accomplishments

- The invitation panel says "Send invitation", shows what became of the email first and keeps the link below as a fallback. A failed email names the way out.
- The page reads the invitations again while an email waits, for at most three minutes.
- A new API test runs the invitation, a password link and Google help through `mailer(f.env)` on staging. All three go to the test inbox, and the links activate Tom and reset Mei's password. No file in `apps/api/src` changed.

## Task Commits

1. **Task 1: Ines sends an invitation by email and the student gets in with it** - `5162ede` (feat, tracer)
2. **Task 2: The status changes by itself, and every text and journey uses the new words**
   - RED - `0b24306` (test)
   - GREEN - `448c49e` (feat)

No refactor commit was needed.

## TDD Evidence (Task 2)

- **RED:** `vitest run tests/directory.dom.test.tsx --reporter=junit` in `apps/admin` exited 1 with 15 passed and 4 failed. `check tdd-red-evidence` answered `RED_EVIDENCE_OK` for "the status changes to sent by itself, and then the page stops asking".
- **Semantic assessment:** the target ran and failed on "Unable to find an element with the text: The email was sent.", because the panel never read the invitations again. The other three new tests failed for the same reason.
- The first two records used `tap-flat` and were refused as `invalid_record`, because Vitest's multi-line assertion messages are not valid TAP. The same target was rerun with JUnit XML.
- **GREEN:** `directory.dom.test.tsx` and `portal.hydrate.test.tsx` passed, 20 of 20.

## Checks

| Check                                                  | Result                                                                                 |
| ------------------------------------------------------ | -------------------------------------------------------------------------------------- |
| `schedule.test.ts` (API)                               | 17 passed, 0 failed                                                                    |
| New API test with `recipient()` broken for staging     | failed as intended (real addresses instead of the test inbox), then `mail.ts` restored |
| `directory.dom.test.tsx` and `portal.hydrate.test.tsx` | 20 passed, 0 failed                                                                    |
| `typecheck` for admin and identity tests               | exit 0                                                                                 |
| `pnpm lint`                                            | exit 0, no warnings                                                                    |
| `pnpm format:check`                                    | exit 0, 501 files                                                                      |
| `git grep "Create invitation link" -- apps tests`      | prints nothing                                                                         |

Not run: `pnpm check`, `pnpm test:identity` and `test:d1`. The plan leaves the first two to the end of plan 02-03.

## Decisions Made

None beyond the plan. See `key-decisions` for how two of its instructions were built.

## Deviations from Plan

The code is as planned. Two notes on process:

- **Commits on `main`.** The executor's generic commit guard reports `main` as protected. The task said the user approved working on `main`, so the commits were made there. No configuration was changed.
- **Test input.** The invite request also needs a `reason`, which the plan's test step did not mention. The new API test sends one, as the admin portal does.

## Issues Encountered

- For a failed email whose link is gone, "send a new invitation" appears twice, in the status and in the sentence below. Both texts are as the plan words them.

## User Setup Required

None.

## Next Phase Readiness

- Ready for 02-02. The browser journeys changed here still have to run at the end of 02-03.
- Whether an email reaches a real inbox is checked on staging in plan 02-04.

---

_Phase: 02-email-to-students_
_Completed: 2026-12-27_

## Self-Check: PASSED

All three commits are ancestors of HEAD, and every listed file exists.
