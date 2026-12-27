---
phase: 02-email-to-students
reviewed: 2026-12-27T13:45:00Z
depth: standard
files_reviewed: 37
files_reviewed_list:
  - .github/workflows/deploy.yml
  - apps/admin/src/components/InvitationPanel.tsx
  - apps/admin/src/components/NewStudent.tsx
  - apps/admin/src/components/StudentList.tsx
  - apps/admin/src/components/Today.tsx
  - apps/admin/tests/directory.dom.test.tsx
  - apps/admin/tests/office.ts
  - apps/admin/tests/today.dom.test.tsx
  - apps/api/src/adminLessons.ts
  - apps/api/src/authRoutes.ts
  - apps/api/src/limits.ts
  - apps/api/src/mail.ts
  - apps/api/src/outbox.ts
  - apps/api/tests/mailLimit.test.ts
  - apps/api/tests/recovery.test.ts
  - apps/api/tests/schedule.test.ts
  - apps/members/tests/portal.dom.test.tsx
  - apps/web/src/components/OrderForm.tsx
  - apps/web/src/data/content.ts
  - apps/web/src/routes/privacy.tsx
  - apps/web/src/styles/pages.css
  - apps/web/src/styles/sections.css
  - apps/web/tests/book.dom.test.tsx
  - apps/web/tests/order.dom.test.tsx
  - apps/web/tests/privacy.test.tsx
  - docs/superpowers/specs/2026-12-25-time-picker-design.md
  - infra/README.md
  - infra/src/alchemy.run.ts
  - packages/contracts/src/answers/admin.gen.ts
  - packages/contracts/src/lessons.ts
  - packages/ui/src/components/TimePicker.tsx
  - packages/ui/src/portal/AuthForms.tsx
  - tests/identity/access.spec.ts
  - tests/identity/activation.spec.ts
  - tests/identity/fixtures.ts
  - tests/identity/lessons.spec.ts
  - tests/identity/orders.spec.ts
findings:
  critical: 0
  warning: 6
  info: 3
  total: 9
  necessity: 0
status: issues_found
---

# Phase 02: Code Review Report

**Reviewed:** 2026-12-27T13:45:00Z
**Depth:** standard
**Files Reviewed:** 37
**Status:** issues_found

## Summary

Reviewed `git diff 520d077 HEAD` without `.planning`: plans 02-01 to 02-03 and the follow-ups from phase 3. The mail, limit, recovery and invitation code and `mailLimit.test.ts` were read in full. The other files were read through their complete diffs and the parts around them.

The daily limit holds in the ordinary case. One atomic upsert takes each place, so runs at the same time can't pass 50 together, and waiting emails keep their link, retries and place in the queue. It fails in two rare cases: before a clock change at midnight in three timezones (WR-02), and when an old run records Cloudflare's quota after midnight (IN-01).

The finding that matters most is WR-01. On a day without emails, Today tells Ines to hand out password links herself, but the student's next request deletes that link and the replacement is never sent.

WR-01 to WR-05 and IN-01 were reproduced with temporary tests outside the repository, which are deleted again. WR-06, IN-02 and IN-03 were traced in the code. No necessity finding.

## Narrative Findings (AI reviewer)

## Warnings

### WR-01: On a day without emails, a password request deletes the link that Ines handed out

**Severity:** Warning
**File:** `apps/api/src/recovery.ts:81-95`, run from `apps/api/src/index.ts:63`. The notice is in `apps/admin/src/components/Today.tsx:359-370`
**Issue:** `prepareRecoveries()` also runs once the 50 emails are used up. `prepare()` calls `dropResets()`, which deletes every reset link of that user, including the one Ines made with `createResetLink()`. It then queues a new link that lasts 30 minutes, which `deliverDue()` doesn't send that day.

**Scenario:** The day is used up. Mei gets no email and writes to Ines, who follows the notice on Today and sends her a link that should last 24 hours. Before Mei opens it, she presses "Email me a link" once more, or a stranger enters her address. Within a minute her link is dead, and no email comes. Reproduced: 0 emails sent, and the link from Ines answers 404.

