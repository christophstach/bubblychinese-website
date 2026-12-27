---
last_mapped_commit: 1f9f815b3ba325a60e979f20dbfda993138d0b84
last_mapped_at: 2026-12-26
---

# Codebase Structure

**Analysis Date:** 2026-12-26

## Directory Layout

```
bubblychinese-website/
├── apps/
│   ├── web/              # Public marketing site Worker (SSR + prerendered pages), @bubblychinese/web
│   ├── members/          # Student portal Worker (members. host), @bubblychinese/members
│   ├── admin/            # Admin portal Worker (admin. host), @bubblychinese/admin
│   └── api/              # Private API Worker, D1, Drizzle, Effect HttpApi, @bubblychinese/api
├── packages/
│   ├── contracts/        # Browser-safe API schemas, routes, errors, price list, generated answer checks
│   ├── portal/           # Shared portal logic without UI: fetch client, session, cache, middleware
│   ├── site-api/         # Same-origin /api forwarder to the API binding
│   └── ui/               # Source-only UI primitives, tokens and fonts CSS
├── infra/                # Alchemy v2 Cloudflare stack, stage config, migrations copy
├── tests/
│   └── identity/         # Playwright account journeys against built Workers
├── scripts/              # generate-social-assets.ts and its tsconfig
├── lint/                 # Unchanged copy of default-stack lint rules (never edit or format)
├── assets/social/        # Source and generated social assets (README.md tracked)
├── docs/superpowers/     # Design specs and implementation plans (dated filenames)
├── .github/workflows/    # ci.yml, deploy.yml
├── DESIGN.md             # Visual design system specification (validated by designmd lint)
├── AGENTS.md             # Instructions for AI coding agents
├── pnpm-workspace.yaml   # Workspace globs: apps/*, packages/*, infra, tests/*
├── package.json          # Root scripts (build, lint, test, check)
├── tsconfig.base.json    # Shared strict TypeScript config
├── .oxlintrc.json        # Linter config (extends lint/type-safety.json)
└── .oxfmtrc.json         # Formatter config
```

Generated or ignored at build time (listed in `.gitignore`): `node_modules/`, `dist/` (e.g., `apps/api/dist/index.js`, `apps/web/dist/`), `.alchemy/`, `.wrangler/`, `.worktrees/`, `coverage/`, `test-results/`, `playwright-report/`.

## Directory Purposes

**`apps/web/`:**

- Purpose: Public website Worker. Pages, components, SEO, static assets, prerender.
- Contains: TanStack Solid routes, components, content data, SSR server files, styles, public static files, tests.
- Key files: `apps/web/src/routes/__root.tsx`, `apps/web/src/router.tsx`, `apps/web/src/app.tsx`, `apps/web/src/document.tsx`, `apps/web/src/server/middleware.ts`, `apps/web/src/server/http.ts`, `apps/web/src/server/render-setup.tsx`, `apps/web/src/data/content.ts`, `apps/web/prerender.ts`, `apps/web/vite.config.ts`, `apps/web/public/_headers`.

**`apps/web/src/routes/`:**

- Purpose: File-based routes; `routeTree.gen.ts` next to it is generated.
- Contains: `__root.tsx`, `index.tsx`, `classes.tsx`, `pricing.tsx`, `about.tsx`, `imprint.tsx`, `privacy.tsx`, `buy.$id.tsx` (order a package, not indexed), `book.$kind.tsx` (book a call or trial, not indexed), `booking.tsx` (visitor booking opened by private link, not indexed).

**`apps/web/src/components/`:**

- Purpose: Website components.
- Contains: `SiteHeader.tsx`, `SiteFooter.tsx`, `AskInes.tsx`, `BookingCta.tsx`, `BookingForm.tsx`, `ManageBooking.tsx`, `OrderForm.tsx`, `PricingGrid.tsx`, `WaveDivider.tsx`, `YouTubeFacade.tsx`.

**`apps/web/src/lib/`:**

