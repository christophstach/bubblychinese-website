# Strict default-stack alignment implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Keep development fast while restoring strict end-to-end types, operational visibility and default-stack compliance across Bubbly Chinese.

**Architecture:** Follow the complete business operation from contract to D1, moving one atomic batch and its producers together. Introduce the typed protocol beside the old one, then remove the old one after its final caller moves. Use one ordered plan because the new test selection, batch protocol, schemas and final enforcement are shared dependencies.

**Tech Stack:** Node 24, pnpm 12.29.0, TypeScript 7 with Effect TSGo, Solid 2, TanStack Solid Router 2, Vite 8, Effect v4, Drizzle v1, Better Auth, D1, Alchemy v2, Vitest 5 and Playwright.

**Spec:** [Approved design](../specs/2026-12-25-default-stack-alignment-design.md). Read it alongside the current default-stack skill and AGENTS.md.

**Order:** Tasks 1 to 5, 17, 6 to 9, 18, 10 to 16. Tasks 17 and 18 and the amended tasks 7, 12, 14 and 15 follow the skill revision of 25 December 2026, 16:22. The owner approved them that day.

## Global Constraints

- Work on `refactor/default-stack-alignment` from the 274c3a1 application baseline. Use the global Git identity and path-scoped commits. No push, merge, dispatch, deployment, destroy or changes to remote settings.
- Preserve one administrator, English text, prices, URLs, design, accessibility, offline payments, time zones, old sessions, credentials, token formats, database contents, resource names and all five SQL migration identities.
- Keep secrets and D1 on the private Worker. No private browser storage, user data in SSR shells, raw request URLs in logs or booking fragments in requests. No feature flags, dual writes, permanent compatibility layer or broader dependency refresh.
- Follow project Solid and Effect conventions. Generate route trees and contract answer files through their existing tools. Keep existing CSS, CSP, lint severity, generated exclusions and CI gates.
- Run commands from the root. Use `pnpm --filter @bubblychinese/api exec vitest run` followed by the named test paths relative to apps/api. For D1 repeat the persistence subset with `--mode workerd`. Brace lists below denote paths, not quoted shell arguments.
- Each task begins with the named behavior checks. Reuse an existing passing assertion for unchanged behavior. For a gap, add the indicated failing assertion first, run the focused command, confirm the expected failure, then implement and rerun. Keep only distinct regressions. For config changes the failing discovery, build or audit command is the test.
- Each task ends with its focused tests and `pnpm typecheck` passing. Review and commit only the listed changes with the indicated message using `git add -- <paths>` and `git commit -m "<message>" -- <paths>`. Include necessary fixture and import updates with their callers.
- At each phase boundary run `pnpm check`, `pnpm --filter @bubblychinese/api test:d1` and `pnpm test:identity` against those builds. Require successful exits, review skipped tests and record results. Use focused checks between boundaries. A failure stays open until resolved.

## Review Focus

1. A filename change could remove a suite from CI. Compare discovered test identities including the exhaustive weekly sweep (task 1).
2. Existing migration records must prevent replay even if Kit changes its directory format (task 2).
3. Two writers racing on a key must never grant two packages or leave an audit row on rollback (tasks 3 and 8).
4. A 204 with several cookies must survive forwarding, while a malformed Google reply must never become a navigation target (tasks 4–5).
5. A leased job with bad persisted progress or a lost provider reply must never trigger a second booking (tasks 10–11).

---

## Phase 1 — Fast development feedback

### Task 1 — Make test selection explicit

**Files:** Root package.json, participating workspace package.json scripts, AGENTS.md, apps/api/vite.config.ts, apps/api/src/weekly.ts, apps/api/tests/{academyTime,availability,weekly,limits}.test.ts, apps/members/tests/time.test.ts, apps/web/tests/http.test.ts and new apps/api/tests/weekly.exhaustive.test.ts. Inspect other workspace tests for pure Node suites before renaming. Keep imports in the same directories. Use apps/api/tests/source.unit.test.ts for the extracted sourceOf cases.

**Interfaces:** Root `pnpm test:unit` runs only `*.unit.test.ts` in Node. Existing workspace `test` scripts still discover all `*.test.ts` and `*.test.tsx` including the new suffixes. No additional testing framework.