The deletion is older than this phase. Until now the emailed link replaced the old one, and now nothing does. This also weakens the accepted risks T-02-11 and T-02-12, because both rely on "Ines can hand out links".

**Fix:** Don't prepare requests while no email can go out. A request is kept for an hour, so one from the last hour before midnight still gets a fresh link of 30 minutes, which also fixes most of IN-02:

```ts
export async function prepareRecoveries(env: ApiEnv): Promise<void> {
  const db = openDb(env.DB);
  // A link that can't be sent must not replace one that Ines has handed out.
  if (await mailUsedUp(db, env.now())) return;
```

The test "a password link that runs out while it waits is never sent" then needs a link that was queued before the limit was reached. Add a test that the link from Ines survives a request on such a day. A small gap remains if the last place is taken in the same run that prepared the link. To close it too, let `prepare()` spare the links that Ines made.

### WR-02: The limit doesn't work in the hour before a clock change at midnight

**Severity:** Warning
**File:** `apps/api/src/academyTime.ts:111-115`, used in `apps/api/src/mail.ts:230` and `apps/api/src/limits.ts:104-109`
**Issue:** `startOfNextDay()` returns a moment one hour too early if the clocks skip midnight in a timezone west of UTC. In that hour `dayEnds` lies in the past. `takeMail()` then stores an `expires_at` that is already over, so every call starts again at 1 and always finds room. `mailUsedUp()` stays false, and `fillMailDay()` has no effect either.

**Scenario:** The academy's timezone is `Atlantic/Azores`, `America/Havana` or `America/Santiago`. On 28 March 2027 from 00:00 to 01:00 UTC, the Azores have no limit. Reproduced: with 50 already counted, 12 more emails went out in three runs, and the count was 1 after each. Only the batch of five a minute limits this, so up to 300 emails in that hour. A comparison of nine timezones over 2027 found only these three wrong. Taipei, Berlin, New York, Auckland, Cairo and Beirut are right. The settings accept every timezone.

The function is older than this phase, but the limit relies on it now. The research says that it "handles clock changes", and its tests cover a missing midnight only in Beirut, east of UTC. Packages use it too, and there they end an hour early.

**Fix:** Use the search that already handles skipped times. Checked for the nine timezones and every day of 2027: it differs only on the three wrong days, and there it is right.

```ts
export const startOfNextDay = (day: string, timezone: string): number =>
  spanOf(toDay(utc(day) + DAY_MS), "00:00", "24:00", timezone).from;
```

Add `["Atlantic/Azores", "2027-03-27", "2027-03-28T01:00:00Z"]`, `["America/Havana", "2027-03-13", "2027-03-14T05:00:00Z"]` and `["America/Santiago", "2027-09-04", "2027-09-05T04:00:00Z"]` to `academyTime.unit.test.ts`.

### WR-03: The invitation panel offers a new invitation right after the student has activated

**Severity:** Warning
**File:** `apps/admin/src/components/InvitationPanel.tsx:34-35, 51-57, 117-132`, shown by `apps/admin/src/components/StudentDetail.tsx` while the student's status is `pending`
**Issue:** The new loop reads only the invitations and not the student. Once the invitation is `accepted`, `latest()` finds nothing, so the panel falls back to the empty form. `StudentDetail` still holds the old status `pending` and keeps showing the panel.

**Scenario:** Ines sends an invitation, copies the link and passes it on while the email still waits, for example on a day without emails. Tom activates within three minutes. By itself, her page changes to "We email the student a link to set up their account." with the button "Send invitation", as if the invitation were gone. If she presses it, `issue()` accepts that, because it refuses only suspended students, and Tom gets a second invitation. Reproduced in a DOM test.

**Fix:** Tell the page when an invitation was accepted, so that it reads the student again, and don't show the form meanwhile:

```tsx
const accepted = createMemo(() => history.value()?.[0]?.state === "accepted");
createEffect(accepted, (isAccepted) => {
  if (isAccepted) props.onAccepted(); // StudentDetail: () => void student.reload()
});
```