- Purpose: Website helpers.
- Contains: `env.ts` (`VITE_*` getters such as `getMembersUrl()`), `request.ts` (typed client `request` from `createRequest(answers)`), `order.ts`, `visits.ts` (visitor bookings, loaded only by booking pages), `visit-text.ts`, `seo.ts` (`usePageSeo`, `createBreadcrumbJsonLd`), `seo-meta.ts`, `site-origin.tsx`, `site-url.ts`, `assets.ts`.

**`apps/web/src/styles/`:**

- Purpose: Website CSS: `app.css` (imported in `__root.tsx`), `layout.css`, `sections.css`, `pages.css`.

**`apps/web/tests/`:**

- Purpose: Vitest suites for the website (`*.test.ts(x)`, `*.dom.test.tsx`, `*.hydrate.test.tsx`) plus helpers (`idProbe.tsx`, `idProbePlugin.ts`, `serve.ts`, `renderSsrDocument.tsx`, `setup-dom.ts`, `visits.ts`).

**`apps/members/`:**

- Purpose: Student portal Worker (`members.` host).
- Contains: `src/routes/` (`login.tsx`, `activate.tsx`, `recover.tsx`, `reset.tsx`, `index.tsx`, `lessons.tsx`, `book.tsx`, `settings.tsx`, `__root.tsx`), `src/components/` (`BookLesson.tsx`, `MyLessons.tsx`, `MyPackages.tsx`, `MoveForm.tsx`, `CancelForm.tsx`, `WeeklyForm.tsx`, `ExpiryNotice.tsx`, `session.ts`), `src/server/middleware.ts` (calls `portalMiddleware("members")`), `src/app.tsx`, `src/router.tsx`, `src/document.tsx`, `tests/`.

**`apps/admin/`:**

- Purpose: Admin portal Worker (`admin.` host), for Ines.
- Contains: `src/routes/` (`index.tsx` today view, `students.*.tsx`, `orders.*.tsx`, `lessons.*.tsx`, `hours.tsx`, `academy.tsx`, `settings.tsx`, `login.tsx`, `activate.tsx`, `recover.tsx`, `reset.tsx`, `__root.tsx`), `src/components/` (about 40 files, e.g., `Today.tsx`, `StudentDetail.tsx`, `OrderDetail.tsx`, `LessonDetail.tsx`, `PaymentForm.tsx`, `CalendarPanel.tsx`, `HoursForm.tsx`, `money.ts`, `messages.ts`), `src/client.ts`, `src/server/middleware.ts`, `tests/`.

**`apps/api/`:**

- Purpose: Private API Worker. The only component with the database and provider secrets.
- Contains: `src/` domain modules and Effect HttpApi handlers, `src/schema/` Drizzle tables, `migrations/` SQL, `tests/` Vitest suites, Vite config for the Worker build.
- Key files: `src/worker.ts` (Worker entry, startup warm-up), `src/index.ts` (`fetch`, `scheduled`, `handle`, `runSchedule`), `src/http.ts` (HttpApi group handlers and service layers), `src/runtime.ts` (binding schema), `src/db.ts` (`openDb`), `src/report.ts` (logging), `src/session.ts` (`Identity`, `rolesFor`), `src/auth.ts` (Better Auth), `src/authRoutes.ts`, `src/boundary.ts`, `src/mail.ts`, `src/outbox.ts`, `src/calendar/`, `drizzle.config.ts`, `vite.config.ts`.

**`apps/api/src/schema/`:**

- Purpose: Drizzle `sqliteTable` definitions.
- Contains: `academy.ts` (roles, students, contacts, invitations, attempts, operations, writeGuard, audit, rateLimits, outbox), `auth.ts` (user, session, account, verification), `lessons.ts` (lessons, slots, calendarJobs, calendarConnection, settlements, introductions, attention), `orders.ts` (orders, payments, packages, creditEntries, settings).

**`apps/api/migrations/`:**

- Purpose: Drizzle Kit migrations, each in its own directory with `migration.sql` and `snapshot.json`.
- Contains: `20261223054026_identity/`, `20261223094700_orders/`, `20261223113850_lessons/`, `20261225053529_removal/`, `20261225133100_unused/`. Migrations are copied to flat names by `infra/src/migrations.ts`.