- [ ] Use Node 24 (available under ~/.nvm/versions/node/v24.12.0/bin here), check pnpm version and `pnpm install --frozen-lockfile`. Verify `pnpm exec tsc --version` includes +effect-tsgo. Prepare Chromium with the AGENTS.md command. Capture the three baseline gate results, workspace test names, current per-file findings from the skill lint config and git status before changes.
- [ ] Confirm `pnpm test:unit` is missing. Inventory files via `git ls-files "*/tests/*.test.ts" "*/tests/*.test.tsx"` and compare against workspace Vitest discovery. Measure three fresh process runs of `pnpm --filter @bubblychinese/api exec vitest run tests/academyTime.test.ts tests/weekly.test.ts tests/availability.test.ts` and its 40-case selection using `-t '^(?!dates in )'`. Time a watch rerun separately. Record full `pnpm test` duration, imports, setup and slowest files under the same environment.
- [ ] Move only shownAt and its 14-zone parameterized suite to weekly.exhaustive.test.ts. Share the local rule factory via apps/api/tests/weeklyRule.ts. Retain all 10,752 comparisons. Keep the four short recurrence tests with the other 36 scheduling cases. Separate sourceOf tests from database fixtures in limits.test.ts. Classify other small deterministic Node cases by actual imports. Keep browser, database, build, filesystem and server setup outside the unit group.
- [ ] Rename selected files to the unit suffix. Add workspace `test:unit` scripts running `vitest run .unit.test.ts` in participating packages and root `pnpm -r --if-present test:unit`. Keep normal project discovery unchanged. In API workerd mode exclude only proven pure unit and exhaustive files in addition to Vitest defaults. Keep all persistence and Worker checks. Profile the weekly.ts import of MAX_SERIES and use @bubblychinese/contracts/booking if the barrel loads unrelated services.
- [ ] Compare pre/post discovery by workspace and test name, accounting for moved suites. Require `unit ⊆ full`, `exhaustive ⊆ full`, zero exhaustive tests in unit, and unchanged D1 coverage. Check `pnpm test:unit`, `pnpm --filter @bubblychinese/api exec vitest run weekly.exhaustive.test.ts` and the full gates. Document selection and watch commands. Record comparable medians and distinguish work moved from work eliminated. No timing assertions in CI.
- [ ] Commit “Separate fast Node feedback from exhaustive scheduling checks”.

## Phase 2 — Stable storage and atomic writes

### Task 2 — Verify the v1 upgrade against an existing database

**Files:** apps/api/{package.json,drizzle.config.ts,src/db.ts,src/schema/{academy,auth,orders,lessons}.ts,src/auth.ts,tests/{migrate,database.test,emptyDatabase,localD1}.ts}, infra/src/migrations.ts, tests/identity/academy.ts, pnpm-lock.yaml. Add apps/api/tests/migrationHistory.test.ts.

**Interfaces:** Preserve `openDb(binding: D1Database)` and export `type Db = ReturnType<typeof openDb>`. Keep `copyMigrations(target: string): string` and `migrationStatements(from?: number, to?: number): Promise<string[]>` consuming one ordered SQL inventory.

- [ ] Capture SHA-256 digests and paths of all five baseline SQL files with `sha256sum apps/api/migrations/*.sql`. In the new test “existing migration history has no pending SQL”, compare sorted names and bytes with the Alchemy copy and assert `expect(await migrationStatements(5)).toEqual([])`. Use a temporary local directory. Check deployment identity with a local applied-name ledger as well as the positional reader, asserting `expect(copiedNames.filter(name => !applied.has(name))).toEqual([])` for all five baseline names. Populate a local pre-upgrade database with a signed-in test user, a payment and a pending job. Record their values without logging credentials. Run tests/migrationHistory.test.ts and tests/database.test.ts.
- [ ] Verify supported v1 versions and peer ranges against the actual registry and adapter before pinning compatible ORM and Kit versions together. Change only related lock entries. Preserve table definitions, timestamp units, indexes, defaults and serialized values. Use drizzle-orm/effect-schema for persisted record validation. Keep Better Auth's D1 adapter and per-instance configuration.
- [ ] Run Kit conversion and generation first on a disposable copy. Require no schema changes. If metadata must change, keep one SQL source and map converted paths to the exact original external names and order for both readers. Commit only required generated metadata. Block destructive or duplicate SQL. Check byte digests, clean install, and a schema diff against the prior database.
- [ ] Exercise the old populated database through the new driver with no replay, checking user session, payment fields and job readability. Exercise a fresh database via tests/{migrationHistory,database,auth,lessons.schema}.test.ts under Node and workerd. Run `pnpm install --frozen-lockfile` and verify the identity fixture still calls the same migrate function.
- [ ] Commit “Upgrade Drizzle while preserving deployed D1 history”.

### Task 3 — Introduce one typed batch protocol

**Files:** apps/api/src/{db,operations,schema/academy}.ts, new apps/api/src/batch.ts, apps/api/tests/database.test.ts.

**Interfaces:** In batch.ts export `type Write = Parameters<Db["batch"]>[0][number]` using the pinned driver's batch element type. Export and share Operation and Change metadata from operations.ts. Define `type TypedChange = Omit<Change, "writes" | "cleanup"> & { writes: Write[]; cleanup?: Write[] }`. Export `commitOnce(db: Db, op: Operation, writes: Write[], result: string, cleanup?: Write[]): Promise<string>` and `commitChange(db: Db, change: TypedChange): Promise<string>`. Keep the old exports available only to callers awaiting migration. Export operationOf from operations.ts so both paths share a single fingerprint implementation.