Add a test in which the invitation becomes `accepted` while the page is open.

### WR-04: A tab left open says "The email is on its way." even after the email failed

**Severity:** Warning
**File:** `apps/admin/src/components/InvitationPanel.tsx:51-59`
**Issue:** After three minutes the loop ends for good, and nothing starts it again. An email fails only after its fifth attempt, about 81 minutes after the first. So an open page can never show "The email couldn’t be sent.", although D-01 names this as one of the three states. `createWatch()`, the pattern for this loop, reads again when the window gets the focus and says when it has stopped. The panel does neither.

**Scenario:** Ines sends an invitation and leaves the tab open. All attempts fail. She returns two hours later and reads that the email is on its way, so she keeps waiting, and so does the student. Reproduced: after three minutes, a `focus` event and two more minutes cause no request, and the text stays.

The three minutes are an accepted decision of plan 02-01. The finding is that the page doesn't catch up afterwards.

**Fix:** Read again when Ines returns to the tab, as `createWatch()` does:

```tsx
onSettled(() => {
  const look = () => {
    if (waiting() !== undefined) void history.reload();
  };
  window.addEventListener("focus", look);
  return () => window.removeEventListener("focus", look);
});
```

### WR-05: The test for the focus on the order confirmation passes without the focus

**Severity:** Warning
**File:** `apps/web/tests/order.dom.test.tsx:65`
**Issue:** `expect(document.activeElement).toContainElement(done)` is also true for `<body>`. Without the call of `focus()`, `document.activeElement` is the body, because the form with the pressed button is gone, and the body contains the message.

**Scenario:** Somebody removes `document.getElementById("buy-done")?.focus()` from `OrderForm.tsx:48`, or `flush()` stops working there. Reproduced: with that line removed, all 4 tests of the file still pass. Only the browser journey in `orders.spec.ts` could notice, and it checks the position and not the focus.

**Fix:**

```ts
expect(document.activeElement).toHaveAttribute("id", "buy-done");
expect(document.activeElement).toContainElement(done);
```

### WR-06: With `CUSTOM_DOMAIN`, the learning app links still lead to an address that doesn't exist

**Severity:** Warning
**File:** `.github/workflows/deploy.yml:174-180, 190-196`, `infra/src/alchemy.run.ts:14, 57-70`, `infra/README.md:42`
**Issue:** Commit `b6b8f56` changes only the last fallback. As soon as `CUSTOM_DOMAIN` is set, the workflow builds `https://app.<domain>` in production and `https://<stage>-app.<domain>` elsewhere. On staging this even overrides `VITE_APP_URL`, both in the workflow and in `alchemy.run.ts`. The README now says that `VITE_APP_URL` defaults to `https://bubblychinese.academy`, which is true only without `CUSTOM_DOMAIN`.

**Scenario:** The launch notes in `STATE.md` suggest `CUSTOM_DOMAIN=www.bubblychinese.academy`. If `VITE_APP_URL` is forgotten, the links in the footer, on Classes, in the imprint and in the privacy policy lead to `app.www.bubblychinese.academy`. Nothing warns about this. Without `CUSTOM_DOMAIN`, production uses the same default for the website and the app, so once the website has that address, its app links lead to itself.

**Fix:** Drop the two derived app addresses in the workflow and in `alchemy.run.ts`, so that `VITE_APP_URL` or the default always counts, and let a production deploy fail if the app and the website share an address:

```ts
if (stage === "production" && new URL(configuredAppUrl).origin === new URL(siteUrl).origin)
  return yield * Effect.die(new Error("Set VITE_APP_URL to the learning app's own address"));
```

If the derived addresses should stay for later, at least correct the README.

## Info

### IN-01: A late answer about Cloudflare's quota deletes the new day's count

**Severity:** Info
**File:** `apps/api/src/limits.ts:112-116`, called in `apps/api/src/mail.ts:201`
**Issue:** `fillMailDay()` always overwrites `expires_at`, also with an earlier moment. A run that began before midnight can get `E_DAILY_LIMIT_EXCEEDED` after it, because a send may take 30 seconds. By then the next run may have begun the new day.