**`apps/api/tests/`:**

- Purpose: API tests. `*.unit.test.ts` are fast Node tests. Other files run in Node with SQLite, or in workerd with `--mode workerd` (`test:d1`).
- Contains: suites such as `booking.test.ts`, `orders.test.ts`, `payments.test.ts`, `weekly.unit.test.ts`, `weekly.exhaustive.test.ts`, `watch.test.ts`, `answers.test.ts`, and helpers such as `worker.ts`, `localD1.ts`, `logs.ts`, `fixture.ts`, `academy.ts`, `google.ts`.

**`apps/api/dist/`:**

- Purpose: Build output of `vite build` for the Worker (`index.js`). Ignored by git.

**`packages/contracts/`:**

- Purpose: API contract shared by server and browser.
- Contains: `src/api.ts` (`AcademyApi`), `src/routes.ts` (browser route types), `src/constants.ts` (browser-safe), `src/offers.ts` (the only price list), `src/errors.ts`, `src/client.ts`, `src/shape.ts`, per-domain groups (`accounts.ts`, `auth.ts`, `booking.ts`, `directory.ts`, `guests.ts`, `identity.ts`, `invitations.ts`, `lessons.ts`, `orders.ts`), and generated `src/answers/admin.gen.ts`, `guest.gen.ts`, `portal.gen.ts`.
- Import rule: browser code imports `@bubblychinese/contracts/constants` or type-only paths to avoid bundling Effect.

**`packages/portal/`:**

- Purpose: Portal logic without UI, also used by the website. Never imports `@bubblychinese/ui`.
- Key files: `src/client.ts` (`createRequest`, `portalClient`), `src/session.ts`, `src/cached.ts` (`createCached`), `src/private.ts` (`createPrivate`), `src/navigation.ts` (`followLinks`, `go`, `visit`), `src/lessons.ts`, `src/messages.ts`, `src/server.ts` (`portalMiddleware`), `src/index.ts` (barrel).
- Subpath exports used by apps: `@bubblychinese/portal/client`, `/navigation`, `/server`.

**`packages/ui/`:**

- Purpose: The only UI package. Source-only primitives, the screens both portals share, and styles. No build step.
- Shared portal screens: `src/portal/` (`SignedInPage.tsx`, `SignedOutPage.tsx`, `AuthForms.tsx`, `Settings.tsx`, `LessonList.tsx`, `series.ts`, `SeriesParts.tsx`, `PortalDocument.tsx`, `portal.css`), exported as `@bubblychinese/ui/portal`, `/portal.css` and `/document`.
- Contains: `src/components/` (`Accordion.tsx`, `Badge.tsx`, `BobaMascot.tsx`, `Card.tsx`, `LinkBox.tsx`, `SectionHeader.tsx`, `TimePicker.tsx`, `Timeline.tsx`, `buttonClasses.ts`, `fields.tsx`, `formCheck.tsx`, `createProblem.ts`, `copy.ts`), `src/time.ts`, `src/tokens.css`, `src/components.css`, `src/fonts.css`, `src/assets/boba-mascot-sprite.svg`, `src/assets.d.ts`, `src/index.ts`.

**`packages/site-api/`:**

- Purpose: Forward same-origin `/api/*` from the site Workers to the API binding and enforce origin rules.
- Contains: `src/forward.ts` (`forward`, `permitted`), `src/headers.ts` (`privateResponse`), `src/body.ts` (`readBody`, `refusal`), `src/index.ts`, `tests/forward.unit.test.ts`.

**`infra/`:**

- Purpose: Deployment and local development stack.
- Contains: `src/alchemy.run.ts` (stack default export), `src/identity.ts` (`platform()`, secrets, D1, API, portals), `src/stage.ts` (`stageOrigins()`, `OBSERVABILITY`, rate-limit namespace), `src/worker-first.ts`, `src/migrations.ts`, `tests/identity.test.ts`, `README.md` (section 6 for required configuration), `.alchemy/` (state, logs and copied migrations; `.gitignore` lists `.alchemy/`).