- [ ] Parameterize “a failed precondition rolls back the batch” and “repeat operations return the first result” over both implementations on separate fixtures. Add “a losing write records no audit” with `expect(await orm.select().from(audit)).toEqual([])` and the same assertion for operations and writeGuard after a missing required row. For two concurrent identical submissions expect one result value and one audit row. Changed fingerprint must yield Conflict. A missing cleanup row must succeed. Run tests/database.test.ts before switching callers.
- [ ] Use builder queries for firstResult and insertion. Preserve JSON fingerprint order and actor/action/target/key. Submit one nonempty Drizzle batch starting with the operation insert, each required write immediately followed by a writeGuard insert using SQLite changes(), audit paired with the same guard, guard deletion, then optional cleanup. No intervening queries. On error reread the operation for replay before mapping a constraint failure. Retain replaySafe's pre-validation and post-race checks.
- [ ] Verify tests/database.test.ts in both modes. Keep bound values within the local 100-variable limit. Check SQL fragments reference schema columns and computed values have a decoder. Never convert statements by compiling and preparing raw SQL.
- [ ] Commit “Add a typed D1 batch path with replay and rollback parity”.

## Phase 3 — Contracts and sign-in

### Task 4 — Generate checked browser calls

**Files:** packages/contracts/src/{accounts,api,index,routes,shape,errors}.ts, new packages/contracts/src/auth.ts, apps/api/{src/{authRoutes,http,index},tests/{answers.test,contract.test}}.ts, packages/portal-ui/src/{client,cached,session}.ts, apps/admin/tests/{request.test.ts,cached.dom.test.tsx} and generated answers.

**Interfaces:** Export AuthGroup with the eleven endpoints in the spec. Derive Route, RouteInput and RouteOutput from HttpApi. Keep callback metadata for GET /api/auth/callback/google and GET /api/v1/admin/calendar/callback in a separate typed navigation inventory. Preserve `createRequest(answers)(route, input): Promise<Result<RouteOutput<R>>>` with route-specific generated decoders. Use `(value: unknown) => value is RouteOutput<R>` backed by generated field checks. Preserve the client-facing true result for successful void auth calls.

- [ ] In answers.test.ts compare sorted auth keys to the eleven exact method/path pairs from the spec and compare the server allowlist to contracts plus callbacks. In request.test.ts add “invalid auth payloads stay local” with `expect(sent).not.toHaveBeenCalled()` and “a foreign Google URL is refused” with `expect(result).toEqual(failed("TemporaryFailure"))`. Reuse the existing malformed reply and warning tests. Run tests/{answers,contract}.test.ts and `pnpm --filter @bubblychinese/admin exec vitest run request.test`.
- [ ] Reuse existing accounts schemas. Describe optional name, no-content success, Google URL, method booleans, failure statuses and callback query/redirect headers. Bind auth handlers to their declared methods and paths, preserving per-cookie forwarding, no-store, status-only failures, public-site denial and the narrow Better Auth allowlist. Keep callback navigation outside JSON fetch.
- [ ] Extend the generator and shape validation for optional fields, void, params, query, bodies, warnings and errors. Reject unsupported shapes during generation. Preserve server-side Effect decoding, URL encoding, key headers and abort signals. Replace the client cast and manual auth send/call paths. Invalidate cached private data on session changes, preserving keyless lookup behavior. Keep only the relevant generated code per site.
- [ ] Run `pnpm --filter @bubblychinese/api exec vitest run tests/answers.test.ts -u` then rerun without -u. Verify generated changes by diff. Exercise admin request and cached DOM tests, portal login and web booking. Compare browser /api/ uses with the inventory and inspect the built marketing bundle for accidental Effect imports.
- [ ] Commit “Derive portal auth calls and browser validators from shared contracts”.

### Task 5 — Scope identity services to the caller

**Files:** apps/api/src/{index,worker,http,auth,authRoutes,session,limits,failure,boundary,secrets}.ts, new apps/api/src/runtime.ts, apps/api/tests/{auth,boundary,worker,limits,passwords}.test.ts and packages/site-api/{src/forward,tests/forward.test}.ts.

**Interfaces:** Keep `handle(request: Request, env: ApiEnv): Promise<Response>`. Define `decodeBindings(input: unknown): ApiBindings` in runtime.ts and use at fetch and scheduled entry. Keep Caller per request. Expose `Identity.current(request: Request, portal: Portal): Effect.Effect<Current, Failure>` through a typed layer scoped to the current environment. Use the same typed-service pattern in tasks 6–11, wiring each domain into apps/api/src/http.ts or index.ts with scoped layers. Keep existing public Promise signatures where required by Better Auth and Worker callbacks. Map known failures to existing tags, unexpected ones to TemporaryFailure with an opaque request ID.

