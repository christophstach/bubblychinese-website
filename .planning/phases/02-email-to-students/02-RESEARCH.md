# Phase 2: Email to Students - Research

**Researched:** 2026-12-27
**Domain:** Cloudflare Email Service sending from a Worker, send caps, Workers cost protection, admin UI copy
**Confidence:** HIGH for the codebase, MEDIUM for Cloudflare billing and account behaviour

<user_constraints>

## User Constraints (from CONTEXT.md)

### Locked Decisions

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

### Deferred Ideas (OUT OF SCOPE)

None — discussion stayed within phase scope
</user_constraints>

<phase_requirements>

## Phase Requirements

| ID      | Description                                                                                                        | What exists                                                   | What is missing                                                                       |
| ------- | ------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| MAIL-01 | A student receives their invitation by email and can activate their account with it                                | Queue, send, retries, EMAIL binding, activation               | Admin UI texts for D-01/D-02, status refresh, one manual check on staging             |
| MAIL-02 | A student receives a password link by email after asking for one                                                   | `requestRecovery` to `prepareRecoveries` to outbox to send    | One manual check on staging                                                           |
| MAIL-03 | Staging sends mail only to the test inbox, never to real people                                                    | `recipient()` redirects; deploy stops without `MAIL_REDIRECT` | A test through `mailer(env)` for a student invitation and a reset mail                |
| MAIL-04 | A visitor can read in the privacy policy that Cloudflare sends the emails and which data it receives               | Privacy page                                                  | A new section                                                                         |
| COST-01 | Cloudflare stops the account's Workers when their usage charges reach the agreed limit, and sends a warning before | Nothing                                                       | User checkpoint (spend limit with notification address)                               |
| COST-02 | The account owner gets an email when usage charges of all products together pass a small amount                    | Nothing                                                       | User checkpoint (budget alert)                                                        |
| COST-03 | A single request that runs away is stopped at a small CPU limit set in the code                                    | Nothing                                                       | `limits.cpuMs` on all four Workers, deployed only after Workers Paid                  |
| COST-04 | The platform sends no more than a fixed number of emails a day, and Ines sees when that number is reached          | `rate_limits` table and atomic `countUp`                      | A daily mail counter, handling of Cloudflare's own quota, a flag in `Today`, a notice |

</phase_requirements>

## Summary

Sending is built. Phase 2 is a small set of additions: a daily cap, a notice for Ines, new invitation texts, a privacy section, a CPU limit and a user checkpoint in the Cloudflare account. No new project dependency and no database migration are needed.

The cap belongs in the existing `rate_limits` table. One fixed key, counted up atomically right before each send call, holds under overlapping runs, counts timed-out attempts, and survives outbox cleanup and student deletion. Cloudflare's own `E_DAILY_LIMIT_EXCEEDED` needs handling too: today an invitation would fail after about 81 minutes of retries.

One ordering rule is critical. Cloudflare rejects a deploy that sets a CPU limit on Workers Free (error 100328), and a push to `main` deploys staging. The CPU limit must be the last change, committed and pushed only after the user confirms Workers Paid. A second finding: Email Service's **Email preview** is on by default for new sending domains and keeps the full message, including the one-time link, for about seven days. Recommend turning it off in the same checkpoint.

**Primary recommendation:** Reserve a slot in `rate_limits` before every send (no migration), and put `limits: { cpuMs: 200 }` into the final plan behind a `checkpoint:human-action` with `gate="blocking-human"`.

## Architectural Responsibility Map

| Capability                   | Primary Tier              | Secondary Tier  | Rationale                                                   |
| ---------------------------- | ------------------------- | --------------- | ----------------------------------------------------------- |
| Sending and daily cap        | API Worker (schedule)     | D1              | Only the API has the EMAIL binding; D1 gives atomic counts  |
| "Emails used up" flag        | API (`today`)             | Admin client    | Contract field, the browser only displays it                |
| Invitation status and texts  | Admin client              | API (unchanged) | `delivery` is already in the contract                       |
| Redirect on staging          | API Worker                | Infra config    | `recipient()` is the single place; infra requires the inbox |
| CPU limit                    | Infra (`infra/src`)       | Cloudflare      | Upload metadata of each Worker                              |
| Spend limit and budget alert | Cloudflare account (user) | —               | Not managed by this repo                                    |
| Privacy text                 | Static page (`apps/web`)  | —               | Prerendered, same for everyone                              |