**`tests/identity/`:**

- Purpose: Playwright end-to-end account journeys on phone and desktop, run against built Workers.
- Contains: `*.spec.ts` (`access`, `activation`, `lessons`, `orders`, `website`), `academy.ts`, `fixtures.ts`, `playwright.config.ts`, `package.json` (`@bubblychinese/identity-tests`).

**`scripts/`:**

- Purpose: Root-level tooling. `generate-social-assets.ts` writes `assets/social/` images with sharp and Chrome.

**`lint/`:**

- Purpose: Lint rule files. `type-safety.json`, `stack-plugin.js`. Never edit or format.

**`docs/superpowers/`:**

- Purpose: Dated design specs (`specs/`) and implementation plans (`plans/`) in `YYYY-MM-DD-<topic>` form; plus `default-stack-verification.md` and `identity-staging-checklist.md`.

**`.github/workflows/`:**

- Purpose: `ci.yml` (format, lint, design lint, typecheck, test, test:d1, build, test:identity on Node 24) and `deploy.yml` (stage deploys via `alchemy deploy`).

## Key File Locations

**Entry Points:**

- `apps/api/src/worker.ts`: API Worker module entry (warm-up, then re-export).
- `apps/api/src/index.ts`: API `fetch` and `scheduled` handlers.
- `apps/web/src/server/middleware.ts`: website Worker middleware.
- `apps/members/src/server/middleware.ts`, `apps/admin/src/server/middleware.ts`: portal middleware (call `portalMiddleware`).
- `apps/web/src/app.tsx`, `apps/members/src/app.tsx`, `apps/admin/src/app.tsx`: browser app roots.
- `infra/src/alchemy.run.ts`: infrastructure stack.

**Configuration:**

- `pnpm-workspace.yaml`: workspace globs and build allow-list.
- `tsconfig.base.json`: strict TypeScript settings; each workspace has its own `tsconfig.json`.
- `.oxlintrc.json`, `.oxfmtrc.json`: lint and format.
- `apps/*/vite.config.ts`, `apps/*/vitest.config.ts`: build and test configs.
- `apps/api/drizzle.config.ts`: Drizzle Kit configuration.
- `apps/web/src/vite-env.d.ts`, `apps/*/src/vite-env.d.ts`: `ImportMetaEnv` typing for `VITE_*`.
- `apps/*/public/_headers`: static asset headers.
- `renovate.json`, `paseo.json`: tool configuration at repo root.

**Core Logic (API):**

- `apps/api/src/lessons.ts`: lesson booking, holds, reservations, times.
- `apps/api/src/orders.ts`: order placement, confirmation, cancellation.
- `apps/api/src/attendance.ts`: marking, settling, undoing lessons.
- `apps/api/src/directory.ts`: students and contacts.
- `apps/api/src/invitations.ts`, `apps/api/src/recovery.ts`: activation and recovery links.
- `apps/api/src/series.ts`, `apps/api/src/seriesChanges.ts`, `apps/api/src/lessonChanges.ts`: weekly series and changes.
- `apps/api/src/calendar/`: Google Calendar connection, events and jobs.
- `apps/api/src/mail.ts`, `apps/api/src/outbox.ts`: mail outbox and delivery.
- `apps/api/src/weekly.ts`, `apps/api/src/availability.ts`, `apps/api/src/freeTimes.ts`, `apps/api/src/academyTime.ts`: scheduling rules.

**Core Logic (Website):**

- `apps/web/src/data/content.ts`: shared copy and data (`SITE_META`, `INES_PROFILE`, `HOME_PATHWAYS`, `CLASS_TOPICS`, `PRICING_TIERS`, `TESTIMONIALS`, `FAQS`).
- `apps/web/src/server/http.ts`: headers, CSP, redirects, `SITEMAP_PATHS`, robots and sitemap builders.

**Contracts:**

- `packages/contracts/src/api.ts`: API definition.
- `packages/contracts/src/offers.ts`: price list shared with the website.
- `packages/contracts/src/answers/*.gen.ts`: generated checks (never hand-edit).