- [ ] Run tests/{auth,boundary,worker,limits,passwords}.test.ts. Keep “sessions cannot cross hosts” and “each portal returns only its own capabilities”. In forwarding tests assert a successful sign-in with two allowed cookies preserves `expect(response.status).toBe(204)` and `expect(response.headers.getSetCookie()).toEqual(allowedCookies)`. A sibling portal cookie must be absent from the request forwarded to the API. Add a missing secret case rejecting before session creation.
- [ ] Validate configuration and binding capabilities without copying secrets into errors. Preserve local settings, per-stage mail routing, both pepper values, role restrictions, portal lifetimes and login throttling. Convert rolesFor, auth reads and rate-limit upserts to inferred builders. Keep the 10-attempt window at 600000 ms. Use Effect.fn and typed errors at the service boundary. Keep request data out of reusable layers.
- [ ] Remove asserted dummy bindings in warm-up by separating construction from first use of request capabilities. Verify Worker startup with tests/worker.test.ts and tests/identity/access.spec.ts via the built journey gate. Rerun the above tests, plus `pnpm --filter @bubblychinese/site-api test`.
- [ ] Commit “Validate Worker inputs and scope identity services to requests”.

### Task 17 — Refuse oversized and excessive requests early

**Files:** packages/site-api/{src/forward.ts,tests/forward.test.ts}, packages/contracts/src/constants.ts, apps/api/src/{index,runtime,limits,authRoutes}.ts, apps/api/tests/{limits,worker,auth}.test.ts, infra/src/identity.ts, infra/tests/identity.test.ts and tests/identity/academy.ts.

**Interfaces:** Export `MAX_BODY_BYTES: Record<Site, number>` from constants.ts with 16 KiB for the public site and 256 KiB for the portals. Declare one Cloudflare.RateLimit binding on the API Worker and require it in decodeBindings.

- [ ] First write failing tests. A body one byte over the limit is refused without calling the API, both with a Content-Length and as a stream without one. A body exactly at the limit passes. The largest valid opening hours (366 exceptions with eight ranges each) still pass. A refused binding answers Throttled and writes no rate_limits row.
- [ ] In forward.ts refuse a declared length over the limit at once, then count while reading and cancel the stream when it exceeds the limit. Check again at the API, which must not trust its caller. Answer with the existing Validation failure and status 400, so every client shows a known message.
- [ ] Check the binding at the API before the body is decoded, for every public write and sign-in route, keyed by scope and the network from sourceOf. Choose a limit per minute above every D1 limit that a person can reach, so existing messages and limits stay the same. Keep the exact D1 windows and daily limits behind it, since the binding counts approximately and per location. If the binding itself fails, continue with the D1 limits and report it.
- [ ] Give tests and local development a real or typed local binding, never an optional one. Run the site-api, infra and named API suites, the last in both modes.
- [ ] Commit “Refuse oversized and excessive requests before the database”.

## Phase 4 — Student accounts and mail

### Task 6 — Move the student and invitation lifecycle

**Files:** apps/api/src/{directory,acceptance,attempts,enrollment,invitations,outbox,removal,http}.ts and matching tests/{directory,activation,enrollment,invitations,removal}.test.ts. Include shared proof and mail cleanup producers wherever consumed.

**Interfaces:** Keep `readStudent(db: D1Database, actor: Me, id: string): Promise<Student>` at the existing boundary. Convert dropProofs to return Write[] and cancelInvitationMail to return Write. Expose operations via the task 5 layer pattern. Use batch.commitChange for the entire mutation.

- [ ] Run tests/{directory,activation,enrollment,invitations,removal}.test.ts. Preserve “access withdrawn during the trip to Google is not granted” and “Ines keeps her own sign-in when she deletes herself as a student”. Verify a repeated deletion returns the prior result and one audit, and a bad directory cursor follows the existing validation branch.
- [ ] Replace manual rows and cursor parsing with inferred projections and Effect schemas. Migrate creation and suspension with invitation issuance, exchange, first administrator claim, acceptance and deletion. Keep normalized comparisons separate from display addresses. Move shared producers with callers or introduce typed equivalents and remove the old ones at final use. Retain origin, expiry, attempt and verified email checks.
- [ ] Rerun the five suites in both modes and `pnpm --filter @bubblychinese/admin exec vitest run directory.dom`. Verify direct proof links remain absent from persisted responses.
- [ ] Commit “Move student and invitation changes to typed batches”.

### Task 7 — Migrate recovery and mail delivery

**Files:** apps/api/src/{recovery,methods,mail,outbox,authRoutes,index}.ts, tests/{recovery,schedule,activation,report}.test.ts in apps/api.

**Interfaces:** Preserve `deliverDue(env: ApiEnv, send: SendMail): Promise<number>` and `runSchedule(env: ApiEnv, send: SendMail | null): Promise<void>`. Change dropResets to produce Write[] wherever used.

- [ ] Run tests/{recovery,schedule,activation,report}.test.ts. Reuse “a reset link works once, only in time, and ends all sessions” and “changing the password ends every other session”. Verify stale method changes fail and the last usable method cannot be removed.
- [ ] Migrate reset consumption, session invalidation, linked methods and mail state with their audit and cleanup writes. Decode stored delivery inputs before use. Preserve non-production diversion, idempotent delivery identifiers, retry scheduling and sequential cleanup. Never include an address or token in failure logs.
- [ ] Rerun focused tests in both modes. Verify a failed mail step still lets cleanup, watch and jobs run using schedule.test.ts.
- [ ] Give each send a timeout below the lease, so a hanging provider never outlives it. A timeout has an unclear outcome: follow the existing bounded retries. Record the last failure apart from failures that will be retried. In a test with a fixed clock check the timeout, each retry delay and that the last failure is reported exactly once.
- [ ] Commit “Keep reset and mail delivery semantics in typed services”.

