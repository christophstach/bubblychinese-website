---
phase: 02-email-to-students
fixed_at: 2026-12-27T14:15:00Z
review_path: .planning/phases/02-email-to-students/02-REVIEW.md
iteration: 1
findings_in_scope: 11
fixed: 11
skipped: 0
status: all_fixed
---

# Phase 02: Code Review Fix Report

**Source review:** `02-REVIEW.md`, and the unregistered findings in `02-SECURITY.md`
**Where it ran:** the main working tree on branch `main`, without a worktree

In scope were WR-01 to WR-06, IN-01, IN-02, U-1, U-2 and U-5. IN-03, U-3 and U-4 are accepted. Every new test was run without its fix first and failed, with the one exception named below.

## Fixed Issues

### WR-01, U-1, U-2: A password request deletes the link that Ines handed out

**Commit:** 3a4c5ff
**Files:** `apps/api/src/recovery.ts`, `apps/api/src/outbox.ts`
**Fix:** An emailed link now has the ID of its email in the `outbox` table, so a request from `/recover` can tell it from one that Ines made and replaces only emailed links. No migration. Links from before the update have no matching email and count as handed out, so all of them stay valid until they end. For an emailed one that is at most 30 minutes. Setting or removing a password and a new link by Ines still end every earlier link. Whatever ends links also cancels the person's password emails that still wait.
**Tests:** `recovery.test.ts`: "a request replaces only emailed links, not the one from Ines", "an email that still waits is cancelled once its link is replaced". "a new link from Ines replaces every earlier one" guards what must stay and passed before too.
**Left open:** U-2 also suggests not repeating errors that can't go away. That wasn't part of this task. The accepted risk T-02-11 states the number that follows.

### U-5: Unknown addresses hold up all password links

**Commit:** 325797f
**Files:** `apps/api/src/recovery.ts`
**Fix:** One statement removes requests for addresses without an account before the five are chosen. It runs in the schedule, so the page's answer and timing don't change.
**Test:** `recovery.test.ts`: "requests for unknown addresses don't hold up the others"

### WR-02, IN-01: The daily limit around midnight

**Commit:** 012cc14
**Files:** `apps/api/src/academyTime.ts`, `apps/api/src/limits.ts`
**Fix:** `startOfNextDay()` uses the search that already handles skipped times. `fillMailDay()` leaves a day alone that ends later than the one the answer is about, so a late answer neither shortens nor fills the new day.
**Tests:** three more timezones in `academyTime.unit.test.ts`, and "a late answer about yesterday's quota leaves the new day as it is" in `mailLimit.test.ts`. A temporary check of every timezone that Node knows, for each day from December 2026 to the end of 2027, found no wrong day.

### IN-02: The password email promises more time than is left

**Commit:** 7f3c0c6
**Files:** `apps/api/src/mail.ts`
**Fix:** The email says "expires within 30 minutes", which is true whenever it is sent.
**Test:** `mailLimit.test.ts`: "a password email that waited until midnight promises no more time than is left"

### WR-03, WR-04: The invitation panel shows an old state

**Commit:** 1bc99c4
**Files:** `apps/admin/src/components/InvitationPanel.tsx`, `apps/admin/src/components/StudentDetail.tsx`
**Fix:** Once the invitation is accepted, the page reads the student again. Until that answer arrives it says that the student has set up their account, and offers no new invitation. While an email waits, the panel also asks again when the window gets the focus, as `createWatch()` does.
**Tests:** `directory.dom.test.tsx`: "once the student has activated, the page offers no new invitation", "once the student has activated, the page shows them as active", "a returning tab asks again about an email that still waits"

### WR-05: The test for the focus can't fail

**Commit:** d7a2b63
**Files:** `apps/web/tests/order.dom.test.tsx`
**Fix:** The test checks which element has the focus. It fails once `focus()` is removed from `OrderForm.tsx`.

### WR-06: App links to an address that doesn't exist

**Commit:** 3a33648
**Files:** `.github/workflows/deploy.yml`, `infra/src/alchemy.run.ts`, `infra/README.md`
**Fix:** The app's address is `VITE_APP_URL`, or else `https://bubblychinese.academy`, on every stage. There is no check for equal addresses, because the website and the app share the default until the website moves.
**Test:** the new `infra/tests/stack.test.ts` runs the stack with stand-ins for Alchemy and Cloudflare. Without the fix it fails for staging. For production only the workflow guessed an address, and no automatic test covers the workflow. Its shell step was run by hand for both stages, with and without `CUSTOM_DOMAIN`.

## Checks at the end

Run in the main checkout at 3a33648.

| Check                                                   | Result                                                                                                                                                                                                                                                                                             |
| ------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm format:check`, `pnpm lint`, `pnpm typecheck`      | passed                                                                                                                                                                                                                                                                                             |
| api                                                     | 762 passed                                                                                                                                                                                                                                                                                         |
| admin                                                   | 214 passed. An earlier run had 10 failures in `lessons.dom.test.tsx`: the first test ran out of its 5 seconds while other sessions used the only core, and the others followed from that. Again alone it failed the same way, and passed with 30 seconds. The full run afterwards passed unchanged |
| web                                                     | 114 passed                                                                                                                                                                                                                                                                                         |
| infra                                                   | 17 passed                                                                                                                                                                                                                                                                                          |
| api in workerd: `recovery.test.ts`, `mailLimit.test.ts` | 32 passed. Unit files such as `academyTime.unit.test.ts` don't run there                                                                                                                                                                                                                           |

The browser journeys were not part of this run.

## Accepted, not changed

- **IN-03, U-3, U-4:** see `02-SECURITY.md`. The number of addresses in T-02-11 is corrected there.