**Scenario:** Run A starts at 23:59:50 and is refused at 00:00:15. Run B has counted five emails for the new day at 00:00:05. A sets the row to 50 with an end at 00:00:00, which is over. The five are forgotten, so the new day can reach 55, and the pause that A wanted never begins. Reproduced on the row: `mailUsedUp()` is false afterwards, and 50 more places are free. It needs Cloudflare's quota and two runs around midnight, and the next refusal repairs it.

**Fix:** Never move the end back:

```ts
set: {
  count: MAILS_A_DAY,
  expiresAt: sql`max(${rateLimits.expiresAt}, excluded.expires_at)`,
},
```

This pauses the new day too, which suits a quota that has just refused. To keep the new day open instead, add `setWhere: lte(rateLimits.expiresAt, until)`.

### IN-02: A password email that waited until midnight promises more time than is left

**Severity:** Info
**File:** `apps/api/src/mail.ts:141`, `apps/api/src/outbox.ts:129-132`
**Issue:** The text always says "expires after 30 minutes", but the time counts from when the email was queued. Retries could shorten it before, up to 21 minutes. Now every link from the last half hour before midnight goes out at midnight.

**Scenario:** On a used-up day, Mei asks at 23:32. The email leaves at 00:00, and its link ends at 00:02. She opens it at 00:05 and gets an error, although the email promises half an hour. The email also takes one of the new day's 50 places.

**Fix:** The fix for WR-01 covers most of this. For the rest, write the time that is left, or count the 30 minutes from sending.

### IN-03: One address can cause nine emails in an email day, not five

**Severity:** Info
**File:** `apps/api/src/authRoutes.ts:39-40, 205`, `apps/api/src/limits.ts:50-62`
**Issue:** The five requests count for 24 hours from the first one, while the 50 emails count from midnight to midnight. Two windows of one address can therefore lie in the same email day.

**Scenario:** A stranger asks once at 00:30, four times shortly after the next midnight and five times after 00:30, spread over a few networks or minutes. That makes nine emails on the second day. Six known addresses are then enough for 50 emails, not ten as plan 02-03 says. The accepted risk stays the same in kind.

**Fix:** Correct the number in the plan, or let `recovery:day` end at the same midnight as `mail:day`.

## Accepted decisions, checked

- **A stranger with several addresses can use up the 50 emails.** Not a finding, but six addresses are enough (IN-03), and the way out through Ines works only with WR-01 fixed.
- **Cloudflare's quota can start again later than midnight in Taipei.** The plan's reasoning is right: a refused attempt then pauses another whole day. In that case "Waiting invitations are sent tomorrow" on Today is wrong. Cloudflare's documentation only says that sends are refused "until the limit allows more". Emails to verified addresses don't count there, so a verified test inbox on staging won't show this case.
- **At the limit, the panel says "on its way" although the email leaves tomorrow.** Accepted in plan 02-01.
- **After a change of timezone, the running day ends at the old midnight.** Traced: `countUp()` keeps the stored end, so changing the timezone repeatedly can't free places early.

## Checked without a finding

- **Two runs at once:** `takeMail()` checks and counts in one statement, and `releaseMail()` changes only rows with its own lease. A crash between taking a place and sending loses a place and never adds one.
- **An email past its link's end:** `readLeasedMail()` checks `expires_at` against the run's time, and `cancelExpiredMail()` removes the secret.
- **`startRecovery()`:** All limits count without looking the address up, and the lookup happens later in the schedule. Known and unknown addresses get the same answers. Refused forms don't count toward the five.
- **The loop in `InvitationPanel`:** Solid 2 runs the returned cleanup before the next effect and when the component goes, seen in `@solidjs/signals`. A failed `reload()` keeps the page and the loop. A second `refetch()` cancels the first without an error, seen in `@tanstack/query-core`.
- **"Night" in the time picker:** The four parts cover every hour once.

---

_Reviewed: 2026-12-27T13:45:00Z_
_Reviewer: Claude (gsd-code-reviewer)_
_Depth: standard_