## Phase 5 — Orders, payments and credits

### Task 8 — Migrate order confirmation and the package ledger

**Files:** apps/api/src/{orders,packages,settings,attendance,http}.ts, packages/contracts/src/{orders,offers}.ts, apps/api/tests/{orders,payments,expiring,attendance}.test.ts and tests/shop.ts in apps/api. Keep offer values unchanged.

**Interfaces:** Preserve `packagesOf(env: ApiEnv, studentId: string): Promise<LessonPackage[]>`. Convert creditEntry, expiringSoon and releaseLessons to Drizzle batch items using their current parameters. Transition shared lesson consumers with their entire batches. Keep choosePackage deterministic.

- [ ] Run tests/{orders,payments,expiring,attendance}.test.ts. Reuse “two confirmations at once grant the lessons once”. Retain the USD 40000-cent Wise payment, 10 credits and `Date.parse("2027-03-15T16:00:00Z")` expiry assertions. Read persisted values through typed projections. Assert one payment and one grant for the retry. Preserve rejection of browser-supplied prices.
- [ ] Migrate settings and server price selection, concurrent confirmation and cancellation, student creation, package ledger and expiry aggregation. Keep expiry local to the academy, select the earliest valid package and preserve cash settlement, amount, method, payment day and undo. Use existing replay keys and audit reasons. Migrate any coupled lesson statements as one batch.
- [ ] Rerun both modes, `pnpm --filter @bubblychinese/admin exec vitest run orders.dom lessons.dom` and `pnpm --filter @bubblychinese/members exec vitest run expiry.dom`. Verify built tests/identity/orders.spec.ts at the phase gate.
- [ ] Commit “Preserve payment and credit invariants with inferred queries”.

## Phase 6 — Booking, lessons and calendar

### Task 9 — Move reservations and lesson changes as complete batches

**Files:** apps/api/src/{rules,freeTimes,lessons,adminLessons,guests,series,seriesChanges,lessonChanges,attendance,packages,calendar/jobs,http}.ts and apps/api/tests/{rules,booking,guests,series,seriesChanges,adminLessons,lessonChanges,lessons.schema,attendance}.test.ts.

**Interfaces:** Infer LessonRow from the selected Drizzle fields, replace SELECT, LESSON_FIELDS and NOTHING_OPEN with reusable builder projections and predicates. Preserve `lessonRow(env: ApiEnv, id: string): Promise<LessonRow>`, `readLessons(env: ApiEnv, ids: readonly string[]): Promise<Lesson[]>` and the current order of requested IDs. Use `queueJob(env: ApiEnv, id: string, job: Job): Write` for reservation batches.

- [ ] Run tests/{booking,guests,lessons.schema}.test.ts. Keep “two bookings at once for one time leave one lesson”. Confirm a losing reservation leaves no extra debit, job or audit. Assert `expect(heldSlots).toHaveLength(1)` for that single successful lesson by querying its slot rows. Reuse the guest link tests to cover cutoff, one-use limit, private link and cancellation. Keep the 15-minute gap, academy-local dates and trial rules from existing fixtures.
- [ ] Convert rules, availability and lesson projections first. Decode aggregates and nullable joins. Migrate each guest, student and admin reservation with its slots, credit ledger, calendar queue, replay and audit. Retain private link handling and booking response fields. Rerun the three suites and tests/{rules,adminLessons}.test.ts in both modes. Commit “Move lesson reads and reservations to Drizzle”.
- [ ] Run tests/{series,seriesChanges,lessonChanges,attendance}.test.ts. Reuse “the preview lists what was moved before, what each lesson becomes, and writes nothing”. Confirm old slots remain protected until reconciliation, earlier series dates stay untouched, and failed or cancelled lessons restore credits exactly once.
- [ ] Convert move, cancel, change-rest and attendance producers together with any remaining settlement writes. Preserve original IDs, per-date warning confirmation, partial series behavior and idempotent retry results. Rerun the four suites in both modes and `pnpm --filter @bubblychinese/admin --filter @bubblychinese/members test`.
- [ ] Commit “Keep lesson changes and settlement atomic across series”.

### Task 18 — Protect public forms with Turnstile

**Files:** packages/contracts/src/{orders,guests}.ts or their current equivalents and generated answers, new apps/api/src/turnstile.ts, apps/api/src/{orders,guests,runtime}.ts, new apps/api/tests/turnstile.test.ts, apps/api/tests/{orders,guests}.test.ts, apps/web/src/{components/{OrderForm,BookingForm}.tsx,lib/env.ts,server/http.ts,routes/privacy.tsx,styles}, web tests, infra/src/{identity,alchemy.run}.ts, infra/README.md, AGENTS.md and tests/identity.

