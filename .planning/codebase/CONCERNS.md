---
last_mapped_commit: 1f9f815b3ba325a60e979f20dbfda993138d0b84
last_mapped_at: 2026-12-26
---

# Codebase Concerns

**Analysis Date:** 2026-12-26

Scope: full repository at `refactor/default-stack-alignment`. Every item below cites a file and line that was read. Standing decisions (Workers Free plan with its 10 ms CPU limit, no feature toggles, one administrator, no online payment) are not listed as debt. Where a standing decision creates an unresolved gap, that gap is listed.

No confirmed functional bug was found by reading the code. The items below are risks, unverified runtime limits, unresolved decisions and maintenance debt.

## Tech Debt

**Hand-written migrations and a manual name map:**

- Issue: `apps/api/migrations/20261225053529_removal/migration.sql` and `apps/api/migrations/20261225133100_unused/migration.sql` are hand-written SQL. The `unused` migration says so in its own header ("Written by hand. Other tables refer to contacts and students, so both are created anew under their own names."). The removal migration adds `credit_entries_stay`, a `BEFORE DELETE` trigger, which exists only in SQL. A grep of `apps/api/src/schema/` finds no trigger definition. The trigger appears only in tests (`apps/api/tests/lessons.schema.test.ts:341`, `apps/api/tests/payments.test.ts:214`).
- Files: `apps/api/migrations/20261225053529_removal/migration.sql`, `apps/api/migrations/20261225133100_unused/migration.sql`, `apps/api/drizzle.config.ts`, `infra/src/migrations.ts:9-15`
- Impact: A schema-driven `drizzle-kit generate` run does not know these triggers or the rebuilt tables. The next generated migration may silently drop or contradict them. The deployed file names are also hard-coded in a `Map` (`infra/src/migrations.ts:9-15`). Renaming a migration directory breaks the mapping to names already recorded on deployed databases.
- Fix approach: Keep triggers and rebuilt table definitions in a schema-visible place, or add a test that diffs the generated schema against the migration history. Keep the `deployed` map and add a test that every migration directory is listed there.

**Lint suppressions and disabled size rule:**

- Issue: 85 `oxlint-disable` directives exist across `apps/`, `packages/`, `infra/` and `tests/`. 83 of them disable `no-await-in-loop`. The root config turns `eslint/max-lines` and `eslint/max-lines-per-function` off (`.oxlintrc.json:25-26`).
- Files: `apps/api/src/calendar/writes.ts:92,104,107,321`, `apps/api/tests/connection.test.ts:376-562`, `apps/api/tests/guests.test.ts:659-694`, `packages/site-api/src/body.ts:36,41`, `.oxlintrc.json:25-26`
- Impact: Most suppressions are justified in-line, and the rule is kept on purpose for sequential work. The volume means a real new loop with `await` can be waved through by copying a suppression. The disabled size rule lets the largest modules grow unchecked (see Fragile Areas).
- Fix approach: Prefer `Promise.all` or an explicit sequencing helper where order does not matter. Keep the reason comments. Review the next-line directives in test files for a shared helper.

**Open `@ts-expect-error` suppressions in an admin test:**

- Issue: `apps/admin/tests/request.test.ts` contains ten `@ts-expect-error` directives (lines 72, 76, 174, 176, 178, 180, 182, 184, 186, 188). The active plan calls for replacing them with type-level non-assignability checks (`docs/superpowers/plans/2026-12-25-default-stack-alignment.md`, the task around line 247). The file is still in its old state.
- Files: `apps/admin/tests/request.test.ts:72-188`
- Impact: Type regressions in the request contract would be caught only if the suppressed line stops erroring. The suppressions are not tied to a named reason beyond the comment.
- Fix approach: Execute the plan task. Keep one reason per necessary suppression, as the plan says.

**Oversized modules:**

