# Strict default-stack alignment for Bubbly Chinese

Proposed design · 25 December 2026 · baseline 274c3a1

## Intent and scope

The owner selected strict compliance and incremental migration by business domain. A change to a column, payload or endpoint should fail at build time or at the boundary that receives it. A regression in a booking or payment must be detectable before the branch ships.

The target is the default-stack skill and its audit, lint and CI references as reviewed on 25 December, including the updated fast, meaningful tests standard. Cover all apps, packages, tests, scripts, infrastructure and automation. Keep the public website, both portals and the private API in this pnpm workspace. Keep the single administrator, existing English copy, visual design, URL structure, accessibility, pricing and business rules. Preserve deployed data, session and token validity, credentials, resource identities, and migration history. No new product features, feature flags, wholesale dependency refresh, destructive database operations or deployment. Work locally on refactor/default-stack-alignment. Keep unfinished work there.

## Approaches

- **Domain by domain, selected.** Establish the database and contract foundations, then move one business area at a time through persistence, services, endpoints and clients. This makes regressions attributable to a small change. Some old and new queries coexist temporarily.
- **Layer by layer.** This would give each technical layer a uniform implementation sooner, but changes to all business areas would land together before exercising their consumers.
- **Replace the backend.** Starting over gives freedom to reorganize services, with the highest risk of losing subtle concurrency, recovery and settlement behavior.

The remaining design choices are proposals. Each domain finishes with the new implementation as its only execution path. No dual writes, runtime switches, permanent compatibility layers or relaxation of existing checks.

## Foundations and data compatibility

Record the starting results of the repository checks on Node 24 and pinned pnpm. Run the stack lint separately during migration and track per-file findings. Recheck the audit against the branch before editing. The baseline includes 191 API D1 prepare calls in 31 files. The stack rule also flags unrelated methods named prepare, such as portal navigation. Counts guide investigation, never serve as a substitute for checking semantics.

Upgrade drizzle-orm and drizzle-kit together to compatible v1 releases, using the v1 RC line if needed. Verify Better Auth adapter, Effect v4, Cloudflare bindings and migration tooling compatibility with a frozen install and tests before moving a domain. Use the existing D1 driver in apps/api/src/db.ts and derive record schemas with drizzle-orm/effect-schema. Keep the database schema and on-disk representations unchanged, including timestamps, nullable values, indexes, constraints and stored JSON. No new database migration is expected.

Preserve the exact SQL bytes, external filenames and order of 0000_identity through 0004_unused. If Kit requires metadata conversion, use its supported upgrade path and keep the original migration identities presented to Alchemy. Check infra/src/migrations.ts, the API test migration reader and the browser fixture against the same ordered set. Keep a single source of generated SQL. Verify no schema diff after conversion, fresh installs, and an upgrade rehearsal on a local database populated under the old history. Assert no replay, no extra DDL, unchanged rows, usable sessions and readable outstanding jobs. Resolve any incompatible tooling or proposed destructive diff before proceeding. Never reset a deployed database.

Use inferred Drizzle selects, joins, writes and projections. Prefer builder expressions for conditions and subqueries. Only use small bound SQL fragments referencing schema columns where needed, decoding computed values via mapWith or Effect Schema. Remove manual row assertions, raw application statements and unchecked sql generics. Keep schema-derived storage types separate from deliberately limited public projections. Never return an entire private record because it is available.

### Atomic operations

Move the shared protocol in apps/api/src/operations.ts to Drizzle's D1 batch API. Keep the actor, action, target, key, fingerprint and result representation stable. Preserve the operation insert, each required write immediately followed by its changes() guard, the audit entry, guard cleanup and optional writes that may change zero rows. A failed guard must roll back the entire batch. Keep replay lookup before validation and after a competing commit, and distinguish key reuse with a different payload from an identical retry. Preserve existing mappings for constraint failures and unexpected errors. No interactive transactions or sequential emulation in the Worker.

The shared helpers have callers in 17 files. My proposed migration unit is a complete business operation, including every statement producer in its batch. Introduce the typed Drizzle batch path alongside the existing helper on the branch. Run the same protocol tests against both on isolated local databases before moving callers. Each operation calls exactly one implementation, chosen in source. Move tightly coupled callers together where they share statement producers. Never split one atomic batch across the two paths. Delete the old helper and its statement types as soon as the last caller moves. Cover concurrent duplicates, competing reservations, empty updates, rollback, cleanup and exactly one audit entry. Exercise existing limits on query parameters, subrequests and scheduling.

## Fast, meaningful tests as the project grows

The owner wants development to stay fast as tests accumulate. Plan the test workflow before the domain migrations so every phase benefits. Each domain plan must name the behavior at risk, existing evidence to reuse, the smallest additional check needed, its focused command and the full gates. A refactor already protected by a reliable behavior test needs no extra test for each new helper. Prefer distinct failure cases over coverage quotas. Keep unique regressions when consolidating duplicates. Require a separate risk to justify testing the same scenario at multiple levels.