**Interfaces:** Order placement and visit booking take a required Turnstile token beside their input. `verifyHuman(env, request, token, action): Promise<void>` throws Failure("Forbidden") for a refused token and Failure("TemporaryFailure") if Cloudflare cannot be reached. Declare Cloudflare.Turnstile.Widget in managed mode per remote stage. Local development and tests use Cloudflare's documented test keys.

- [ ] First write failing tests. A missing or refused token creates no order, lesson, job or mail. A token for another action or hostname is refused. A provider timeout is a TemporaryFailure. A repeated request with the same idempotency key still gets its first result although its token is spent. The token is absent from the fingerprint, database, logs and URLs.
- [ ] Verify in apps/api only, with a timeout and a decoded answer. Look up the earlier result before verifying. Keep the size and rate limits in front, so refused requests cost no provider call. Pass the site key to the website as public configuration and the secret only to the API. A real stage without them must stop the deploy.
- [ ] Load the script only on /buy and /book, with explicit rendering and the request's nonce. Extend CSP by exactly https://challenges.cloudflare.com for script-src and frame-src, only on these pages. Finished pages and portals keep their policy. Renew the token after a failure or expiry. If the script is blocked or fails, say so in the form and offer the contact by email. Keep keyboard use, focus, the axe checks and DESIGN.md. Follow Solid 2 cleanup rules.
- [ ] Describe Turnstile truthfully in the privacy policy, checked against Cloudflare's current documentation. List it for the owner's review, since it is a legal text.
- [ ] Document in infra/README.md that both deployment tokens need the Turnstile Sites Write permission. Never change remote tokens. Run the named suites, the web suites and the browser journeys for order and booking.
- [ ] Commit “Protect public orders and bookings with Turnstile”.

### Task 10 — Validate persisted jobs and Google replies

**Files:** New apps/api/src/calendar/payload.ts, apps/api/src/{calendar/{google,connection,events,jobs,writes,watch},adminLessons,resolutions}.ts, new apps/api/tests/payload.unit.test.ts, existing tests/{connection,events,jobs,resolutions,watch}.test.ts in apps/api.

**Interfaces:** Export Job and Progress inferred from Effect schemas, `decodeJob(raw: string): Job & { progress?: Progress }` and a GoogleEvent schema in payload.ts. Preserve optional fields, absence of legacy progress, step values new/sent/ending, landedBy, live, undo and ended. Keep `openCalendar(env: ApiEnv): Promise<Calendar | null>`.

- [ ] In “legacy jobs survive and malformed progress fails closed” use `expect(decodeJob('{"kind":"cancel","lessonId":"l"}')).toEqual({kind:"cancel",lessonId:"l"})` and `expect(() => decodeJob('{"kind":"cancel","lessonId":"l","progress":{"step":"bad"}}')).toThrow()`. Cover create, move, rest and zoom with representative existing serialized payloads. Treat the terminal scrubbed {} as absence of payload only on completed or failed rows. Run tests/payload.unit.test.ts.
- [ ] Replace the three JSON casts with decodeJob. Decode Google token, event, free/busy, listing and pagination responses and stored watch data. Retain unknown extra provider fields only where wire compatibility requires it. Preserve revoked, refused and ambiguous classifications. Never include a decode error's raw input in logs.
- [ ] In jobs.test.ts feed malformed active progress to the existing simulated calendar. Assert zero provider mutations, no success state and no released credit or slot. Keep connection.test.ts coverage for the ten-minute, session-bound callback. Rerun payload and the five existing suites, with workerd for persistence.
- [ ] Commit “Validate calendar state and external responses at ingress”.

### Task 11 — Preserve lease ownership and remove the legacy writer

**Files:** apps/api/src/{calendar/{jobs,writes,watch,connection},resolutions,attention,adminLessons,operations,batch,index}.ts, apps/api/tests/{jobs,watch,resolutions,connection,schedule,database}.test.ts.

**Interfaces:** Preserve `runDueJobs(env: ApiEnv, requestBudget?: number): Promise<void>` and `watchCalendarIfDue(env: ApiEnv): Promise<number>`. Use typed tuples for dashboard and watch queries. Keep one final batch implementation in batch.ts and only replay, fingerprint and operation metadata in operations.ts.

- [ ] Run tests/{jobs,watch,resolutions}.test.ts. Reuse “after an unclear answer the event is looked up before writing again”. Verify a superseded lease leaves the winner's state unchanged and a refused second event removes the first one. Verify the watch and job schedule share 40 requests with watch capped at 8.
- [ ] Move job claiming, guarded completion, compensation, attention records, watch cursors, calendar selection and reconciliation to Drizzle. Preserve lease checks inside the batch, retry deadlines, state transitions and scrubbing of completed payloads. Keep existing progress after interrupted writes. Remove generic rowsOf assertions in both dashboards.
- [ ] Rerun all six named suites in both modes. Verify parity before removing the old protocol test parameter. Remove all legacy statement producers and temporary typed duplicates. Make Change the final typed change shape using Write[], remove the intermediate TypedChange alias and use the new Change in batch.ts. Keep replaySafe using the inferred firstResult query. Require `rg 'D1PreparedStatement|\.prepare\(|\.first<|\.all<|sql<' apps/api/src` to return no raw database access. Inspect string SQL, casts and computed projections separately.
- [ ] Commit “Guard calendar reconciliation and retire raw D1 writes”.