## Project Constraints (from AGENTS.md)

- No feature flags or on/off variables. So the CPU limit cannot be switched by an env value; order the commits instead.
- Lint: no `any`, type assertions, `sql<T>`, raw D1 calls or `console`. Narrow `unknown` with a type guard or `effect/Schema`. Zero warnings; every `oxlint-disable` names one rule and a reason.
- Logging only through `report()` / `reportNow()` with the closed `OperationName` list; never messages, addresses or provider answers.
- After a contract change regenerate `packages/contracts/src/answers/*.gen.ts`; never hand-edit. Never hand-edit `routeTree.gen.ts`.
- SolidJS 2.0: `createEffect(sourceFn, effectFn)`, cleanup returned from `effectFn`.
- Portals read with `createCached`. No browser storage for private data.
- Finished pages (`/privacy`) must not read request, cookies or time.
- Never run `deploy` or `destroy` without explicit confirmation. Production deploys need the user's approval.
- Small deterministic Node tests are named `*.unit.test.ts`; database tests are not.
- Run `pnpm check` before concluding, and `pnpm test:identity` after portal changes. This machine has one CPU core: run targeted files while working.

## Standard Stack

No new library. Everything uses what is in the repo.

| Need           | Use                                                                           |
| -------------- | ----------------------------------------------------------------------------- |
| Atomic counter | `countUp()` in `apps/api/src/limits.ts` (Drizzle upsert with `setWhere`)      |
| Day boundary   | `dayAt()` and `startOfNextDay()` in `apps/api/src/academyTime.ts`             |
| Sending        | Cloudflare `send_email` binding through `mailer()` in `apps/api/src/mail.ts`  |
| CPU limit      | `limits: { cpuMs }` prop of `Cloudflare.Worker` and `Cloudflare.Website.Vite` |

## Package Legitimacy Audit

No package is added to the repository. The user runs Cloudflare's CLI once on their own machine to set the spending limit.

| Package | Registry | Age                                                | Downloads | Source Repo              | Verdict           | Disposition                                                |
| ------- | -------- | -------------------------------------------------- | --------- | ------------------------ | ----------------- | ---------------------------------------------------------- |
| `cf`    | npm      | name since 2013; latest 1.4.0 published 2026-12-23 | 2.6M/wk   | github.com/cloudflare/cf | [SUS] (`too-new`) | User-run only, inside the human checkpoint. No postinstall |