- Issue: Several modules exceed 500 lines and combine multiple responsibilities. Line counts from `wc -l`:
  - `packages/ui/src/portal/series.ts` (671), state of the weekly planner
  - `apps/admin/src/components/BookForStudent.tsx` (741)
  - `apps/web/src/components/ManageBooking.tsx` (671)
  - `apps/api/src/http.ts` (659)
  - `packages/ui/src/components/TimePicker.tsx` (606)
  - `apps/api/src/calendar/writes.ts` (604)
  - `apps/api/src/lessons.ts` (544)
  - `apps/members/src/components/BookLesson.tsx` (534)
  - `apps/api/src/calendar/watch.ts` (509)
  - `apps/api/src/packages.ts` (507)
- Files: as listed
- Impact: High change cost and review cost for the scheduling and calendar paths. `SeriesPlanner.tsx` is shared between the portals, so a change there affects both.
- Fix approach: Split by responsibility when touching each file, not as a separate refactor. For `SeriesPlanner.tsx`, separate the pure date logic from the view.

**Duplicated messaging logic across portals:**

- Issue: `apps/members/src/components/changeText.ts` (55 lines) and `apps/admin/src/components/changeText.ts` (63 lines) build the same kind of after-change text from parallel structures. The admin version adds a `moneyText` function that the member version has no equivalent for.
- Files: `apps/members/src/components/changeText.ts`, `apps/admin/src/components/changeText.ts:6-20`
- Impact: Wording and outcome rules can diverge between the two portals without a failing test.
- Fix approach: Move the shared outcome-to-text mapping into `packages/ui/src/portal` and keep only the role-specific extras in each portal.

**Clock injection bypassed in one write path:**

- Issue: The runtime environment carries an injectable clock (`now: Date.now` at `apps/api/src/index.ts:88`). `apps/api/src/batch.ts:31` calls `Date.now()` directly when it records an operation.
- Files: `apps/api/src/batch.ts:31`, `apps/api/src/index.ts:88`
- Impact: Tests that fix `env.now()` cannot control the recorded operation time. Low severity, but it makes timing tests less deterministic.
- Fix approach: Pass `env.now()` into `commitOnce` through the operation or the call.

## Known Bugs

No confirmed bug was found by reading. The following are behaviours to keep in mind rather than defects.

**Student mail cannot reach arbitrary addresses on the Free plan:**

- Symptoms: Invitation and reset mail is queued but cannot reach students unless their address is a verified destination on the Cloudflare account.
- Files: `infra/README.md:103`, `infra/src/identity.ts:83-89`, `apps/api/src/mail.ts:83-89`, `docs/superpowers/identity-staging-checklist.md:39`
- Trigger: Any production invitation or reset for a student whose address is not verified on the account.
- Workaround: None in code. The README states "Writing to students needs Workers Paid", which conflicts with the standing decision to stay on Workers Free. The staging checklist still reads "Mail: decide how it is sent, then receive one real invitation and one real reset email", which is unchecked.

**Calendar changes are detected by polling:**

- Symptoms: Changes made in Google Calendar are noticed on the next watch run, not on arrival.
- Files: `apps/api/src/calendar/watch.ts:19` (`WATCH_INTERVAL_MS = 15 * MINUTE`), `apps/api/src/calendar/watch.ts:20` (`MAX_WATCH_PAGES = 2`), `apps/api/src/calendar/watch.ts:23` (`WATCH_REQUEST_BUDGET = 8`), `apps/api/src/calendar/watch.ts:506`
- Trigger: A Google change after the last check, or a calendar whose changed events span more than two pages of a single run. Pagination resumes in a later run through the stored page token.
- Workaround: None needed for correctness, but changes can be up to about 15 minutes late.

## Security Considerations

**Content-Security-Policy allows inline styles and any HTTPS image:**