## Phase 7 — Runtime, frontend and delivery

### Task 12 — Make diagnostics safe and useful

**Files:** apps/api/src/{report,runtime,http,index,authRoutes,mail,removal,calendar/{jobs,watch,writes,google,connection}}.ts and all report callers, apps/api/tests/{report,guests,schedule,worker}.test.ts, infra/src/{stage,identity,alchemy.run}.ts, infra/tests/identity.test.ts.

**Interfaces:** Replace report's free-form location and error arguments with `report(operation: OperationName, failure: FailureTag, requestId?: string): Effect.Effect<void>`. OperationName is a closed union of static service operation names. Keep the original error internal to classification. Share `{ enabled: true, logs: { enabled: true, invocationLogs: false } }` among all four Workers.

- [ ] Update report.test.ts to capture structured Effect output. Replace expectations for “no such table” and URLs with `expect(entry).toMatchObject({operation:"Auth.signIn",failure:"TemporaryFailure"})` on normalized log annotations. Assert `expect(written()).not.toMatch(/no such table|\/api\/|mei@|private password|sentinel-token/u)`. Preserve 401 vs 500, Google redirect behavior, request ID matching and mail redaction. Verify injected failures reach the logger once.
- [ ] Provide Logger.layer([Logger.consoleJson]) to HTTP and scheduled effects. Add Effect.annotateLogs with only approved fields and named Effect.fn methods for each service. Avoid raw causes in defect logging. Remove console calls and check all five scheduled dependencies plus calendar jobs remain independent. Wire explicit observability into the public site and reuse the settings in stage.ts. Keep business audit inserts separate.
- [ ] Rerun the three suites and `pnpm --filter @bubblychinese/infra test`. Verify no secret values in worker startup, redirects or failure output.
- [ ] Log a retried mail as a warning and its last failure as an error with its own operation name, both without the address.
- [ ] Commit “Use structured Effect logs with safe request correlation”.

### Task 13 — Verify all three hydration paths

**Files:** apps/{web,admin,members}/src/{app.tsx,server/render-setup.tsx}, packages/portal-ui/src/navigation.ts, apps/web/tests/site.hydrate.test.tsx, apps/{admin,members}/tests/portal.hydrate.test.tsx. Review apps/web/{prerender.ts,public/_headers,src/{document.tsx,server/http.ts,server/middleware.ts}} and packages/portal-ui/src/{PortalDocument.tsx,server.ts}.

**Interfaces:** Define a private `browserRouter(): AppRouter` per app, called only in a browser with no supplied router. Cache the first `runWithOwner(null, () => createAppRouter())` result. Preserve the existing per-request SSR factory. Rename the navigation callback prepare to preload in the shared interface and both callers.

- [ ] Extend existing hydration suites with a test-only createUniqueId probe rendered in the same position in both trees. Capture SSR and client values independently. Assert `expect(clientId).toBe(serverId)`, reuse the original element, and trigger focus or a click after hydration. Confirm separate SSR requests never share history. Run `pnpm --filter @bubblychinese/web --filter @bubblychinese/admin --filter @bubblychinese/members exec vitest run hydrate`.
- [ ] Apply browserRouter, preserve portal link cleanup, fragment privacy and navigation focus. Remove render-setup casts with narrowed router context. Review Solid effects, omit, useHead, signal defaults and source-only UI usage against the installed Solid 2 guidance. Keep generated files untouched.
- [ ] Run the three app suites and inspect built static and SSR pages. Reuse web tests for accessibility, 308s, static hashes vs SSR nonces, cache headers, crawler blocks, canonical URLs, JSON-LD, sitemap, icons, manifest and social image sizes. Check private shells contain no user data. Verify local font preload, image sizes and click-only YouTube requests. Repair any demonstrated drift in its owning component and retest.
- [ ] Commit “Create lazy routers outside Solid ownership and verify hydration”.

### Task 14 — Align CI and dependency automation

**Files:** renovate.json, .github/workflows/{ci,deploy}.yml, infra/{README.md,src/{stage,identity,alchemy.run,worker-first}.ts,tests/identity.test.ts}. Preserve compliant workflow lines.

**Interfaces:** Group drizzle-orm and drizzle-kit together as Drizzle. Keep GitHub environments staging and production, concurrency deploy-<stage>, and existing manual staging_branch support.

