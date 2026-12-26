# Default stack: verification

Recorded on 25 December 2026 for `refactor/default-stack-alignment` against `274c3a1`. Nothing was deployed, pushed or changed remotely.

Machine: shared ARM VM with one CPU core and 6 GB of memory. Node 24.12.0, pnpm 12.29.0, TypeScript 7.0.2 with effect-tsgo 0.77.1, Vitest 5, Lighthouse 13.9.1 with Chrome Headless Shell 161. The speed of the core varies up to threefold between runs, so compare timings only roughly.

## Audit

| Area                          | Standard                                                     | Current                                                                                                                                                                                                                         | Status  |
| ----------------------------- | ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- |
| Runtime, UI, routing, bundler | Node 24, pnpm 12, Solid 2, TanStack Solid Router 2, Vite 8   | As required                                                                                                                                                                                                                     | Match   |
| Browser router                | Lazy, outside Solid owners, checked for equal IDs            | One per browser app, one per request on the server. All three apps compare server and browser IDs, and requests at the same time stay separate                                                                                  | Match   |
| Queries                       | Drizzle builder, no raw D1, no `sql<T>`                      | None left in `apps/api/src`. Small `sql` fragments refer to schema columns                                                                                                                                                      | Match   |
| Atomic writes                 | `db.batch()`                                                 | Every change with its guard and audit row is one typed batch                                                                                                                                                                    | Match   |
| Boundaries                    | Decoded with `effect/Schema`                                 | Requests, bindings, stored jobs, Google's answers                                                                                                                                                                               | Match   |
| Contracts                     | Every route the browser calls                                | Includes sign-in. `answers.test.ts` fails for calls past the contracts                                                                                                                                                          | Match   |
| Lint                          | The skill's `lint/` folder unchanged, reasons for exceptions | Byte-identical and extended by `.oxlintrc.json`. Generated files, builds and `lint/` itself are excluded. 86 exceptions, each for one rule with a reason. None concerns a type rule except the router's own `notFound()` object | Match   |
| Logs                          | JSON, annotated, no personal data                            | `report()` with a closed list of operation names. The JSON goes to the console method of its level instead of always to `console.log`, because Cloudflare's error search relies on it                                           | Variant |
| Spans                         | `Effect.fn("Service.method")`                                | `named()` uses `Effect.withSpan`. A function passed to `Effect.fn` would lose the types of its parameters here                                                                                                                  | Variant |
| Observability                 | On for every Worker                                          | Same setting on all four, request logs off because addresses can hold sign-in codes                                                                                                                                             | Match   |
| Public endpoints              | Rate limit, size limit, origin, honeypot, minimum time       | All five, checked in the API                                                                                                                                                                                                    | Match   |
| Background work               | Idempotent, timeouts, bounded retries                        | Mail and calendar jobs. The last failure of a mail is logged as an error                                                                                                                                                        | Match   |
| Migrations                    | Generated, unchanged once applied                            | The five SQL files are byte-identical, only their folders follow Drizzle 1                                                                                                                                                      | Match   |
| CI, deployments               | Checks on every PR, stages separate                          | As required                                                                                                                                                                                                                     | Match   |
| Renovate                      | Grouped, three days, majors by hand                          | Drizzle group added, configuration valid                                                                                                                                                                                        | Match   |
| Performance                   | Lighthouse 95 to 100                                         | Accessibility, best practices and, after the fix below, SEO reach 100. Performance stays below 95 on this machine                                                                                                               | Open    |

## Tests

| Command                                                                        | Use it after                             | Time here            |
| ------------------------------------------------------------------------------ | ---------------------------------------- | -------------------- |
| `pnpm --filter @bubblychinese/api exec vitest watch tests/weekly.unit.test.ts` | A change to one rule                     | Under 1 s per run    |
| `pnpm test:unit`                                                               | Any change to rules, times or forwarding | 9 to 10 s, 127 tests |
| `pnpm --filter <workspace> exec vitest run <file>`                             | A change to a page or service            | Seconds to 1 min     |
| `pnpm check`                                                                   | Before finishing                         | 4 to 8 min           |
| `pnpm --filter @bubblychinese/api test:d1`                                     | A change to queries or batches           | 9 to 18 min          |
| `pnpm test:identity`                                                           | A change to accounts, booking or portals | 3 to 4 min           |

Medians of three fresh processes, same cases and flags as before the work:

| Selection                                 | Before | After  |
| ----------------------------------------- | ------ | ------ |
| 40 scheduling cases                       | 2.46 s | 1.07 s |
| The same with the exhaustive weekly sweep | 4.52 s | 3.46 s |

The sweep still runs in `pnpm test`, and so in CI. The API suite grew from 623 tests after the first phase to 734.

The hydration tests waited up to ten seconds for their development servers to close. They now end open connections first. On a very busy machine the wait can still occur.

## Lighthouse

The finished files from `pnpm build`, served locally with their `_headers` and Brotli. Mobile defaults, median of three runs.

| Page       | Performance | Accessibility | Best practices | SEO | Blocking time | LCP   |
| ---------- | ----------- | ------------- | -------------- | --- | ------------- | ----- |
| `/`        | 77          | 100           | 100            | 100 | 994 ms        | 2.6 s |
| `/classes` | 84          | 100           | 100            | 100 | 616 ms        | 0.8 s |
| `/pricing` | 82          | 100           | 100            | 100 | 759 ms        | 0.8 s |
| `/about`   | 80          | 100           | 100            | 100 | 857 ms        | 0.8 s |
| `/imprint` | 84          | 100           | 100            | 92  | 615 ms        | 0.8 s |
| `/privacy` | 84          | 100           | 100            | 100 | 638 ms        | 0.8 s |

- Layout shift is 0 everywhere. Blocking time costs the points, and it follows the speed of this machine: Lighthouse's own benchmark ranged from 450 to 1350, and it slows the page down four times on top. At 1190 the home page reached 89, at 1350 it had 84 and 87.
- The work itself is one task in which Solid takes over the page.
- The work on this branch didn't cause it. Three alternating runs of the home page gave 74, 78, 79 before and 89, 78, 76 after, with 560 KB each.
- The imprint lost points for a link that showed a bare address. It now shows the host name, and SEO is 100 in a repeat run.
- To settle performance, run PageSpeed Insights against the production address after the next release.

## Not verified

- The permissions of the two Cloudflare API tokens. Names and scopes of the GitHub environments were read: staging accepts every branch, production only `main`, and no secret lies at repository level.
- Production lacks the secrets of the student platform from `infra/README.md` section 6. A production deployment stops until they are set.
- Logs, CPU time and the rate limit on real Cloudflare Workers. Check them after the next staging deployment.
- The real Google Calendar. All tests use a simulated one.