- Risk: Inline styles and any HTTPS image source are allowed on every HTML response from the website Worker. The header sets `style-src 'self' 'unsafe-inline'` and `img-src 'self' data: https:`. The CSP summary in `AGENTS.md` does not mention these two directives.
- Files: `apps/web/src/server/http.ts:197-198`
- Current mitigation: Scripts are nonce-restricted (`apps/web/src/server/http.ts:193`), `frame-src` is limited to YouTube (`:201`), `object-src 'none'`, `base-uri 'none'` and `frame-ancestors 'none'` are set.
- Recommendations: Confirm whether `'unsafe-inline'` styles are needed by the Solid SSR output. If yes, record the reason next to the directive. If no, remove it. Add both directives to the CSP summary in `AGENTS.md`. The finished-page policy at `apps/web/prerender.ts` derives from the same list.

**Flood guard fails open:**

- Risk: If the request-limit binding throws, the request is allowed through.
- Files: `apps/api/src/limits.ts:153-166` (`catch` returns `false` after `reportNow("RequestLimit.check", ...)`)
- Current mitigation: The failure is reported. The exact per-person limits in D1 still apply to sign-in and guest routes (`apps/api/src/limits.ts:129-132`).
- Recommendations: Decide explicitly that fail-open is intended for the flood guard only, and say so in a comment at the call site. Add a test that asserts the reported failure.

**Hard-coded sitemap and lastmod:**

- Risk: The sitemap is maintained by hand. A new indexed page is missing from search results until someone edits the list.
- Files: `apps/web/src/server/http.ts:5-6` (`SITEMAP_PATHS`, `SITEMAP_LASTMOD = "2026-12-09"`), `apps/web/prerender.ts:8` (a second list, `PAGES`)
- Current mitigation: `AGENTS.md` documents the manual update requirement.
- Recommendations: Derive the sitemap from one shared list that also feeds the prerender step, and compute `lastmod` from the build.

## Performance Bottlenecks

**Scheduled run on a CPU budget that is not yet measured:**

- Problem: The API Worker runs a scheduled handler every minute (`infra/src/identity.ts:117`, `crons: ["* * * * *"]`). Each run executes six steps in sequence: bootstrap, recoveries, mail, clean-up, calendar watch and calendar jobs (`apps/api/src/index.ts:60-83`).
- Files: `apps/api/src/index.ts:60-83`, `infra/src/identity.ts:117`, `apps/api/src/mail.ts:41-42` (`BATCH = 5`), `apps/api/src/calendar/jobs.ts:40-42` (`JOB_REQUESTS = 40`, with the comment "The free plan allows 50 per run")
- Cause: One scheduled invocation is shared by all steps. The 10 ms CPU limit of Workers Free applies per invocation. Each step catches its own defects and continues (`apps/api/src/index.ts:76-81`), so a slow step can consume the budget of later steps without failing them.
- Improvement path: Measure CPU per step in the Cloudflare dashboard, as the staging checklist asks, and record the numbers. The checklist items are unchecked at `docs/superpowers/identity-staging-checklist.md:37-38` (sign-in CPU) and `:64-66` (24-date planning CPU).

**Cold start depends on warm-up at module load:**

- Problem: Route and sign-in setup takes about 25 ms, which the code comment states exceeds the 10 ms limit for the first request of a new instance.
- Files: `apps/api/src/worker.ts:5-10`
- Cause: Startup work is done at module evaluation to move it out of requests. The comment says startup has a separate one-second limit.
- Improvement path: Confirm in the dashboard that no first-request CPU errors appear after deployment. Record the result in the staging checklist.

**Calendar work is bounded by a fixed request budget shared with removal:**

- Problem: Account removal refuses to run when the event count exceeds the job request budget.
- Files: `apps/api/src/removal.ts:6` (imports `JOB_REQUESTS`), `apps/api/src/removal.ts:97` (`events.length > JOB_REQUESTS` throws `Conflict`)
- Cause: Removal and scheduled jobs share one constant, so changing the job budget silently changes the removal limit.
- Improvement path: Give removal its own named limit, or document the coupling beside both constants.

## Fragile Areas

**Calendar and scheduling core:**