- [ ] Verify both packages currently lack a shared group. Review action SHA pins, three-day minimum release age, non-major automerge, dashboard approval for majors, other groups and the checked commands against the skill CI reference. Confirm manual production requires main with no override and staging accepts previews.
- [ ] Add the group and correct only verified gaps. Verify stage URL rejection, single-level hostnames, missing configuration errors, unchanged Worker and database names, private bindings and state selection. Check environment restrictions and token scope via authorized read-only metadata when available. Record any unknowns, never print secrets.
- [ ] Validate Renovate configuration with its config validator, inspect the workflow diff and run `pnpm --filter @bubblychinese/infra test`. Start `pnpm dev` with local settings, verify public and portal responses in workerd and stop it. No workflow triggers.
- [ ] Document in infra/README.md to record a D1 Time Travel restore point before a destructive production migration.
- [ ] Commit “Keep Drizzle updates together and enforce stage safeguards”.

## Phase 8 — Enforcement and final evidence

### Task 15 — Bring fixtures and scripts under the unchanged stack rules

**Files:** Root .oxlintrc.json, package.json, new lint/{stack-plugin.js,type-safety.json}, apps/api/tests/{localD1,emptyDatabase,migrate,fixture,worker}.ts, tests/identity/academy.ts, apps/admin/tests/request.test.ts, scripts/generate-social-assets.ts, plus the per-file findings from task 1 in apps, packages, tests, infra and scripts.

**Interfaces:** Root `pnpm lint` runs `oxlint --type-aware --deny-warnings` extending `./lint/type-safety.json`. The two files must be byte-identical to the default-stack skill. Keep the existing generated and build exclusions.

- [ ] Follow the lint files as they are now. They allow raw prepare in tests, console in scripts and a described ts-expect-error. Convert fixtures, CLI output and negative type tests only where another rule still fails or it makes a test clearer. The described ts-expect-error cases in request.test.ts may stay. Where the steps below are stricter, this one applies.
- [ ] Run the standalone stack config against non-generated sources, record each file and rule, then group residual diagnostics by workspace. Require zero unexplained directives. Review each prepare call for actual database access. Inspect raw SQL embedded in test strings separately.
- [ ] Replace untyped fixture reads, writes and hand-written rows with Drizzle and decoded projections. Preserve negative constraints and the real D1 path. Replace localD1's double cast with a structurally typed test implementation of the pinned D1 interface. Provide explicit unsupported-method failures for unused capabilities, verify transactions roll back and closed handles stay revoked. Keep native SQLite execution confined to the driver. Limit unavoidable driver directives to one rule with a specific inline reason. Rerun tests/{database,lessons.schema,worker}.test.ts in both modes. Commit “Type database fixtures and keep workerd parity”.
- [ ] In request.test.ts replace all seven @ts-expect-error examples with type-level non-assignability checks against Route and RouteInput. Preserve missing endpoint, method, ID, key, unexpected key, calendar ID and range end checks. Replace console spies with captured structured events or scoped test spies. When changing logging in task 12 also update apps/api/tests/guests.test.ts so it observes the same sink. Use process.stdout.write for CLI status. Remove remaining assertions through inference and decoding. Retain one reason per necessary suppression. Run `pnpm typecheck` and affected suites before enabling the rules.
- [ ] Copy the two skill files unchanged. Extend root config and set the lint script. Check `diff -ru ~/.agents/skills/default-stack/lint lint` has no output and `pnpm lint` exits zero with no warnings. Verify the merged configuration does not override any protected rule. Commit “Enforce the complete default-stack type-safety rules”.

### Task 16 — Verify behavior, speed and compliance

**Files:** AGENTS.md, README.md, infra/README.md and new docs/superpowers/default-stack-verification.md for reproducible results. Keep raw logs, local settings, private data and ephemeral reports outside Git.

**Interfaces:** One audit table with Area, Standard, Current and Status plus a prioritized list of residual drift, measured timings and explicitly unverified checks.

- [ ] Repeat task 1's measurements with the same machine, versions, case selection and watch conditions. Record startup, transform, import, setup and execution where available. Investigate regressions by file and fixture before accepting a slowdown. Compare total full-suite time as well as local feedback. Reconcile test names and demonstrate the exhaustive file still runs in CI.
- [ ] From a frozen install check the compiler patch, `pnpm test:unit` and all phase gates in order. Examine built pages and startup. Run Lighthouse against the six locally served, production-mode prerendered pages with mobile defaults, record tool and browser versions and median scores from three runs per page. Investigate scores below 95 in performance, accessibility, best practices or SEO. Document legitimate non-indexing constraints without changing crawler directives to improve scores.
- [ ] Re-read the skill and audit independently against source, generated output, tests, CI and Renovate. Count per-file boundary violations, review contract coverage including auth, compare lint files and suppression reasons, and verify no duplicate legacy path remains. Record separately any remote evidence unavailable and any failed check. Resolve actionable drift in the owning task, retest and rerun final gates after changes.
- [ ] Update tool versions and local commands, document the fastest useful run for each kind of edit and record actual results. Run `pnpm format:check`, `git diff --check` and inspect the complete diff against 274c3a1. Commit “Document test selection and default-stack verification”. Report local branch state and outstanding limitations. No release actions.
