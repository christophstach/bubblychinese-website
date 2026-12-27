---
phase: 02-email-to-students
status: secured
asvs_level: 1
block_on: high
threats_total: 16
threats_closed: 16
threats_open: 0
verified_at: 2026-12-27
---

# Phase 2: Security Verification — SECURED

**Phase:** 02 — email-to-students (plans 02-01 to 02-03; 02-04 pending on purpose)
**Threats closed:** 16/16 register rows (14 different threats, because T-02-SC appears in each plan)
**ASVS level:** 1 | **Block on:** high | **threats_open:** 0
**Checked at:** `b6b8f56`, diff base `520d077`

- All 10 `mitigate` threats are closed by behavior in the code. The 6 `accept` rows are all low.
- The accepted risks close through the log below, because no 02-SECURITY.md existed yet. I found them only in the plans and `02-03-SUMMARY.md`. `02-DISCUSSION-LOG.md` has no sign-off by the user for T-02-08, T-02-11 or T-02-12.
- There are 5 unregistered findings: 1 medium, 4 low. None blocks.
- The missing plan 02-04 does not make the present staging state unsafe.

**What I ran:** `mailLimit`, `recovery`, `schedule` and `limits` tests of the API: 4 files, 74 passed. I also ran scratch probes against the API code from a folder outside the repository, since deleted. The working tree is clean. I didn't look at the deployed staging, the Cloudflare account or the test inbox.

### Threat verification

| Threat ID | Plan  | Category               | Severity | Disposition | Status            | Evidence                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| --------- | ----- | ---------------------- | -------- | ----------- | ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| T-02-01   | 02-01 | Information disclosure | high     | mitigate    | CLOSED            | `apps/api/src/mail.ts:100-105` returns the real address only for `STAGE === "production"`, otherwise `MAIL_REDIRECT` or null. `mail.ts:186-187` applies it to every queued email. `mail.ts:95` is the only call of the binding and `index.ts:104` the only use of `mailer()` in production code. `infra/src/identity.ts:92-94` stops a staging deploy without `MAIL_REDIRECT`. Test through the real `mailer()`: `apps/api/tests/schedule.test.ts:213-267`, all three student emails |
| T-02-02   | 02-01 | Information disclosure | medium   | mitigate    | CLOSED            | Link only in a signal: `apps/admin/src/components/InvitationPanel.tsx:31,78,93-98`. Reading again calls the history (`:54`), whose contract has no link (`packages/contracts/src/invitations.ts:12-19`). The API gives the link once, and null on a repeat: `apps/api/src/invitations.ts:207`                                                                                                                                                                                        |
| T-02-03   | 02-01 | Denial of service      | low      | mitigate    | CLOSED            | `InvitationPanel.tsx:23-24` (10 s, 3 min), `:37-42` only while open and queued, `:51-58` next timer only after the answer, `:60-63` ends on leaving. Tests in `apps/admin/tests/directory.dom.test.tsx`                                                                                                                                                                                                                                                                              |
| T-02-SC   | 02-01 | Tampering              | low      | accept      | CLOSED (accepted) | No `package.json`, `pnpm-lock.yaml` or `pnpm-workspace.yaml` changed in `520d077..b6b8f56`                                                                                                                                                                                                                                                                                                                                                                                           |
| T-02-04   | 02-02 | Denial of service      | high     | mitigate    | CLOSED            | `apps/api/src/limits.ts:34-48,104-109`: one upsert with `setWhere count < 50`. `mail.ts:194` takes the place right before `send` at `:198`, and retries pass the same line. Tests: `apps/api/tests/mailLimit.test.ts`, "two runs at once never pass 50 together", timed-out and failed attempts                                                                                                                                                                                      |
| T-02-05   | 02-02 | Denial of service      | medium   | mitigate    | CLOSED            | `mail.ts:57-58,200-204`: `E_DAILY_LIMIT_EXCEEDED` fills the day and releases the email in one batch. `apps/api/src/outbox.ts:156-160` counts no retry. Test: "at Cloudflare's own daily quota…"                                                                                                                                                                                                                                                                                      |
| T-02-06   | 02-02 | Information disclosure | medium   | mitigate    | CLOSED            | `mail.ts:157,202,212` use only `reportNow()`. `apps/api/src/report.ts` has a closed list of names, and `tagOf()` drops the message. `mailLimit.test.ts` checks the log for addresses, links and Cloudflare's words. Request logs are off: `infra/src/stage.ts:58-61`                                                                                                                                                                                                                 |
| T-02-07   | 02-02 | Information disclosure | low      | mitigate    | CLOSED            | `apps/api/src/adminLessons.ts:210-214`: `requireAdmin(actor)` comes before any read. The field exists only in `TodaySchema` (`packages/contracts/src/lessons.ts:362`), under `GET /api/v1/admin/today`. 403 for a student, and for an administrator in the wrong portal: `apps/api/tests/adminLessons.test.ts:557-600`                                                                                                                                                               |
| T-02-08   | 02-02 | Information disclosure | low      | accept      | CLOSED (accepted) | The reason holds. Sealed with AES-GCM and bound to the row (`apps/api/src/secrets.ts:19-27`), forgotten once sent, failed or expired (`outbox.ts:91-95,144-153`)                                                                                                                                                                                                                                                                                                                     |
| T-02-SC   | 02-02 | Tampering              | low      | accept      | CLOSED (accepted) | As above                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| T-02-09   | 02-03 | Denial of service      | high     | mitigate    | CLOSED            | `apps/api/src/authRoutes.ts:40,205`: five a day for each normalized address, besides network (`:200`), ten minutes (`:201`) and form check (`:202`). It counts the same normalized form that finds the account, so other spellings don't get around it. Tests: `apps/api/tests/recovery.test.ts:215-268`                                                                                                                                                                             |
| T-02-10   | 02-03 | Information disclosure | medium   | mitigate    | CLOSED            | `authRoutes.ts:198-207` never looks the address up. `apps/api/src/recovery.ts:48-55` only notes it, and the schedule looks it up later. `recovery.test.ts:215-248` compares status and body for a known and an unknown address over six requests. See U-3 for what remains                                                                                                                                                                                                           |
| T-02-11   | 02-03 | Denial of service      | low      | accept      | CLOSED (accepted) | The notice exists: `apps/admin/src/components/Today.tsx:359-370`. The reason "needs ten addresses" isn't always true, see U-2                                                                                                                                                                                                                                                                                                                                                        |
| T-02-12   | 02-03 | Denial of service      | low      | accept      | CLOSED (accepted) | Google sign-in and links from Ines exist (`recovery.ts:125-166`). "Ask Ines" is weaker than stated, see U-1                                                                                                                                                                                                                                                                                                                                                                          |
| T-02-13   | 02-03 | Information disclosure | low      | mitigate    | CLOSED            | `apps/web/src/routes/privacy.tsx:96-103` matches the email kinds in `mail.ts:107-151` and makes no promise about storage or tracking. `apps/web/tests/privacy.test.tsx` compares the whole paragraph                                                                                                                                                                                                                                                                                 |
| T-02-SC   | 02-03 | Tampering              | low      | accept      | CLOSED (accepted) | As above                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |

