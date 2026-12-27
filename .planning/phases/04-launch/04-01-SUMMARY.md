---
phase: 04-launch
plan: 01
subsystem: testing
tags: [playwright, deployed-checks, booking, alchemy, workers-dev]

requires:
  - phase: 03-trial-run-on-staging
    provides: staging with the visitor booking, both portals and Google sign-in
provides:
  - pnpm test:deployed, read-only checks of a deployed stage
  - pnpm test:deployed:booking, a free call booked and cancelled on a deployed stage
  - a website with a custom domain has no workers.dev or preview address
affects: [04-05, 04-06]

actuals:
  tokens: 8500 # chars/4 over the diff (33,978 characters)
  tasks: 3
  commits: 4
commits: 4
plan_head_before: f1ec33994dd34eb184acf69395a08e1d4317c4e6
plan_head_after: 82d64be462de53afe4c2cbc59575788d4875c73b

tech-stack:
  added: []
  patterns:
    - "A step that can hold a secret gets its time limit by closing the page, never from test.step"
    - "Checks of a deployed stage name the stage and all three addresses, with no default"

key-files:
  created:
    - tests/identity/deployed.config.ts
    - tests/identity/deployed/stage.ts
    - tests/identity/deployed/booking.ts
    - tests/identity/deployed/pages.ts
    - tests/identity/deployed/teardown.ts
    - tests/identity/freeTime.ts
  modified:
    - tests/identity/lessons.spec.ts
    - tests/identity/package.json
    - tests/identity/tsconfig.json
    - package.json
    - infra/src/alchemy.run.ts
    - infra/tests/stack.test.ts
    - infra/README.md
    - AGENTS.md
    - docs/superpowers/identity-staging-checklist.md

key-decisions:
  - "Step limits close the page, because the limit of test.step leaves the call running and it then prints the private link"
  - "PLAYWRIGHT_LAST_RUN_OUTPUT_FILE=/dev/null, so the deleted output folder is not written again after the run"
  - "A website with a custom domain gets workersDev false, which also turns off preview addresses"

requirements-completed: [] # LIVE-05 stays open until plan 04-06 runs the booking test in production

coverage:
  - id: D1
    description: "A free call is booked on a deployed stage and cancelled again with one command"
    requirement: LIVE-05
    verification:
      - kind: e2e
        ref: "pnpm test:deployed:booking against staging, 1 passed"
        status: pass
    human_judgment: false
  - id: D2
    description: "Pages, headers, redirects, portals and Google's return addresses are checked with one command"
    verification:
      - kind: e2e
        ref: "pnpm test:deployed against staging, 15 passed"
        status: pass
    human_judgment: false
  - id: D3
    description: "With its own domain, the website is declared without a workers.dev address"
    verification:
      - kind: unit
        ref: "infra/tests/stack.test.ts#with its own domain, the website in production answers only there"
        status: pass
    human_judgment: false

duration: 24min
completed: 2026-12-27
status: complete
---

# Phase 4 Plan 01: Checks of a deployed stage and one address for the website Summary

**Two Playwright commands check a deployed stage and book-and-cancel a free call without printing the private link, and a website with its own domain gives up its workers.dev address.**

## Performance

- **Duration:** about 24 min
- **Started:** 2026-12-27T17:37:35Z
- **Tasks:** 3
- **Files changed:** 15

## Task Commits

1. **Task 1: One command books a free call on staging and cancels it** - `8fffaa3` (feat)
2. **Task 2: Pages, portals and Google sign-in** - `d0b5443` (feat)
3. **Task 3: One address with a custom domain** - `714be6f` (test, RED), `82d64be` (feat, GREEN)

## The failure trials

The plan asked for one trial. A second one found a leak, so there were three, all on staging.

| Trial | How the run was ended after booking          | Clean-up                                                | Token and address                                                                                                                     |
| ----- | -------------------------------------------- | ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| 1     | Test limit, shortened to a minute            | cancel 200, read 404, independent read 404              | `grep -rlF` over the output, `test-results` and the temporary folder found neither                                                    |
| 2     | Step limit of one second, answer thrown away | same request sent again gave the same booking, read 404 | **The private link was in the run's log.** Two lines, not printed to the session. The log was deleted, the call was already cancelled |
| 3     | Step limit of ten seconds, after the fix     | read 404, independent read 404                          | `grep -rlF` found neither                                                                                                             |