The command and package name come from `developers.cloudflare.com/cf/get-started/` [CITED]. [WARNING: flagged as suspicious because the latest release is days old — the user should check that it is Cloudflare's package before installing.]

## Architecture Patterns

### Data flow

```text
Ines "Send invitation" ----> API issue() --batch--> invitations + outbox(queued)
Student "Email me a link" -> API notes address --schedule--> prepareRecoveries() -> outbox(queued)

every minute: deliverDue()
  day used up? ---------------------------- yes --> return (mail stays queued)
  | no
  claim up to 5 due rows (lease)
  per row: unusable -> cancelled
           build message (recipient(): test inbox outside production)
           take one slot in rate_limits("mail:day") -- none --> release lease
           EMAIL.send()
             ok                          -> sent
             E_DAILY_LIMIT_EXCEEDED      -> mark day used up, release lease (no retry counted)
             other error or timeout      -> retry in 1/5/15/60 min, then failed
cleanUp(): expired queued mail -> cancelled; expired counter row removed

Today: API today() reads the counter --> emailsUsedUp --> notice for Ines
```

### Pattern 1: Daily cap (COST-04)

**Table choice.** `outbox` has no sent time: its columns are `created_at`, `next_attempt`, `expires_at` and `state: text("state", { enum: ["queued", "sent", "failed", "cancelled"] })` [VERIFIED: apps/api/src/schema/academy.ts:155-188]. Rows are also deleted with a student (`removal.ts` deletes from `outbox` by user and by invitation). `rate_limits` has `key`, `count`, `expiresAt` [VERIFIED: apps/api/src/schema/academy.ts:150-154: `{ key: text("key").notNull(), count: integer("count").notNull(), expiresAt: expiresAt() }`]; `cleanUp` removes only expired rows and removal never touches it. No migration.

**Rules**

1. Count every call to `send`, not every success. A timeout may still be delivered, and counting attempts is the only upper bound. Do not refund failed attempts.
2. Reserve right before `sendWithTimeout`, one row at a time. The upsert with `setWhere count < 50` is atomic, so overlapping runs cannot pass 50.
3. No slot: clear the lease only. Keep `state`, `retries` and `next_attempt`, so the mail goes first the next day and is never "failed".
4. Day boundary: the **academy timezone** (default `"Asia/Taipei"` [VERIFIED: apps/api/src/settings.ts:12: `const DEFAULTS: AcademySettings = { timezone: "Asia/Taipei", wise: "", paypal: "", bank: "" };`]). The Today page already shows that day and says "All times are in …", so "tomorrow" in the notice is true. A UTC day would reset at 08:00 in Taipei. Read the timezone only when rows were claimed.
5. Constant `50` in code, same for every stage; each stage has its own D1, so they count separately.

**Cloudflare's own quota.** The binding throws an `Error` with a `code`, and `E_DAILY_LIMIT_EXCEEDED` means "the daily sending quota has been reached" [CITED: developers.cloudflare.com/email-service/api/send-emails/workers-api/]. Without handling, the five attempts (`RETRY_MINUTES = [1, 5, 15, 60]` [VERIFIED: apps/api/src/mail.ts:40]) mark the invitation failed after about 81 minutes. Fill the counter for the day and release the lease. Ines then gets the same notice, so word it without "50". `E_RATE_LIMIT_EXCEEDED` is short-lived and the normal retries cover it.

**Cost check.** 50 a day on both stages for 31 days is 3,100, which is 100 above the included 3,000, about $0.04. Acceptable.

### Pattern 2: `Today` flag and notice

- `TodaySchema` [VERIFIED: packages/contracts/src/lessons.ts:358-374] gets `emailsUsedUp: Schema.Boolean`; `today()` in `adminLessons.ts` reads the counter.
- Regenerate: `pnpm --filter @bubblychinese/api exec vitest run tests/answers.test.ts -u` (changes `answers/admin.gen.ts`).
- Add `emailsUsedUp: false` to the `today()` factory in `apps/admin/tests/office.ts` (around line 94).
- `Today.tsx`: a `<Notice>` above the columns, and hide "nothing is waiting for you" while it shows. Suggested text: "No more emails can go out today. Waiting invitations are sent tomorrow, and password emails that run out of time are not sent. To let someone in now, open them under Students and copy a new link." Both "Send a new invitation" and "Create reset link" still show the link while email is paused.

### Pattern 3: Admin texts (MAIL-01, D-01, D-02)

Current map [VERIFIED: apps/admin/src/components/InvitationPanel.tsx:16-21]:

```ts
const DELIVERY: Record<InvitationStatus["delivery"], string> = {
  queued: "We’re also trying to email it.",
  sent: "It was also emailed.",
  failed: "The email couldn’t be delivered, so send the link yourself.",
  cancelled: "",
};
```

| Place                        | Today                                                            | Suggested                                                                                             |
| ---------------------------- | ---------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `InvitationPanel` intro      | "Create a link and send it yourself, for example by WhatsApp. …" | "We email the student a link to set up their account."                                                |
| Submit button / busy         | "Create invitation link" / "Creating…"                           | "Send invitation" / "Sending…"                                                                        |
| `DELIVERY.queued`            | "We’re also trying to email it."                                 | "The email is on its way."                                                                            |
| `DELIVERY.sent`              | "It was also emailed."                                           | "The email was sent."                                                                                 |
| `DELIVERY.failed`            | "The email couldn’t be delivered, …"                             | "The email couldn’t be sent. Send the link yourself." (without a visible link: "… Create a new one.") |
| Replace button               | "Create a new link"                                              | "Send a new invitation" (it emails and uses one of the 50)                                            |
| Above the link               | —                                                                | "If the email doesn’t arrive, copy this link and send it to them."                                    |
| `NewStudent.tsx` hint        | "This sends nothing. You create the invitation link next."       | "This sends nothing. You send the invitation next."                                                   |
| `StudentList.tsx` empty text | "… then create an invitation link to send."                      | "… then send them an invitation."                                                                     |

`sent` means Cloudflare accepted it, not that it reached the inbox, so never write "delivered" for it. `ResetPanel` stays unchanged.

**Order on screen:** status first, link below (D-01, D-02). Today the link is rendered above the status.

**Refresh.** The status does not refresh by itself: `createCached` reads on mount and after `history.refresh()`, and `createWatch` is lesson-specific (`Settling = Pick<Lesson, "id" | "state" | "changing">`). Right after sending it says `queued` until the page is reopened. Add a small poll in `InvitationPanel`: while the latest invitation is open and `queued`, call `history.reload()` about every 10 seconds, stop after about 3 minutes, clear the timer in the effect's cleanup. `reload()` keeps the shown answer, and the one-time link stays because it is held in a signal. `failed` appears only after all retries (about 81 minutes).

**Tests to change:** `apps/admin/tests/directory.dom.test.tsx` (lines 140-225: button names and `/couldn’t be delivered/`); `tests/identity/fixtures.ts:101` plus `copyLink(ines, "Create invitation link")` in `activation`, `access`, `lessons` and `orders` specs.

### Pattern 4: CPU limit (COST-03)

`Cloudflare.Worker` takes `limits?: WorkerLimits` (`{ cpuMs?, subrequests? }`), sent as `cpu_ms` in the upload metadata; `ViteProps` extends `WorkerProps` without omitting it; `limits` is part of the metadata hash, so adding it redeploys each Worker even with unchanged code [VERIFIED: infra/node_modules/@alchemy.run/cloudflare/src/Workers/Worker.ts:82-85, :853 `limits?: WorkerLimits;`; Website/Vite.ts:15-16 `Omit<WorkerProps<Bindings>, "vite" | "main" | "assets" | "rules">`; Workers/WorkerProvider.ts:1259 `limits: props.limits,`, :4072 `limits: news.limits,`].

**Value: `cpuMs: 200`.** Highest measurements: API P99 13-14 ms (21 ms on an older version), page rendering P90 22-36 ms. PBKDF2 with 20,000 rounds took 3.7 ms CPU per call on this server. 200 ms leaves about 5x over the slowest P90 and is 150x below the paid default of 30 s. An isolate has "some built-in flexibility" for rare overruns; over it the result is error 1102 / `exceededCpu` [CITED: developers.cloudflare.com/workers/platform/limits/]. The limit also covers the cron run, whose CPU time has not been measured; Phase 3 (TRIAL-05) measures it.

**Where:** export `LIMITS = { cpuMs: 200 } as const` in `infra/src/stage.ts` beside `OBSERVABILITY` (line 58), add it to `api` and both portals in `platformLayout` (they are spread into the resources), and add `limits: LIMITS` to `Cloudflare.Website.Vite("Web", …)` in `alchemy.run.ts:76`. Test in `infra/tests/identity.test.ts` like the observability test.

**Local dev:** no reference to `limits` in `LocalWorkerProvider` or the local runtime, so `alchemy dev` should ignore it [ASSUMED]. Identity tests run Miniflare directly and are unaffected.

**Workers Free:** the API rejects the upload: "CPU limits are not supported for the Free plan. … [code: 100328]" [CITED: github.com/chiku524/token-ledger/issues/241 — third party; Cloudflare's docs describe the setting only for Paid]. Hence the ordering rule above. Versions uploaded on Free keep the free limit until redeployed [CITED: developers.cloudflare.com/workers/platform/limits/]; this change redeploys all four staging Workers. Production gets it with the next manual production deploy (Phase 4). Alchemy's state-store Worker is not ours to configure.

### Pattern 5: Privacy text (MAIL-04)

Facts from the code: three kinds of mail (invitation, password reset, "sign in with Google" help); each has recipient, sender, subject and plain text; invitation and reset carry a one-time link; no name is in the text (`mail.ts` `invitationMessage`, `recoveryMessage`).

Add a section after "Booking Calls & Lessons" and renumber the following two:

> **Emails From Us** — We email you an invitation to your student account and, when you ask for it, a link to set a new password or help with signing in. Cloudflare sends these emails for us. It receives your email address and the content of the email, including the one-time link.

Do not claim anything about retention, location or tracking. "Last updated: December 2026" stays.

### Checkpoint: exact user steps (COST-01, COST-02)

Type `checkpoint:human-action`, `gate="blocking-human"` (the config runs with `auto_advance`). All in the academy's Cloudflare account.

1. **Workers Paid:** open `https://dash.cloudflare.com/?to=/:account/workers/plans` and buy Workers Paid ($5 a month) [CITED: developers.cloudflare.com/browser-run/pricing/ for the page; the purchase clicks are not documented].
2. **Spending limit with email** [CITED: developers.cloudflare.com/billing/manage/spend-management/cli/], on their own computer:
   ```sh
   npm install --global cf
   cf auth login          # add --no-browser on a remote machine
   cf billing spend-policies list
   cf billing spend-policies create \
     --name 'Workers $5 spending limit' \
     --product-id workers \
     --enabled true \
     --threshold-cents 500 \
     --action usage_block \
     --notification-email <your address>
   ```
   If `list` already shows a Workers limit (made in the dashboard), run `cf billing spend-policies get <POLICY_ID>` and then `update <POLICY_ID> --if-match <VERSION>` with all the options above; an update replaces the whole policy. A permission error means the login lacks **Account > Billing > Edit**; use an API token with that permission in `CLOUDFLARE_API_TOKEN` and do not store it in the repo. Check: **Billing > Spend Management > Workers** shows $5, On. Warnings come at 80% and 100%.
3. **Budget alert:** **Manage Account > Billing > Billable Usage > Create budget alert**; name it, threshold `1` USD, add the email recipient, **Save** [CITED: developers.cloudflare.com/billing/manage/budget-alerts/].
4. **Sending domain** (the domain of `MAIL_FROM`): **Compute > Email Service > Email Sending**; the domain is listed (else **Onboard Domain**). Recommended: open it, **Settings**, turn **Enable email preview** off [CITED: developers.cloudflare.com/email-service/configuration/domains/].
5. Reply "done". Only then is the CPU limit committed and pushed; check that the deploy run succeeds.

The spending limit is account-wide (staging can stop production), takes effect with a delay, and covers neither email nor D1; the daily cap and the budget alert cover those.

## Don't Hand-Roll

| Problem                | Don't Build                                  | Use Instead                  | Why                                     |
| ---------------------- | -------------------------------------------- | ---------------------------- | --------------------------------------- |
| Daily counter          | New table, migration or `COUNT(*)` on outbox | `countUp()` on `rate_limits` | Already atomic, expiring and cleaned up |
| Midnight in a timezone | Offset arithmetic                            | `dayAt` + `startOfNextDay`   | Handles clock changes                   |
| CPU guard              | Timers in request code                       | `limits.cpuMs`               | Only the runtime can stop CPU work      |
| Staging redirect       | A second check near the binding              | `recipient()`                | One place, already enforced             |

## Common Pitfalls

1. **CPU limit reaching `main` before Workers Paid.** The staging deploy fails. Keep it in the last plan behind the blocking checkpoint.
2. **Raising `ROUNDS` because CPU is now cheap.** `verifyPassword` rejects any other round count (`rounds !== String(ROUNDS)` [VERIFIED: apps/api/src/passwords.ts:52]; `const ROUNDS = 20_000;` :10), so every stored password would stop working. Only update the comment.
3. **Check-then-send instead of reserve.** Reading the count and then sending lets two runs pass 50.
4. **Using `retryMail` for waiting mail.** It increments `retries` and ends in `failed`. Use a release that only clears the lease.
5. **Reservation error handling.** "No slot" is a normal branch, not a thrown error, or it lands in the retry path.
6. **Privacy page and CSP.** The page is prerendered; static text only.
7. **Stale comments and docs.** Update `mail.ts` ("free plan's CPU limit" on `BATCH`), `passwords.ts`, the header comment of `alchemy.run.ts`, `infra/README.md` section 6 (Workers Paid, preview setting, cap, spend limit), and `docs/superpowers/identity-staging-checklist.md` (the two "10 ms" items and "create an invitation link"; mail is now decided).

## Code Examples

Proposed, not existing code. `apps/api/src/limits.ts`:

```ts
const MAILS_A_DAY = 50;
const MAIL_DAY = "mail:day";

// One slot per attempt to send. False once the day is used up.
export async function takeMail(db: Db, now: number, until: number): Promise<boolean> {
  const taken = await countUp(db, MAIL_DAY, now, until - now, MAILS_A_DAY)
    .returning({ count: rateLimits.count })
    .get();
  return taken !== undefined;
}

export const fillMailDay = (db: Db, until: number) =>
  db
    .insert(rateLimits)
    .values({ key: MAIL_DAY, count: MAILS_A_DAY, expiresAt: until })
    .onConflictDoUpdate({ target: rateLimits.key, set: { count: MAILS_A_DAY, expiresAt: until } });

export async function mailUsedUp(db: Db, now: number): Promise<boolean> {
  const row = await db
    .select({ count: rateLimits.count })
    .from(rateLimits)
    .where(and(eq(rateLimits.key, MAIL_DAY), gt(rateLimits.expiresAt, now)))
    .get();
  return (row?.count ?? 0) >= MAILS_A_DAY;
}
```

`apps/api/src/mail.ts` (and `releaseMail` in `outbox.ts`, which sets only `leaseId` and `leaseUntil` to null for that id and lease):

```ts
const isDailyQuota = (error: unknown) =>
  error instanceof Error && "code" in error && error.code === "E_DAILY_LIMIT_EXCEEDED";

// in deliverDue: return 0 early if mailUsedUp(); after claiming, only if rows exist:
const { timezone } = await readSettings(env);
const until = startOfNextDay(dayAt(now, timezone), timezone);

// in deliver, inside the existing try, before sendWithTimeout:
if (!(await takeMail(db, env.now(), until))) {
  await releaseMail(db, delivery.id, lease).run();
  return false;
}

// first thing in the catch:
if (isDailyQuota(error)) {
  await db.batch([fillMailDay(db, until), releaseMail(db, delivery.id, lease)]);
  reportNow("Mail.retry", tagOf(error));
  return false;
}
```

## Assumptions Log

| #   | Claim                                                                                    | Section    | Risk if Wrong                                                    |
| --- | ---------------------------------------------------------------------------------------- | ---------- | ---------------------------------------------------------------- |
| A1  | `alchemy dev` ignores `limits` (no reference found; not run)                             | Pattern 4  | Local dev behaves differently; check once with `pnpm dev`        |
| A2  | 200 ms is enough for the cron run with calendar work (unmeasured)                        | Pattern 4  | Calendar jobs cut off; Phase 3 measures, raise if `exceededCpu`  |
| A3  | `cf auth login` gets Billing Edit permission                                             | Checkpoint | User needs an API token instead (fallback given)                 |
| A4  | The spending limit can only be created once Workers Paid is booked                       | Checkpoint | None; the order given works either way                           |
| A5  | Waiting until the next academy day suits Cloudflare's quota, whose reset time is unknown | Pattern 1  | One more refused attempt the next day, which pauses that day too |

## Open Questions (RESOLVED)

Resolved on 2026-12-27: question 1 by plan 02-03, task 1. Questions 2 and 3 by the checkpoint in plan 02-04, step 4. The CPU limit is 500 ms instead of 200 ms, because website pages reach 98 ms (P99) on staging.

1. **A stranger can use up the day's emails.** Recovery requests are limited to 10 per 10 minutes per source and per address (`limit(env.DB, "recovery:target", …)` in `authRoutes.ts:197-198`), with no daily limit. Someone who knows one student's address could trigger 50 reset mails in about an hour, and invitations would wait until tomorrow. Recommendation: also allow one address at most a few (for example 5) recovery requests a day, counted for every address so nothing is revealed. This goes beyond the requirements, so the planner should either include it as a small hardening task or record it as accepted.
2. **Email preview off?** Recommended, because otherwise anyone with dashboard access can read one-time links for about seven days. It also removes the easiest way to debug a message. It is optional in checkpoint step 4.
3. **Is the sending domain onboarded?** Staging deploys, so `MAIL_FROM` is set, but whether its domain is under Email Sending cannot be seen from the repo. Step 4 covers it.

## Environment Availability

| Dependency   | Required By                 | Available          | Version | Fallback                                                 |
| ------------ | --------------------------- | ------------------ | ------- | -------------------------------------------------------- |
| Node         | build, tests                | yes                | 24.12.0 | —                                                        |
| pnpm         | build, tests                | yes                | 12.29.0 | —                                                        |
| Workers Paid | COST-01/03, production mail | no (not booked)    | —       | Staging mail to a verified `MAIL_REDIRECT` works on Free |
| `cf` CLI     | COST-01                     | not on this server | —       | User runs it on their own machine                        |

**Blocking without fallback:** Workers Paid, for deploying the CPU limit and for production mail to students. Everything else can be built and tested first (D-06).

## Validation Architecture

### Test Framework

| Property   | Value                                                                                   |
| ---------- | --------------------------------------------------------------------------------------- |
| Framework  | Vitest 5 (API on SQLite in Node, `--mode workerd` for real D1), Playwright for identity |
| Config     | each workspace's own Vitest setup                                                       |
| Quick run  | `pnpm --filter @bubblychinese/api exec vitest run tests/schedule.test.ts`               |
| Full suite | `pnpm check && pnpm test:identity` (CI also runs `test:d1`)                             |

### Phase Requirements → Test Map

| Req           | Behavior                                                                    | Type        | Command (`pnpm --filter … exec vitest run …`)                      | Exists?                                    |
| ------------- | --------------------------------------------------------------------------- | ----------- | ------------------------------------------------------------------ | ------------------------------------------ |
| MAIL-01       | Invitation is mailed and its link activates                                 | integration | api `tests/activation.test.ts tests/enrollment.test.ts`            | yes                                        |
| MAIL-01       | "Send invitation", status texts, link below, poll                           | DOM         | admin `tests/directory.dom.test.tsx`                               | update                                     |
| MAIL-02       | Reset link is mailed and works once                                         | integration | api `tests/recovery.test.ts`                                       | yes (line 104)                             |
| MAIL-03       | Staging redirects every kind; nothing without an inbox                      | integration | api `tests/schedule.test.ts`                                       | partly (line 189, admin invite only) — add |
| MAIL-03       | Staging deploy stops without `MAIL_REDIRECT`                                | unit        | infra `tests/identity.test.ts`                                     | yes (line 140)                             |
| MAIL-04       | `/privacy` names Cloudflare as sender                                       | SSR         | web test on the rendered route                                     | add assertion                              |
| COST-03       | All Workers carry the limit                                                 | unit        | infra `tests/identity.test.ts`                                     | add                                        |
| COST-04       | 51st mail stays queued, 0 retries, sent next day                            | integration | api new `tests/mailLimit.test.ts`                                  | add                                        |
| COST-04       | Overlapping runs at 48 send exactly 2; timeouts and retries count           | integration | same                                                               | add                                        |
| COST-04       | Count survives `cleanUp` and student deletion; expired reset is `cancelled` | integration | same                                                               | add                                        |
| COST-04       | `E_DAILY_LIMIT_EXCEEDED` keeps the invitation queued and stops sending      | integration | same                                                               | add                                        |
| COST-04       | `today` reports the flag; notice on Today                                   | API and DOM | api `tests/adminLessons.test.ts`, admin `tests/today.dom.test.tsx` | add                                        |
| COST-01/02    | Limit and alert exist                                                       | manual      | user checkpoint                                                    | —                                          |
| MAIL-01/02/03 | Real mail arrives in the test inbox from staging                            | manual      | end-of-phase check                                                 | —                                          |

Seed the counter directly (`rate_limits`, key `mail:day`) instead of creating 50 mails. Existing tests that read `rate_limits` (`auth`, `guests`, `jobs`, `schedule`) should be run after the change.

The MAIL-03 gap test: `STAGE="staging"`, a fake `EMAIL` binding, `runSchedule(env, mailer(env))` for a student invitation and a reset request; every `to` equals the test inbox.

### Sampling Rate

- Per task: the affected test file(s).
- Per wave: `pnpm typecheck && pnpm lint` and the changed workspaces' tests.
- Phase gate: `pnpm check` and `pnpm test:identity` green (slow on this machine).

### Wave 0 Gaps

- `apps/api/tests/mailLimit.test.ts`. No framework or fixture changes; `fixture()`, `mailbox()` and `captureLogs()` suffice.

## Security Domain

ASVS level 1.

| ASVS Category         | Applies | Control                                                            |
| --------------------- | ------- | ------------------------------------------------------------------ |
| V2 Authentication     | yes     | Existing one-time tokens: digested, sealed in the outbox, expiring |
| V3 Session Management | no      | Unchanged                                                          |
| V4 Access Control     | yes     | `requireAdmin` in `today()`; no new endpoint                       |
| V5 Input Validation   | yes     | `effect/Schema` contracts; no new input                            |
| V6 Cryptography       | yes     | Unchanged (`seal`/`unseal`); no new crypto                         |

| Threat                                          | STRIDE                 | Mitigation                                                         |
| ----------------------------------------------- | ---------------------- | ------------------------------------------------------------------ |
| Mail to real people from staging                | Information disclosure | `recipient()` plus required `MAIL_REDIRECT`; add the test          |
| One-time links readable in Cloudflare's preview | Information disclosure | Turn Email preview off (Open Question 2)                           |
| Cap exhausted by repeated recovery requests     | Denial of service      | Per-address daily limit (Open Question 1)                          |
| Runaway request or cost                         | Denial of service      | `cpuMs`, daily cap, spend limit, budget alert                      |
| Addresses or links in logs                      | Information disclosure | `report()` with fixed names only; `code` is compared, never logged |

## Sources

### Primary (HIGH)

- Repository files read this session: `apps/api/src/{mail,outbox,recovery,invitations,limits,report,index,worker,settings,academyTime,removal,passwords,adminLessons,authRoutes}.ts`, `schema/academy.ts`, admin `InvitationPanel.tsx`, `Today.tsx`, `infra/src/{identity,alchemy.run,stage}.ts`, `privacy.tsx`
- Installed `@alchemy.run/cloudflare@2.0.0-beta.88` source

### Secondary (MEDIUM, official Cloudflare docs)

- https://developers.cloudflare.com/email-service/api/send-emails/workers-api/
- https://developers.cloudflare.com/email-service/observability/logs/ and https://developers.cloudflare.com/email-service/configuration/domains/
- https://developers.cloudflare.com/changelog/post/2026-07-17-email-message-preview/
- https://developers.cloudflare.com/billing/manage/spend-management/ and https://developers.cloudflare.com/billing/manage/spend-management/cli/
- https://developers.cloudflare.com/billing/manage/budget-alerts/
- https://developers.cloudflare.com/workers/platform/limits/
- https://developers.cloudflare.com/cf/get-started/

### Tertiary (LOW)

- https://github.com/chiku524/token-ledger/issues/241 (error 100328 on Free)

## Metadata

**Confidence:** Standard stack HIGH (nothing new). Architecture HIGH (existing patterns). Cloudflare account steps and Free-plan rejection MEDIUM.

**Research date:** 2026-12-27
**Valid until:** 2027-01-26; recheck Cloudflare dashboard paths if the checkpoint happens later.