- Files: `apps/api/src/calendar/writes.ts` (604 lines), `apps/api/src/calendar/jobs.ts` (492), `apps/api/src/seriesChanges.ts` (489), `apps/api/src/series.ts` (305)
- Why fragile: Sequences of Google writes are interleaved with database writes, with leases (`LEASE_MS` and `LAND_MS` in `apps/api/src/calendar/jobs.ts:36-38`) and retry tables. The code comment at `apps/api/src/calendar/jobs.ts:35` notes that a write that is not answered can still arrive later.
- Safe modification: Change one job step at a time and run `apps/api/tests/jobs.test.ts`, `apps/api/tests/watch.test.ts` and `apps/api/tests/seriesChanges.test.ts` together. Do not change lease constants without re-reading the retry logic.
- Test coverage: Covered by direct tests in `apps/api/tests/`. The exhaustive weekly rule sweep (`apps/api/tests/weekly.exhaustive.test.ts`) is excluded from the fast path by design.

**Shared portal planner:**

- Files: `packages/ui/src/portal/series.ts` (state), `packages/ui/src/portal/SeriesParts.tsx` (shared parts), `apps/admin/src/components/SeriesPlanner.tsx` (full planner), `apps/members/src/components/WeeklyForm.tsx`, `apps/admin/src/components/RestChangeForm.tsx`, `apps/admin/src/components/BookForStudent.tsx`
- Why fragile: One planner is reused by two portals with different permissions. The size rule is disabled (`.oxlintrc.json:25`).
- Safe modification: Make changes in `packages/ui/src/portal` and run the DOM tests in both `apps/members/tests/series.dom.test.tsx` and `apps/admin/tests/series.dom.test.tsx`.

**Token-bearing hash route:**

- Files: `apps/web/src/components/ManageBooking.tsx:635-663`, `apps/web/src/lib/visits.ts:14`
- Why fragile: The booking token lives in `window.location.hash`. Its handling depends on a `hashchange` listener and an `isAnchor` heuristic (`apps/web/src/components/ManageBooking.tsx:637`, which treats any hash containing a dot as not a token).
- Safe modification: Keep the token out of every request URL and log, as `AGENTS.md` requires. Test a reload and an anchor link together.

**Migration history and triggers:**

- Files: see Tech Debt above.
- Why fragile: Deployed databases depend on exact file names and bytes. Triggers exist only in SQL.
- Safe modification: Never edit a migration that has run on staging or production. Add a new file. Run `apps/api/tests/migrationHistory.test.ts` and `apps/api/tests/database.test.ts`.

## Scaling Limits

**Calendar polling and job budget:**

- Current capacity: 8 watch requests per run (`apps/api/src/calendar/watch.ts:23`), 2 pages of change results per run (`:20`), 40 job requests per run (`apps/api/src/calendar/jobs.ts:42`), mail batches of 5 (`apps/api/src/mail.ts:42`), one run per minute (`infra/src/identity.ts:117`).
- Limit: Mail throughput is about 5 messages per minute, and calendar throughput is bounded by the per-run request budgets. A burst of invitations or a large calendar change takes several runs.
- Scaling path: Measure real queue depth in D1 (`outbox` table) before raising any constant. Each constant is tied to the CPU limit, so raise them only after the CPU measurements above.

**Rate-limit and clean-up tables grow with traffic:**

- Current capacity: One row per key, per window, in `rate_limits` (`apps/api/src/schema/academy.ts:150-153`). Expired rows are removed every minute (`apps/api/src/mail.ts:215`).
- Limit: Each minute's clean-up deletes expired rows in one batch with other deletes (`apps/api/src/mail.ts:211-220`). A large backlog would lengthen that batch.
- Scaling path: Indexes exist on the expiry columns (`apps/api/src/schema/academy.ts:153`, `apps/api/src/schema/auth.ts:65`, `:121`). No action is needed until measured.

## Dependencies at Risk

**Pre-release major versions:**

- Risk: `AGENTS.md` pins pre-release and next-generation packages on purpose: Solid 2.0, Effect v4, TanStack Router v2 RC, Alchemy v2 beta, Vite 8, Vitest 5, TypeScript 7. The root `prepare` script patches the TypeScript compiler (`package.json`, `effect-tsgo patch`).
- Impact: Breaking changes between pre-release versions can stop builds without a code change in this repository.
- Migration plan: Pin exact versions in the lockfile, which CI already enforces with `pnpm install --frozen-lockfile` (`.github/workflows/ci.yml`). Review each upgrade against the plan's verification steps.