Trial 2 showed that `test.step` with a time limit abandons the running call, which fails when the test ends and reports its own error with the address of the page. The helper now closes the page at the limit, so the call fails inside its `try`. A control without any booking confirmed it: the old helper printed a fake value, the new one did not, at a step limit and at a test limit.

The first control also confirmed that an unwrapped wait prints the address, so the search for the values can find a leak.

Trial 1 ran with the old helper. It ended by the test limit, which the fix does not change.

## Bookings on staging

Five, all cancelled, all with an invented name and `@example.com` addresses. Two were plain runs (the page read "is cancelled."), three were the trials above (the booking could not be opened afterwards, 404). The five cancelled calls stay in the list of lessons on staging. None went to production.

## TDD Gate Compliance

- **RED** (`714be6f`): Vitest with its JUnit reporter, exit 1, `gsd_run check tdd-red-evidence` gave `RED_EVIDENCE_OK`. The target test failed on its own assertion: the website was declared with the domain but without `workersDev`. All four new cases failed, the two older tests passed.
- **GREEN** (`82d64be`): `workersDev: !stageDomain`. 21 infra tests passed.
- **REFACTOR:** none.

## Verification

| Check                                                                                   | Result                                                                               |
| --------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| `pnpm check` (once, on `82d64be`)                                                       | exit 0. infra 21, site-api 10, api 765, admin 214, members 234, web 114 tests passed |
| `pnpm test:identity` (once, after the build)                                            | 14 passed in 3.4 min                                                                 |
| `pnpm test:deployed` against staging                                                    | 15 passed in 8.1 s, books nothing                                                    |
| `pnpm test:deployed` with member and admin addresses swapped                            | 2 failed as they should, 13 passed                                                   |
| `pnpm test:deployed:booking` against staging                                            | 1 passed, run before and after the commit                                            |
| Without `VISITOR_EMAIL`, without `STAGE`, and `STAGE=production` with staging addresses | each stopped while loading, before any page                                          |
| After a normal run                                                                      | `tests/identity/test-results/deployed` does not exist                                |
| `git grep "test:deployed" -- .github`                                                   | nothing                                                                              |
| `git grep "cpuMs" -- infra/src`                                                         | nothing                                                                              |

Google's behaviour was checked with a counter-check: for an unknown return address it showed `/signin/oauth/error` for both clients, for the real ones its sign-in page.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] A step's time limit printed the private link**

- **Found during:** Task 1, second trial
- **Issue:** The plan's "helper with a name and a time limit", built on `test.step`'s timeout, leaks the link when the limit is reached
- **Fix:** The limit closes the page instead
- **Committed in:** `8fffaa3`

**2. [Rule 2 - Missing critical] Errors of the clean-up**

- **Issue:** Reading an unreadable answer in the clean-up could throw Playwright's own error, which can quote the answer with the link
- **Fix:** The whole clean-up reports only the start time of the call
- **Committed in:** `8fffaa3`

**3. [Rule 3 - Blocking] The output folder came back after the teardown**

- **Issue:** Playwright writes `.last-run.json` after `globalTeardown`, which would recreate `test-results/deployed`
- **Fix:** Both scripts send that file to `/dev/null`. The teardown is its own file, `deployed/teardown.ts`

**4. Commits on `main`**

- The executor's guard treats `main` as protected. The task named `main` as the place to work, so the commits are there. Nothing was pushed and no setting was changed.

**Total deviations:** 3 auto-fixed (1 bug, 1 missing safeguard, 1 blocking), 1 process note.

## Not checked

- Nothing was run against production. What `pages.ts` expects there has never run.
- `workersDev: false` takes effect with the production deployment in plan 04-05. Staging has no `CUSTOM_DOMAIN` variable, so nothing changes there.
- CI has not seen these commits, because nothing was pushed. `test:d1` was not run, as no API code changed.
- A killed booking run cancels nothing. Then "Automatic test" has to be cancelled in the admin portal under **Lessons**.

## Known Stubs

None.

## Self-Check: PASSED

All six new files exist, and `8fffaa3`, `d0b5443`, `714be6f` and `82d64be` are ancestors of `HEAD`.

---

_Phase: 04-launch_
_Completed: 2026-12-27_