### Accepted risks log

| Threat ID | Risk                                                       | Reason                                                                                                                                                                                                              |
| --------- | ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| T-02-08   | One-time links wait longer in the queue at the daily limit | Sealed, forgotten once sent or expired, never kept longer than the link is valid                                                                                                                                    |
| T-02-11   | Many known addresses can use up the day's 50 emails        | Needs six addresses of students, or two if their emails keep failing: one address can ask nine times in an email day (IN-03), and each email is tried up to four times. Ines sees the notice and can hand out links |
| T-02-12   | A stranger can use up somebody's five requests             | That person can use Google or ask Ines, and the count ends after a day. See U-1                                                                                                                                     |
| T-02-SC   | npm installs                                               | Plans 02-01 to 02-03 installed nothing                                                                                                                                                                              |

### Not yet applicable (plan 02-04 pending)

These don't count as open.

| Threat ID | Category                               | Severity | Disposition | State today                                                                        |
| --------- | -------------------------------------- | -------- | ----------- | ---------------------------------------------------------------------------------- |
| T-02-14   | Denial of service (cost)               | high     | mitigate    | No CPU limit, spending limit or alert in the project. Begins with Workers Paid     |
| T-02-15   | Denial of service (limit too small)    | medium   | mitigate    | No limit set yet                                                                   |
| T-02-16   | Denial of service (failed deploy)      | medium   | mitigate    | The rule is kept: no `cpuMs` in `infra`, the apps or the workflows                 |
| T-02-17   | Denial of service (limit reached)      | medium   | accept      | No spending limit yet                                                              |
| T-02-18   | Information disclosure (email preview) | medium   | mitigate    | Preview is on by default according to `02-RESEARCH.md`. I couldn't see the setting |
| T-02-19   | Information disclosure (billing token) | medium   | mitigate    | No such token needed yet                                                           |
| T-02-SC   | Tampering (package `cf`)               | high     | mitigate    | Not installed, not in the repository                                               |