| When                    | What runs                                                                                                                                                                                                    |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Editing a business rule | Run the affected Vitest file or watch it. Use small deterministic Node fixtures, fixed time and no I/O, migrated databases, DOM, browsers or actual waits.                                                   |
| Checking the fast suite | Add and document a root `pnpm test:unit` command for all fast unit cases. Make selection explicit by project or file convention. Keep expensive imports and initialization out of this path.                 |
| Changing a boundary     | Run affected integration tests. Use SQLite for fast persistence feedback, workerd D1 for actual batch semantics, DOM and SSR for UI behavior, and Playwright where a browser journey adds distinct evidence. |
| Completing a phase      | Preserve the full checks in the acceptance section. Keep every fast test and the exhaustive suites in the normal test gate. Verify discovery so a renamed file cannot silently fall out of CI.               |

Use the API time and scheduling tests as the first measurement. With Node 24.12.0 and pnpm 12.29.0, three fresh invocations of `pnpm --filter @bubblychinese/api exec vitest run tests/academyTime.test.ts tests/weekly.test.ts tests/availability.test.ts` passed 54 cases in a median 4.52 seconds wall time. The 14 exhaustive weekly cases compare 10,752 occurrences against a separate offset search. Selecting the remaining 40 cases took a median 2.46 seconds across three runs. This is a local sample, not the full suite baseline.

Keep short daylight saving, skipped and repeated time examples in the fast group. Separate the exhaustive weekly sweep into a directly runnable test file included in the full gate. Avoid repeating pure calculations in workerd mode when they never exercise D1. Preserve every D1-specific assertion. Profile imports and process startup as well as test execution before further changes.

Record before and after medians for the same focused selection and time the full suite under comparable conditions, logging which checks ran. Measure startup separately from a watch rerun. Identify the biggest costs and investigate material regressions. Report any shifted work separately from actual speedups. Avoid hard timing assertions on shared CI machines. Add commands and selection conventions to repository guidance. Include speed and test value in the final audit.

## Domain sequence and acceptance

| Domain                             | Work and evidence required before moving on                                                                                                                                                                                                                                                                               |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity and authentication        | Keep Better Auth with its Drizzle adapter. Preserve portal isolation, HTTP status, cookies, origin checks, rate limits, Google flow, session renewal and sign-out. Verify denied paths, both roles and login failures.                                                                                                    |
| Students, invitations and recovery | Migrate directory, enrollment, activation, method changes, suspension, removal, reset, mail and outbox paths. Verify one-time links, expiry, recent sign-in, retries, redirection of non-production mail and administrator protections.                                                                                   |
| Orders, payments and credits       | Preserve the shared offers, offline payment confirmation, settlement and undo. Verify retries, competing submissions, balances and unchanged payment history.                                                                                                                                                             |
| Bookings, lessons and calendar     | Cover guest calls and trials, booking links, student and admin booking, weekly series, time zones, availability, rescheduling, attendance and cancellation. Verify contention, credit restoration, watch cursors, leased jobs, partial progress, uncertain provider results and reconciliation without duplicate effects. |

Add characterization tests before changing behavior-sensitive code where coverage is missing. For each domain migrate dependent reads and writes, boundary decoding, Effect services and browser use together, subject to the atomic operation dependency above. Exercise touched workflows on the fast test suite and workerd D1, then the full repository gate and relevant browser journeys. Keep each completed phase independently reviewable.

## Boundary and contract design

Keep only the API Worker in possession of D1 and provider credentials. Retain private service bindings, the existing caller checks and same-origin forwarding. Decode untrusted inputs as unknown via Effect Schema at ingress, including request parameters, bodies and headers, runtime configuration, stored payloads, job progress, cursors and provider answers. Validate required configuration at deployment and check capabilities at runtime without serializing bindings or secrets. Distinguish invalid client input from corrupt internal or upstream data. Preserve existing public failure tags and HTTP semantics. Never treat invalid job payloads as completed work or blindly retry an ambiguous external write.

Define a single schema for each persisted job variant and its progress. Share decoding between jobs, resolutions and admin lesson reads. Exercise legacy values and malformed records. Keep schema and failure definitions browser-safe in packages/contracts. Use Effect HttpApi as the source for routes, input and success types. Migrate these eleven client routes under /api/auth into the shared contracts.

- GET methods
- POST sign-in/email, sign-in/google, sign-out
- POST enroll/google, enroll/password, methods/google, methods/password, methods/unlink
- POST recovery/request, recovery/complete

Include Google sign-in and calendar redirect callbacks in the shared route inventory with their actual query, redirect and cookie semantics. Keep them as browser navigations. Use separate typed handlers for those responses where needed. Keep the closed Better Auth allowlist and current 403 behavior for unknown paths. Preserve existing no-content responses, failure bodies and Google URL restrictions. Explicitly model session changes and invalidation so the current keyless POST lookup convention cannot accidentally retain private data.

