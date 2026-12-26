---
last_mapped_commit: 1f9f815b3ba325a60e979f20dbfda993138d0b84
last_mapped_at: 2026-12-26
---

<!-- refreshed: 2026-12-26 -->

# Architecture

**Analysis Date:** 2026-12-26

## System Overview

```text
                    Browser (visitor / student / admin)
        ┌──────────────────────┬──────────────────────┬──────────────────────┐
        │ public website       │ members portal       │ admin portal         │
        │ apps/web             │ apps/members         │ apps/admin           │
        │ (SSR + prerendered)  │ (neutral SSR shell)  │ (neutral SSR shell)  │
        └──────────┬───────────┴──────────┬───────────┴──────────┬───────────┘
                   │ same-origin /api/*   │                      │
                   ▼                      ▼                      ▼
   ┌──────────────────────────────────────────────────────────────────────┐
   │ Site Workers: middleware + packages/site-api `forward()`             │
   │ (portal-ui `portalMiddleware` for members/admin; web `middleware.ts`)│
   │ adds x-academy-site, checks origin/host, sends to the API binding   │
   └──────────────────────────────┬───────────────────────────────────────┘
                                  │ Cloudflare service binding (`API`)
                                  ▼
   ┌──────────────────────────────────────────────────────────────────────┐
   │ apps/api Worker  (`src/worker.ts` -> `src/index.ts`)                 │
   │  fetch:     caller -> flood limit -> body limit -> auth routes ->    │
   │             Effect HttpApi (`src/http.ts`) -> domain services        │
   │  scheduled: runSchedule (bootstrap, recoveries, mail, cleanup,       │
   │             calendar watch and jobs) every minute                    │
   └──────────────────────────────┬───────────────────────────────────────┘
                                  ▼
   ┌──────────────────────────────────────────────────────────────────────┐
   │ Drizzle ORM over Cloudflare D1  (`src/db.ts`, `src/schema/*.ts`)     │
   │ + Google APIs (calendar), Cloudflare Email binding (mail outbox)     │
   └──────────────────────────────────────────────────────────────────────┘
```

Shared contract layer (types and runtime checks used by both sides):
`packages/contracts` (`AcademyApi` HttpApi definition) is imported by the API (server, full Effect) and by browsers (type-only and the generated `answers/*.gen.ts` checks).

## Pattern Overview

**Overall:** Monorepo with three deployable Cloudflare Workers sites that front one private API Worker. The API is an Effect v4 `HttpApi` with per-request context and a single D1 database. Contracts are shared as code between server and browser.

**Key Characteristics:**

- Three public-facing Workers (`apps/web`, `apps/members`, `apps/admin`) hold no database or provider secrets. Only `apps/api` has them (`infra/src/identity.ts`, `apps/api/src/runtime.ts`).
- Browsers never call the API cross-origin. Every `/api/*` request goes to the site's own origin and is forwarded through the `API` service binding by `forward()` in `packages/site-api/src/forward.ts`.
- The API decides which "site" (`public`, `members`, `admin`) a call comes from using the `x-academy-site` header that only the site Workers set (`apps/api/src/boundary.ts`, `caller()`).
- Website pages in `apps/web/prerender.ts` are written as static HTML at build time; all other website pages and both portals are SSR'd per request by the Worker.
- Single administrator model: roles are only `member` and `admin` (`apps/api/src/session.ts`, `rolesFor()`).
- Effect v4 is used on the API and in `infra`; the sites use plain Promises and Solid signals.

## Layers

**Contracts (shared schemas and route types):**

- Purpose: One definition of the HTTP API, its errors and its prices, used by server and browser.
- Location: `packages/contracts/src/`
- Contains: `api.ts` (`AcademyApi` = `HttpApi.make("academy")` composed of groups), per-domain groups (`identity.ts`, `auth.ts`, `directory.ts`, `invitations.ts`, `orders.ts`, `lessons.ts`, `guests.ts`), `errors.ts`, `offers.ts` (the single price list), `routes.ts` (browser-safe `Route`, `RouteInput`, `RouteOutput`, `Check` types), `answers/{admin,guest,portal}.gen.ts` (generated runtime checks, never hand-edit), `constants.ts` (import this in browser code to avoid bundling Effect).
- Depends on: `effect`.
- Used by: `apps/api`, `packages/portal-ui`, `apps/web/src/lib/request.ts`, `apps/admin/src/client.ts`.

**HTTP boundary (API):**

- Purpose: Turn Requests into service calls and typed answers or failures.
- Location: `apps/api/src/index.ts` (fetch/scheduled entry, `handle()`, `answer()`, `runSchedule()`), `apps/api/src/http.ts` (`HttpApiBuilder.group` handlers for each contract group, `answered()` and `signedIn()` wrappers), `apps/api/src/boundary.ts`, `apps/api/src/limits.ts`, `apps/api/src/authRoutes.ts`.
- Depends on: Contracts, domain services, `site-api` helpers.
- Used by: Cloudflare runtime only.

**Request context and services (API):**

- Purpose: Build dependency-injection services once per environment and supply the signed-in person per request.
- Location: `apps/api/src/http.ts` (`servicesOf()`, `Caller` context tag), `apps/api/src/session.ts` (`Identity` service, `rolesFor()`), `apps/api/src/runtime.ts` (`decodeBindings`, Effect schema for every binding).
- Depends on: `effect` Layers, `Context.Service` classes.
- Used by: Domain layer through `Effect` requirement types (e.g., `Effect.Effect<A, Failure, Services>`).
- Note: services are built with `Layer.mergeAll(...)` and cached in a `WeakMap` keyed by the env object (`servicesOf`). Layers "hold its settings only" so no layer keeps a signed-in person (comment in `http.ts`).

**Domain modules (API):**

- Purpose: Business rules for accounts, orders, lessons, attendance, calendar, mail.
- Location: `apps/api/src/*.ts` (e.g., `lessons.ts`, `orders.ts`, `attendance.ts`, `directory.ts`, `invitations.ts`, `recovery.ts`, `packages.ts`, `series.ts`, `seriesChanges.ts`, `lessonChanges.ts`, `guests.ts`, `availability.ts`, `freeTimes.ts`, `academyTime.ts`, `rules.ts`, `settings.ts`, `resolutions.ts`, `removal.ts`, `adminLessons.ts`, `acceptance.ts`, `attention.ts`, `weekly.ts`), calendar sync in `apps/api/src/calendar/` (`connection.ts`, `google.ts`, `events.ts`, `watch.ts`, `jobs.ts`, `writes.ts`, `payload.ts`).
- Depends on: `db.ts`, `schema/*`, `report.ts`, `secrets.ts`.
- Used by: `http.ts` handlers and `index.ts` `runSchedule()`.
- Convention: a domain module exposes plain `async` functions taking `(env: ApiEnv, actor: Me, ...)`; a matching `Context.Service` class (e.g., `Lessons`, `Orders`, `AttendanceService`, `AdminLessons`) wraps them for the Layer graph. Example: `class Orders extends Context.Service<Orders, OrdersOperations>()("academy/Orders")` in `apps/api/src/orders.ts`.

**Persistence (API):**

- Purpose: Typed SQL over D1 and schema migrations.
- Location: `apps/api/src/db.ts` (`openDb()` returns Drizzle over D1), `apps/api/src/schema/academy.ts` (roles, students, contacts, invitations, attempts, operations, writeGuard, audit, rateLimits, outbox), `apps/api/src/schema/auth.ts` (Better Auth user, session, account, verification), `apps/api/src/schema/lessons.ts` (lessons, slots, calendarJobs, calendarConnection, settlements, introductions, attention), `apps/api/src/schema/orders.ts` (orders, payments, packages, creditEntries, settings), `apps/api/src/batch.ts` (`Write` batching), migrations in `apps/api/migrations/`.
- Depends on: Drizzle ORM, D1 binding `DB`.
- Used by: domain modules.

**Site Workers (web and portals):**

- Purpose: Serve HTML, forward `/api/*`, set security headers, add CSP nonces.
- Location: `apps/web/src/server/middleware.ts` (website), `packages/portal-ui/src/server.ts` (`portalMiddleware(site)` used by `apps/members/src/server/middleware.ts` and `apps/admin/src/server/middleware.ts`), `packages/site-api/src/`.
- Depends on: `site-api`, the `API` binding, `cloudflare:workers` `env`.
- Used by: browsers via the Worker.

**Presentation (sites):**

- Purpose: Solid components and TanStack Router routes.
- Location: `apps/web/src/routes/`, `apps/members/src/routes/`, `apps/admin/src/routes/` (file-based routes; `routeTree.gen.ts` generated, never hand-edit), components in `apps/*/src/components/`, shared portal screens in `packages/portal-ui/src/`, shared primitives in `packages/ui/src/`.
- Depends on: `@bubblychinese/ui`, `@bubblychinese/portal-ui`, `@bubblychinese/contracts` (browser entry), `@solidjs/web`, `@tanstack/solid-router`.

**Infrastructure:**

- Purpose: Declare Cloudflare resources and wire bindings per stage.
- Location: `infra/src/alchemy.run.ts` (stack `bubblychinese-website`), `infra/src/identity.ts` (`platform()`: D1 `Database`, `Api` Worker, `Members` and `Admin` Vite websites, secrets), `infra/src/stage.ts` (`stageOrigins()`, origin and domain checks, rate-limit namespace), `infra/src/worker-first.ts`, `infra/src/migrations.ts`.

## Data Flow

### Primary Request Path (website order or booking, a public API call)

1. Browser submits a form from a component such as `apps/web/src/components/OrderForm.tsx` or `BookingForm.tsx`, which calls the typed client `request` defined in `apps/web/src/lib/request.ts` (`createRequest(answers)` from `packages/portal-ui/src/client.ts`).
2. Request goes to the same origin as `/api/v1/guest/...`; the Worker `apps/web/src/server/middleware.ts` matches `/api/` and calls `forward(event.request, "public", env.SITE_URL, env.API)` (`packages/site-api/src/forward.ts`). It returns 503 if the binding is missing.
3. `forward()` checks `permitted()` (origin and host equal the site origin; non-GET requires same origin; public site only allows `/api/v1/guest/`), copies a fixed header allow-list and sets `x-academy-site`, then calls the API Worker's `fetch`.
4. `apps/api/src/index.ts` `handle()`: `caller()` (`boundary.ts`) validates the header; `isFlood()` (`limits.ts`) applies the `REQUEST_LIMIT` binding; `readBody()` caps size; `answer()` sends `/api/auth/*` to the auth routes and everything else to `handler()` from `apps/api/src/http.ts`.
5. `http.ts` finds the `HttpApiBuilder.group` handler (e.g., `guest` group `placeOrder`, around line 278) and runs it through `answered()`, which supplies services from `servicesOf(env)`, maps `Failure` to `{ _tag, requestId }`, and converts defects to `TemporaryFailure` after `report()` logs only the operation name and tag.
6. The domain function (e.g., `placeOrder()` in `apps/api/src/orders.ts`) uses `openDb(env.DB)` and writes through Drizzle; mail is queued in the `outbox` table.
7. The response is wrapped by `privateResponse()` (`site-api/src/headers.ts`) and returned through the Site Worker with security headers applied.

### Scheduled Work

1. Cloudflare cron `* * * * *` (declared in `infra/src/identity.ts`) invokes `scheduled()` in `apps/api/src/index.ts`.
2. `runSchedule()` runs steps in order: `Schedule.bootstrap`, `Schedule.recoveries`, `Schedule.mail` (`deliverDue()` in `apps/api/src/mail.ts`, only if the `EMAIL` binding exists), `Schedule.cleanUp`, `Schedule.calendarWatch`, `Schedule.calendarJobs`. Each step is isolated with `catchDefect`, so one cannot stop another.

### Portal Read Path (members or admin)

1. Portal page loads via `apps/members/src/app.tsx` / `apps/admin/src/app.tsx`, which creates the router once with `createAppRouter()` in `router.tsx` and keeps it for the visit.
2. Data is requested through `createCached(key, load)` or `createPrivate(load)` from `packages/portal-ui/src/cached.ts` and `private.ts`; both use the typed client, so the API answers are checked against contracts.
3. Links are handled by `followLinks()` (`packages/portal-ui/src/navigation.ts`) and `go()` / `visit()` for session start and end.

### Calendar OAuth Return

1. Google redirects to `/api/auth/callback/google` (`GOOGLE_RETURN` in `apps/api/src/authRoutes.ts`) or to the admin calendar return path; `apps/api/src/index.ts` `answer()` handles these before the general handler.

**State Management:**

- Server: no per-request state outside Effect context; D1 holds durable state; rate limits in `rateLimits` table and the `REQUEST_LIMIT` binding.
- Browser: Solid signals and memos inside components; in-memory answer cache in `packages/portal-ui/src/cached.ts` (TanStack Query core); no browser storage for private data; no global store.

## Key Abstractions

**`AcademyApi` (contract):**

- Purpose: Single description of every endpoint, its schemas and failures.
- Examples: `packages/contracts/src/api.ts`, `packages/contracts/src/orders.ts`, `packages/contracts/src/lessons.ts`.
- Pattern: Effect `HttpApi` groups composed into one API; browser types derive from it in `packages/contracts/src/routes.ts`.

**`ApiEnv` / `ApiBindings`:**

- Purpose: Validated Worker bindings (D1 `DB`, `ORIGINS`, secrets, `EMAIL`, `REQUEST_LIMIT`).
- Examples: `apps/api/src/runtime.ts` (`Bindings` schema and `decodeBindings`), `apps/api/src/index.ts` (`ApiEnv` interface, `environmentOf()` cache).
- Pattern: Effect Schema decode once per bindings object (WeakMap).

**`Failure` and `FAILURE_STATUS`:**

- Purpose: Expected business failures with a tag mapped to an HTTP status.
- Examples: `apps/api/src/failure.ts`, `packages/contracts/src/errors.ts`.
- Pattern: Thrown or yielded as `Effect.fail(new Failure("Forbidden"))`; unexpected errors become `TemporaryFailure` with a request ID.

**`Context.Service` domain services:**

- Purpose: Inject domain operations into handlers and test them with alternative layers.
- Examples: `Lessons` in `apps/api/src/lessons.ts`, `Orders` in `apps/api/src/orders.ts`, `Directory` in `apps/api/src/directory.ts`, `Invitations` in `apps/api/src/invitations.ts`, `Attempts` in `apps/api/src/attempts.ts`.
- Pattern: `Layer` built from `env` in `servicesOf()`.

**`Write` batching:**

- Purpose: Group D1 statements into one atomic `batch`.
- Examples: `apps/api/src/batch.ts`, used by `apps/api/src/lessons.ts` and `apps/api/src/attendance.ts`.

**`createCached` / `createPrivate` (portal data):**

- Purpose: Read API answers in the portal with memory-only caching or without caching for private data.
- Examples: `packages/portal-ui/src/cached.ts`, `packages/portal-ui/src/private.ts`.

**Form checks (anti-bot):**

- Purpose: Require `form: { website, filledMs }` on the three public unauthenticated forms.
- Examples: `apps/api/src/formCheck.ts` (server, `MIN_FILL_MS` 2000), `packages/ui/src/components/formCheck.tsx` (`FormCheckField`, `createFormCheck()`).

## Entry Points

**API Worker:**

- Location: `apps/api/src/worker.ts` (warms up bindings, routes and identity at module load, then re-exports the default from `index.ts`); built by `apps/api/vite.config.ts` to `apps/api/dist/index.js`.
- Triggers: HTTP requests forwarded from sites; the cron `* * * * *`.
- Responsibilities: `fetch` and `scheduled` handlers.

**Public website Worker:**

- Location: `apps/web/src/server/middleware.ts` (middleware), `apps/web/src/document.tsx` (HTML shell), `apps/web/src/server/render-setup.tsx` (per-request memory router and 404 detection). Client entry `apps/web/src/app.tsx`.
- Triggers: All website requests not served as static files (`WORKER_FIRST.public` in `infra/src/worker-first.ts`).
- Responsibilities: Redirects, robots and sitemap, SSR, forwarding `/api/*`.

**Members and admin Workers:**

- Location: `apps/members/src/app.tsx`, `apps/admin/src/app.tsx`; server middleware `apps/*/src/server/middleware.ts` calls `portalMiddleware`; SSR setup `apps/*/src/server/render-setup.tsx`; document `apps/*/src/document.tsx`.
- Triggers: Requests to `members.` and `admin.` hosts (see `infra/src/stage.ts` for host layout).

**Prerender build:**

- Location: `apps/web/prerender.ts` (plugin `bubblychinese:prerender`, pages `/`, `/classes`, `/pricing`, `/about`, `/imprint`, `/privacy`).
- Triggers: `vite build` of `apps/web`.

**Infrastructure stack:**

- Location: `infra/src/alchemy.run.ts` (default export `stack`).
- Triggers: `pnpm dev`, `pnpm --filter @bubblychinese/infra plan | deploy | destroy`.

**Scripts:**

- `scripts/generate-social-assets.ts` (`pnpm generate:social`).

## Architectural Constraints

- **Threading:** Cloudflare Workers single-threaded event loop per isolate. Startup budget comment in `apps/api/src/worker.ts` (25 ms of route and identity work; no network, timers or random values at module load).
- **Global state:** Module-level caches are deliberate: `built` WeakMap in `apps/api/src/http.ts`, `environments` WeakMap in `apps/api/src/index.ts`, `shared` router in `apps/web/src/app.tsx` and `apps/members/src/app.tsx` and `apps/admin/src/app.tsx` (browser only, guarded by `globalThis.window`). Do not add server-side module-level state that holds per-request or per-person data.
- **Circular imports:** Not checked by a tool in this repo. `apps/api/src/http.ts` imports the type `ApiEnv` from `apps/api/src/index.ts`, while `index.ts` imports `handler` from `http.ts`. The back-reference is type-only (`import type`), so it does not create a runtime cycle.
- **Finished pages:** Pages in `apps/web/prerender.ts` must not read request, cookies or current time (`AGENTS.md`).
- **Platform limits:** Free plan CPU limit noted in `apps/api/src/worker.ts`; D1 is the only database.
- **Source-only UI package:** `packages/ui` and `packages/portal-ui` have no build step and are consumed as TypeScript sources through `noExternal` in `apps/web/vite.config.ts` (ssr environment).
- **Security headers in two places:** `apps/web/public/_headers` and `apps/web/src/server/http.ts` (`applySecurityAndCacheHeaders`); portal headers in `apps/*/public/_headers` and `packages/portal-ui/src/server.ts`.

## Anti-Patterns

### Hand-editing generated files

**What happens:** Code or tooling edits `apps/*/src/routeTree.gen.ts` or `packages/contracts/src/answers/*.gen.ts` directly.
**Why it's wrong:** Both are regenerated (`@tanstack/router-plugin` during dev and build; `vitest run tests/answers.test.ts -u` in `apps/api`), so manual edits are lost or cause drift.
**Do this instead:** Change the source (route file, or contract in `packages/contracts/src/`) and regenerate. See `packages/contracts/src/answers/` and `apps/web/src/routes/`.

### Putting business logic into a site Worker

**What happens:** Logic that needs the database or provider secrets is added to `apps/web/src/server/` or to `packages/portal-ui/src/server.ts`.
**Why it's wrong:** Only `apps/api` receives database and provider secrets (`infra/src/identity.ts`, `apps/api/src/runtime.ts`). Site Workers have no `DB`.
**Do this instead:** Add an endpoint in `packages/contracts/src/` and a handler group in `apps/api/src/http.ts`, with the logic in a domain module under `apps/api/src/`.

### Logging request details from the API

**What happens:** `console.log` or error messages with addresses, IDs or provider responses.
**Why it's wrong:** Logs must hold only an `OperationName` and a failure tag (`apps/api/src/report.ts`); `console` is a lint error.
**Do this instead:** Call `report(name, tag)` or `reportNow(name, tag)` from `apps/api/src/report.ts`.

### Module-level state holding a signed-in person

**What happens:** A service Layer or module variable stores the current `Me` or request.
**Why it's wrong:** One Worker isolate serves many people; `apps/api/src/http.ts` supplies the caller per request through the `Caller` tag.
**Do this instead:** Pass `actor: Me` as an argument (as in `lessons.ts`, `orders.ts`) or read it from `Caller` inside the Effect.

## Error Handling

**Strategy:** Typed failures for expected outcomes, one generic answer for unexpected errors, and private logs with a request ID.

**Patterns:**

- Expected failures: `Failure` tags mapped to statuses via `FAILURE_STATUS` (`apps/api/src/index.ts` `failureStatus()`, `packages/contracts/src/errors.ts`).
- Unexpected defects: `answered()` in `apps/api/src/http.ts` reports with `report()` and returns `TemporaryFailure` plus a `crypto.randomUUID()` request ID.
- Unconfirmed writes: `Unconfirmed` maps to `Conflict` with warnings (`apps/api/src/failure.ts`).
- Scheduled steps: `Effect.catchDefect` per step in `runSchedule()`.
- Website and portal client: `Result<T>` values and `failureMessage()` (`packages/portal-ui/src/messages.ts`).

## Cross-Cutting Concerns

**Logging:** API uses `report()` / `reportNow()` with closed `OperationName` list (`apps/api/src/report.ts`); tests use `captureLogs()` (`apps/api/tests/logs.ts`). Request logs are off for Workers (`invocationLogs: false` in `infra/src/stage.ts`).

**Validation:** Effect Schema on the API (contracts, `runtime.ts`); generated runtime checks in the browser (`packages/contracts/src/answers/*.gen.ts`, `Check` type in `packages/contracts/src/routes.ts`); anti-bot checks in `apps/api/src/formCheck.ts`.

**Authentication:** Better Auth in `apps/api/src/auth.ts` with sessions in D1 (`apps/api/src/schema/auth.ts`), site-scoped auth secrets (`MEMBERS_AUTH_SECRET`, `ADMIN_AUTH_SECRET`), roles resolved by `rolesFor()` in `apps/api/src/session.ts`, Google sign-in in `apps/api/src/authRoutes.ts`. The public site has no accounts.

**Rate limiting and floods:** `REQUEST_LIMIT` Cloudflare rate-limit binding (`infra/src/identity.ts`) checked in `apps/api/src/limits.ts`; per-person limits stored in the `rateLimits` table (`apps/api/src/schema/academy.ts`).

**Content security:** Per-request CSP nonce for SSR pages (`apps/web/src/server/middleware.ts`, `packages/portal-ui/src/server.ts`); hash-based CSP for prerendered pages (`apps/web/prerender.ts`).

---

_Architecture analysis: 2026-12-26_