**Is staging safe without it? Yes, as long as the account stays on Workers Free, which I take from `STATE.md`.** Per the phase's research, Free refuses requests over its limits instead of charging, and email reaches only confirmed addresses. All staging mail goes to the test inbox anyway.

- **When Workers Paid is booked:** T-02-14 opens at that moment. Set the spending limit and alert in the same session.
- **Email preview can be turned off now.** It keeps whole emails for about seven days, which is as long as an invitation link is valid. On staging that concerns only test accounts.

---

## Unregistered findings

### U-1: A password request destroys the link that Ines handed out (low, fix before the launch)

`prepare()` deletes every open reset link of the account (`apps/api/src/recovery.ts:34-44,83`), including the 24-hour link from `createResetLink()` (`:125-166`). This code is older than the phase. But the phase relies on that link in the Today notice, in the new 429 text and in the reasons for T-02-11 and T-02-12.

**Scenario, confirmed by a probe:** The day's 50 emails are used up. Ines makes a link for Mei and sends it by WhatsApp. Mei, or anyone who knows her address, presses "Email me a link" again. A minute later Ines's link answers 404, and no email went out. This works up to five times a day.

**Fix:** let a request from `/recover` replace only emailed links, and drop the handed-out one when a password is really set.

### U-2: Failing emails use up the day faster than T-02-11 assumes (low)

Every error except the daily quota is repeated (`mail.ts:205-213`), and each attempt takes a place. A new request also doesn't cancel an older queued reset email, which is still sent with a dead link (probe: two emails sent, their links answered 404 and 204).

**Scenario, confirmed by a probe:** The emails to one student always fail, for example because the mailbox is gone. Five requests then make 20 attempts, so three such addresses use up all 50 places instead of ten.

**Fix:** cancel the older queued reset email in `prepare()`, and stop repeating errors that can't go away.

### U-3: The daily count shows that somebody else asked (low, reasonable to accept)

The count for an address is shared by everyone who asks for it, and now lasts 24 hours.

**Scenario, confirmed by a probe:** Mei asks once. Three hours later a stranger asks for her address and gets four times 204, then 429. An address nobody asked for gets five times 204. So the stranger learns that someone asked for Mei's address, which suggests an account. It costs the stranger all five requests.

### U-4: Requests that fail the form check still block an address (low, older than the phase)

`recovery:target` counts before `checkForm` (`authRoutes.ts:201-202`). The comment at `:203` is true only for the daily count.

**Scenario, confirmed by a probe:** A simple bot sends ten requests with the hidden field filled in. The real request then gets 429. One network can repeat this every ten minutes, so the block doesn't end after a day as T-02-12 says.

**Note:** `AGENTS.md` sets this order on purpose. Either accept it or count the address after the form check.

### U-5: Unknown addresses can hold up all password links (medium, older than the phase)

The schedule takes five requests a minute, and unknown addresses take places too (`recovery.ts:20,98-122`). Requests lapse after 60 minutes (`:16`). There is no limit across all networks.

**Scenario:** Someone with many IPv6 networks sends about 300 requests for invented addresses, ten from each of 30 networks. By the constants in the code, a real request then lapses unseen although the page answered normally. My probe confirmed the mechanism on a small scale: 25 unknown addresses delayed the real email to the sixth run. Sign-in is not affected.

**Fix:** delete requests for unknown addresses in one statement before the batch of five is chosen.

### Checked without a finding

- **Order of limits in recovery:** input, network, address for ten minutes, form check, address for the day. A refused request leaves nothing for the schedule.
- **Mail outside production:** only `MAIL_REDIRECT`, also for Google Calendar invitations (`apps/api/src/calendar/events.ts:147`). A missing value sends nothing. An empty value tries to send to an empty address, which leaks nothing, and the deploy refuses it.
- **One-time links:** they leave the API only in the two answers for Ines and in the email itself. None reaches a log.
- **`emailsUsedUp`:** a single yes or no, only for Ines. Students and visitors get no hint.
- **Learning-app link:** all four links use `rel="noopener noreferrer"` and carry no data. The portals' cookies use the `__Host-` prefix, so the existing app on the main domain can't set them.
- **For the launch, not security:** with `CUSTOM_DOMAIN=www.…` and no `VITE_APP_URL`, `.github/workflows/deploy.yml:177` builds `app.www.…`, which won't exist. `STATE.md:87` already lists that variable.

## Decisions on the unregistered findings

- **U-1, U-2, U-5:** to be fixed, see `02-REVIEW-FIX.md`.
- **U-3:** accepted. It costs a stranger all five requests and shows only that somebody asked.
- **U-4:** accepted. `AGENTS.md` sets this order on purpose.
- Plan 02-04 needs its own check once it is carried out.