Derive the typed client and runtime validators from the contracts. Generate browser-safe checks for inputs, successes and failures with narrowing TypeScript can verify, including void and optional fields. Remove the generic cast in packages/portal-ui/src/client.ts. Continue generating answer files through the API answers test, never editing generated files. Keep Effect runtime out of the marketing bundle. Fail tests on stale output, unsupported schema shapes, endpoints without contracts or client calls bypassing them. Exercise malformed inputs and replies, including redirects and errors. Keep portal Query caches memory-only, full navigation at session boundaries, and private booking tokens out of URLs sent to servers, logs and persisted results.

## Effect runtime and observability

Introduce typed services and layers with each domain. Keep deterministic calculations as pure functions, wire dependencies at the Worker boundary and use tagged errors for known failures. Wrap provider and database promises in typed effects. Keep request-specific identity, cookies and data scoped to the request. Retain the startup optimization for route and auth initialization without fake asserted bindings, network access or new per-request construction costs. Preserve independent scheduled steps and their shared calendar request budget.

Finish with a cross-domain pass. Name service operations with Effect.fn("Service.method"). Use Logger.layer([Logger.consoleJson]) and Effect.annotateLogs, with safe operation names, failure tags and opaque request IDs. Exclude raw request paths, query strings, identifiers tied to people, payloads, cookies, provider errors, database text and secrets. Test redaction with sentinel data. Enable Workers observability explicitly on all four Workers and disable invocation logs that could expose private URLs. Keep business audit records distinct. No external trace exporter is needed for this scope.

## Website, portals and delivery

- Keep Solid 2, the Vite 8 start plugin, TanStack Solid Router, generated trees, source-only UI, CSS layers, tokens and local fonts. Use lazy browser router creation outside reactive ownership via runWithOwner(null, ...), one instance per browser app and fresh SSR routers. Test SSR/client createUniqueId parity and live interaction on all three apps. Keep Solid effects, cleanup, derived signals, prop handling and metadata consistent with the skill.
- Preserve static prerendering with script hashes and per-request SSR nonces. Verify both header paths, non-production indexing blocks, no private SSR data, accessibility, redirects, canonical and social metadata, structured data, sitemap, icons, manifest, media sizing and click-loaded embeds. Check built public pages against the 95–100 Lighthouse target across all four categories, recording reproducible conditions and any shortfall. Avoid exposing private pages for SEO.
- Keep Alchemy v2, local workerd state, remote Cloudflare state, stable names, single-level hostnames, mandatory configuration and free-tier limits. Review resource definitions and stage guards. Preserve GitHub PR checks, main-to-staging deployment, manual staging previews, main-only manual production, stage concurrency and pinned actions. Verify environment-scoped tokens and branch restrictions through authorized read-only access if available. Report unverifiable remote settings separately. Never print secrets or trigger workflows. Group Drizzle packages in Renovate and check the other required groups, release age and approval policies.
- Update repository guidance to reflect the final tools and commands. Keep the existing stricter accessibility, design and testing checks.

## Enforcement and completion

Copy the skill's lint folder unchanged and extend ./lint/type-safety.json in the root Oxlint configuration. Run type-aware Oxlint with warnings denied. Apply the rules to application, infrastructure, tests and scripts. Keep only the existing generated and build exclusions. Replace unsafe assertions, TS suppression comments and ad hoc console calls. Rename unrelated prepare methods when practical. For unavoidable test infrastructure such as a native SQLite driver call, use only a narrowly scoped, single-rule directive with a specific reason after verifying it is outside application D1 access. No blanket suppressions, lint evasion or exclusions for legacy code. Replace raw test fixture queries with typed builders where they operate on application data. Keep migration execution and real workerd coverage. Preserve negative type tests using compile-time type checks without suppressing errors.

The builder chooses module boundaries, compatible exact package versions, test fixtures and internal names within these constraints. Validate from a frozen install with the patched compiler. Run pnpm check, pnpm --filter @bubblychinese/api test:d1 and pnpm test:identity against the builds. Exercise local Alchemy startup using local settings only. Reaudit against the complete skill independently of the migration checklist, including per-file findings, auth coverage, suppressions, CI and Renovate. Record evidence and outstanding limitations. A failed gate or unverified requirement stays open. Do not merge, push, deploy or destroy. Roll back unshipped changes by reverting the affected branch changes, leaving databases untouched.

## Amendment of 25 December 2026

The default-stack skill changed after approval. The owner approved these additions the same day. They take precedence over the scope above where the two differ.

- **Size limit.** Sites and API refuse oversized bodies before reading them completely.
- **Rate-limit binding.** A Workers rate-limit binding stands in front of the exact D1 limits, so refused floods cause no database writes.
- **Public forms.** Orders, visitor bookings and recovery requests carry a honeypot field and a minimum fill time, both checked in the API. This replaces Turnstile, which the owner removed from the skill later that day. No external script, CSP entry or change to the privacy policy.
- **Origin and accounts.** The API already refuses browser writes from a foreign origin, and tests keep it that way. New accounts need the personal invitation link, so there is no open sign-up to confirm.
- **Mail.** Sending has a timeout, and the last failure is logged as an error of its own.
- **Lint.** The current lint files apply unchanged. They allow raw prepare in tests, console in scripts and a described ts-expect-error.