**Testing:**

- `apps/web/tests/`, `apps/members/tests/`, `apps/admin/tests/`: site suites.
- `apps/api/tests/`: API suites and helpers.
- `packages/site-api/tests/`: forwarder unit tests.
- `tests/identity/`: browser journeys.

## Naming Conventions

**Files:**

- Route files (TanStack): lowercase path segments with dots for params, e.g., `book.$kind.tsx`, `buy.$id.tsx`, `students.$id.tsx`, `lessons.new.tsx`. `$` marks a param.
- Solid components: PascalCase `.tsx`, one component per file, e.g., `SiteHeader.tsx`, `BookingForm.tsx` (`apps/web/src/components/`, `apps/admin/src/components/`).
- Domain modules in the API: camelCase `.ts`, named by domain noun, e.g., `lessonChanges.ts`, `seriesChanges.ts`, `formCheck.ts`.
- Helpers for text or formatting paired with components: `*Text.ts` or plain noun, e.g., `changeText.ts`, `attentionText.ts`, `money.ts`, `messages.ts`, `visit-text.ts` (website uses kebab-case in `lib/`).
- Test files: `*.test.ts(x)` default; `*.unit.test.ts` for fast Node tests; `*.dom.test.tsx` for jsdom; `*.hydrate.test.tsx` for real dev-server hydration; `*.exhaustive.test.ts` for sweeps; `*.spec.ts` for Playwright.
- Test helpers without the `.test` suffix: `fixture.ts`, `worker.ts`, `logs.ts`, `setup-dom.ts`.
- Generated files: `routeTree.gen.ts`, `*.gen.ts`.
- Migrations: `YYYYMMDDHHMMSS_<name>/migration.sql` with `snapshot.json`.
- Specs and plans: `docs/superpowers/{specs,plans}/YYYY-MM-DD-<topic>.md`.
- Mixed naming: `lib/seo.ts` and `lib/seo-meta.ts` (website, kebab-case); `apps/api/src/authRoutes.ts` (camelCase). Follow the neighbouring files.

**Directories:**

- Workspaces: `apps/<site>`, `packages/<name>` lowercase, hyphenated for multi-word (`portal`, `site-api`, `contracts`).
- Source: `src/` in every workspace; tests in `tests/`.
- API domain: flat in `apps/api/src/`, with subfolders only for `schema/` and `calendar/`.

**Packages:**

- Scope `@bubblychinese/<name>` (e.g., `@bubblychinese/contracts`, `@bubblychinese/portal`, `@bubblychinese/ui`, `@bubblychinese/site-api`, `@bubblychinese/web`, `@bubblychinese/members`, `@bubblychinese/admin`, `@bubblychinese/api`, `@bubblychinese/infra`, `@bubblychinese/identity-tests`).

**CSS classes:**

- BEM with `bc-` prefix, e.g., `.bc-font-cjk`, documented in `AGENTS.md`. Cascade layers `reset, tokens, base, components, layout`.

## Where to Add New Code

**New public website page:**

- Route: `apps/web/src/routes/<name>.tsx` (run dev or build to regenerate `apps/web/src/routeTree.gen.ts`; never hand-edit it).
- Components: `apps/web/src/components/<Name>.tsx`.
- Shared copy: `apps/web/src/data/content.ts`.
- Must call `usePageSeo()` from `apps/web/src/lib/seo.ts`. If the page is static (no request or time dependency), add it to `PAGES` in `apps/web/prerender.ts`. If it is an indexed public route, add it to `SITEMAP_PATHS` in `apps/web/src/server/http.ts`.
- Tests: `apps/web/tests/<name>.test.tsx` and `apps/web/tests/a11y.test.tsx` covers all routes.

**New portal page (members or admin):**

- Route: `apps/members/src/routes/<name>.tsx` or `apps/admin/src/routes/<name>.tsx`.
- Shared screen: `packages/ui/src/portal/<Name>.tsx` when both portals need it; export it from `packages/ui/src/portal/index.ts`.
- Site-specific components: `apps/members/src/components/` or `apps/admin/src/components/`.
- Tests: `apps/<site>/tests/<name>.dom.test.tsx`.