**Email service on the Free plan:**

- Risk: Cloudflare Email Service restricts sending on the Free plan (see Known Bugs).
- Impact: Student mail does not arrive.
- Migration plan: Decide with the product owner whether to pay for Workers, or to use a different provider behind the existing `Mail` binding (`apps/api/src/mail.ts:26-33`, a single `send` method, so a provider change is contained).

**Google Calendar consent mode:**

- Risk: Refresh tokens expire after 7 days if the Google Cloud project stays in "Testing" publishing status.
- Files: `docs/superpowers/identity-staging-checklist.md:44`, `apps/api/src/calendar/google.ts:133-136` (an `invalid_grant` is treated as "disconnected")
- Impact: The connection silently needs to be re-established by Ines.
- Migration plan: Publish the calendar OAuth project as "In production", as the checklist says, before the first production deployment.

## Missing Critical Features

**Student mail delivery on production:**

- Problem: Invitations and password resets cannot be sent to arbitrary student addresses on the Free plan. The staging checklist item to choose a sending method is open (`docs/superpowers/identity-staging-checklist.md:39`).
- Blocks: Activating new students and reset links for real people in production. Ines can still copy invitation links from the admin portal, which the admin copy in `AGENTS.md` describes as a feature, so this is a delivery gap rather than a total block.

**Verified CPU behaviour under production load:**

- Problem: The Workers Free CPU limit is the constraint behind several constants, but no measured CPU figures are recorded. Both CPU checks in the staging checklist are unchecked (`docs/superpowers/identity-staging-checklist.md:37-38`, `:64-66`).
- Blocks: Confidence that the sign-in, planning and scheduled paths stay under 10 ms. Without it, the constants in Performance Bottlenecks are estimates.

## Test Coverage Gaps

**Browser and identity journeys depend on a built Worker:**

- What's not tested: Account journeys run only after `pnpm build`, against built Workers, through Playwright (`tests/identity/`). They are not part of the fast local gate.
- Files: `tests/identity/*.spec.ts`, `tests/identity/fixtures.ts`
- Risk: Regressions in portal journeys can reach `main` if the identity job is skipped locally. CI does run it (`.github/workflows/ci.yml`).
- Priority: Medium

**Platform-specific D1 behaviour:**

- What's not tested: The fast suite runs on SQLite in Node. The D1 behaviour inside workerd is covered only by `pnpm --filter @bubblychinese/api test:d1`, which is slow and separate.
- Files: `apps/api/tests/localD1.ts`, `apps/api/tests/worker.test.ts`
- Risk: Differences between SQLite-in-Node and D1 for trigger and constraint behaviour (the hand-written triggers above) could appear only in the D1 run.
- Priority: Medium

**Exhaustive scheduling sweep is outside the default run:**

- What's not tested: `apps/api/tests/weekly.exhaustive.test.ts` (10,752 comparisons, per the active plan) is excluded from the unit and workerd modes.
- Files: `apps/api/tests/weekly.exhaustive.test.ts`, `docs/superpowers/plans/2026-12-25-default-stack-alignment.md` (task around line 46)
- Risk: A scheduling regression that only the sweep detects is caught only when it is run explicitly, as CI does through the full `pnpm test`.
- Priority: Low

**Time-dependent test coverage:**

- What's not tested: The most recent commit on the branch, `1f9f815 Keep a weekday test from failing every Saturday`, indicates that a test depended on the day of the week. Other tests that build dates from the current clock were not inspected exhaustively.
- Files: git history, commit `1f9f815`
- Risk: Tests that read the current date can fail on particular days. The fixed clock in `env.now()` (`apps/api/src/index.ts:88`) is the intended control point.
- Priority: Low

---

_Concerns audit: 2026-12-26_