**New API endpoint:**

- Contract: add the endpoint to the group in `packages/contracts/src/<domain>.ts` (groups are composed in `packages/contracts/src/api.ts`).
- Handler: add the `handlers.handle(...)` entry in the matching `HttpApiBuilder.group` in `apps/api/src/http.ts`.
- Logic: domain module in `apps/api/src/<domain>.ts` (new file when a new domain).
- Service: if it needs a new service, add a `Context.Service` class and include its `.layer(env)` in `servicesOf()` in `apps/api/src/http.ts`.
- Operation name: add to the closed `OperationName` list in `apps/api/src/report.ts`.
- Regenerate checks: `pnpm --filter @bubblychinese/api exec vitest run tests/answers.test.ts -u`.
- Tests: `apps/api/tests/<domain>.test.ts`; use fixtures from `apps/api/tests/fixture.ts` and `apps/api/tests/worker.ts`.

**New database table or column:**

- Schema: `apps/api/src/schema/<domain>.ts`.
- Migration: generate with Drizzle Kit (`apps/api/drizzle.config.ts`) into `apps/api/migrations/<timestamp>_<name>/`. Keep `infra/src/migrations.ts` in mind for mapping of the deployed names.
- Tests: `apps/api/tests/migrationHistory.test.ts`, `apps/api/tests/database.test.ts`.

**New scheduled task:**

- Add a step to `runSchedule()` in `apps/api/src/index.ts` (with an `OperationName`).

**New shared browser component (portal):**

- `packages/ui/src/portal/` (needs portal logic, used by both portals), `apps/<app>/src/components/` (used by one app) or `packages/ui/src/components/` (general primitive, no portal logic).

**New shared API-to-browser type:**

- `packages/contracts/src/` (keep browser-safe exports in `constants.ts` or type-only `routes.ts` paths).

**New infrastructure resource or binding:**

- `infra/src/identity.ts` (`platform()`) for API or portal resources; `infra/src/alchemy.run.ts` for the website; `infra/src/stage.ts` for origins and stage rules.

**Utilities:**

- Website helpers: `apps/web/src/lib/`.
- API helpers: `apps/api/src/` (domain-specific) or `apps/api/src/batch.ts`/`db.ts` (persistence helpers).
- Portal helpers: `packages/portal/src/`.
- UI helpers: `packages/ui/src/`.

## Special Directories

**`apps/*/src/routeTree.gen.ts`:**

- Purpose: Route tree generated by `@tanstack/router-plugin`.
- Generated: Yes (dev and build).
- Committed: Yes.

**`packages/contracts/src/answers/`:**

- Purpose: Generated runtime checks for each contract, one per site (`admin.gen.ts`, `guest.gen.ts`, `portal.gen.ts`).
- Generated: Yes (`vitest run tests/answers.test.ts -u` in `apps/api`).
- Committed: Yes.

**`apps/*/dist/`, `apps/api/dist/`:**

- Purpose: Vite build output.
- Generated: Yes.
- Committed: No (`dist/` in `.gitignore`).

**`apps/api/migrations/`:**

- Purpose: Source of truth for D1 schema history.
- Generated: Yes, by Drizzle Kit, but edited only through regeneration.
- Committed: Yes.

**`infra/.alchemy/`:**

- Purpose: Alchemy state, logs and migration copies.
- Generated: Yes.
- Committed: No (`.alchemy/` is in `.gitignore`).

**`.planning/`:**

- Purpose: GSD planning artifacts. `.planning/codebase/` holds these maps.
- Generated: Yes.
- Committed: Not by this mapping; the orchestrator handles git.

**`node_modules/`:**

- Purpose: Installed workspace packages.
- Generated: Yes.
- Committed: No.

**`tests/identity/test-results/`:**

- Purpose: Playwright output.
- Generated: Yes.
- Committed: No (`test-results/` is in `.gitignore`).

---

_Structure analysis: 2026-12-26_
