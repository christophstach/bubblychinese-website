# AGENTS.md

Instructions for AI coding agents working in `bubblychinese-website` — a pnpm monorepo for the Bubbly Chinese Academy marketing site deployed to Cloudflare Workers.

## Commands

CI uses Node 24 (`>=22`) and the repository pins `pnpm@12.29.0`. Run from repo root unless filtered.

```bash
pnpm install                  # Install workspace dependencies & run effect-tsgo patch
pnpm dev                      # Start Alchemy local dev (workerd + Vite HMR via @bubblychinese/infra)
pnpm dev:web                  # Start standalone @bubblychinese/web Vite dev server
pnpm build                    # Build apps/web, apps/members, apps/admin and apps/api (Vite 8 -> apps/*/dist/)
pnpm lint                     # oxlint --deny-warnings (zero warnings allowed)
pnpm lint:design              # designmd lint --format markdown DESIGN.md (@google/design.md)
pnpm format                   # oxfmt --write .
pnpm format:check             # oxfmt --check .
pnpm typecheck                # Check all workspaces, then scripts/tsconfig.json (patched tsc)
pnpm test:unit                # Fast Node tests across participating workspaces
pnpm test                     # Full Vitest suites including unit, exhaustive, SQLite, SSR, DOM and hydration
pnpm generate:social          # Regenerate assets/social/, OG JPEGs and favicon.ico with sharp and Chrome
pnpm test:identity            # Account journeys in a real browser against the built Workers. Run pnpm build first
pnpm check                    # Full CI gate: format:check && lint && lint:design && typecheck && test && build
```

For social assets, set `CHROME_BIN` if Chrome is outside `/usr/bin/google-chrome`. Generation is separate from `pnpm check`.

Package-filtered commands

```bash
pnpm --filter @bubblychinese/web preview      # Preview production build
pnpm --filter @bubblychinese/web test         # Run apps/web/tests/*.test.{ts,tsx} (Vitest via vitest.config.ts)
pnpm --filter @bubblychinese/api test:d1      # Run the API tests on the real D1 in workerd (slow, CI does it). `test` uses SQLite in Node
pnpm --filter @bubblychinese/ui typecheck     # Typecheck @bubblychinese/ui
pnpm --filter @bubblychinese/infra typecheck  # Typecheck @bubblychinese/infra
pnpm --filter @bubblychinese/infra dev        # Run local Cloudflare Workers dev via alchemy dev (workerd)
pnpm --filter @bubblychinese/infra plan       # Dry-run Cloudflare Workers diff (builds apps/web via Website.Vite)
pnpm --filter @bubblychinese/infra deploy     # Deploy to Cloudflare Workers (NEVER run without explicit user confirmation)
pnpm --filter @bubblychinese/infra destroy    # Tear down Cloudflare Workers (NEVER run without explicit user confirmation)
```

Name small, deterministic Node tests `*.unit.test.ts`. Keep database, network, filesystem, build, server, DOM and browser setup out of these files. In a new participating workspace, add `"test:unit": "vitest run .unit.test.ts"`. Keep every suite in normal Vitest discovery. API workerd mode skips the Node unit files and the exhaustive weekly sweep.

```bash
pnpm --filter @bubblychinese/api exec vitest watch tests/weekly.unit.test.ts
pnpm --filter @bubblychinese/api exec vitest run tests/weekly.exhaustive.test.ts
```

Always run `pnpm check` before concluding code changes. For changes to accounts or the portals, run `pnpm test:identity` after it.
Install its browser once with `pnpm --filter @bubblychinese/identity-tests exec playwright install --only-shell chromium`.

## Architecture & Source of Truth

Workspaces (`pnpm-workspace.yaml`): `apps/*`, `packages/*`, `infra`, `tests/*`.

| Path                                   | Responsibility                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DESIGN.md`                            | Project-wide visual design system specification (tokens, typography, layout, elevation, shapes, motion, voice, components, do's & don'ts), validated by `@google/design.md`                                                                                                                                                                                                                                                                                                                                   |
| `apps/web/src/data/content.ts`         | Shared site content: `SITE_META`, `INES_PROFILE`, `HOME_PATHWAYS`, `CLASS_TOPICS`, `APP_MENTION`, `PRICING_TIERS`, `TESTIMONIALS`, `FAQS`                                                                                                                                                                                                                                                                                                                                                                     |
| `apps/web/src/routes/`                 | File-based TanStack Router routes: `__root.tsx`, `index.tsx`, `classes.tsx`, `pricing.tsx`, `about.tsx`, `buy.$id.tsx` (orders a package, not indexed), `book.$kind.tsx` (books a call or trial, not indexed), `booking.tsx` (a visitor's booking, opened by the private link, not indexed), `imprint.tsx`, `privacy.tsx`                                                                                                                                                                                     |
| `apps/web/src/routeTree.gen.ts`        | Auto-generated route tree — **never hand-edit**                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `apps/web/src/components/`             | App components: `SiteHeader`, `SiteFooter`, `AskInes`, `BookingCta`, `BookingForm`, `ManageBooking`, `OrderForm`, `PricingGrid`, `WaveDivider`, `YouTubeFacade`                                                                                                                                                                                                                                                                                                                                               |
| `apps/web/src/lib/`                    | `assets.ts`, `env.ts` (`VITE_*` getters), `seo.ts` (`usePageSeo`, `createBreadcrumbJsonLd`), `seo-meta.ts`, `site-origin.tsx`, `visits.ts` (visitor bookings; only the booking pages load it), `visit-text.ts`                                                                                                                                                                                                                                                                                                |
| `apps/web/src/server/middleware.ts`    | `StartMiddleware`: 308 legacy route redirects (`/courses` -> `/classes`, `/book` -> `/pricing`) and trailing-slash redirects, `/robots.txt`, `/sitemap.xml`, per-request CSP nonce (`event.nonce`), security/cache headers                                                                                                                                                                                                                                                                                    |
| `apps/web/src/server/http.ts`          | `readRuntimeEnv` (`cloudflare:workers` `env`), `createCspNonce`, strict nonce CSP & security/cache headers (`applySecurityAndCacheHeaders`), `buildLegacyRouteRedirect`, hardcoded `SITEMAP_PATHS` / `SITEMAP_LASTMOD`, `robots.txt` / `sitemap.xml` builders                                                                                                                                                                                                                                                 |
| `apps/web/src/server/render-setup.tsx` | Per-request SSR memory-history router + HTTP 404 detection                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `apps/web/src/document.tsx`            | HTML shell, `?url` preloads for `@fontsource-variable/fraunces` & `plus-jakarta-sans` (`latin` subsets)                                                                                                                                                                                                                                                                                                                                                                                                       |
| `apps/web/src/styles/`                 | `app.css` (imported in `__root.tsx`), `layout.css`, `sections.css`, `pages.css`                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `apps/web/prerender.ts`                | Build step that writes `/`, `/classes`, `/pricing`, `/about`, `/imprint` and `/privacy` as finished HTML files. Cloudflare serves them without running the Worker. Their CSP names the scripts by hash and goes into the built `_headers`                                                                                                                                                                                                                                                                     |
| `apps/web/public/_headers`             | Cache and security headers for static assets                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `packages/ui` (`@bubblychinese/ui`)    | Source-only UI primitives (`buttonClasses`, `Card`, `Badge`, `SectionHeader`, `Accordion`, `BobaMascot`, form fields, `LinkBox`) + CSS exports (`./tokens.css`, `./components.css`, `./fonts.css` with `latin` + `latin-ext` `@font-face` rules; the fonts lack third-tone letters such as `ǎ` and `ǐ`)                                                                                                                                                                                                       |
| `apps/members/`                        | Private student portal (`members.` host): login, activation, recovery, profile, settings. Neutral SSR shell, no student data in HTML. Own `routeTree.gen.ts` — **never hand-edit**.                                                                                                                                                                                                                                                                                                                           |
| `apps/admin/`                          | Private admin portal (`admin.` host) for Ines: today's tasks, students, invitation and password reset links to copy, suspension, orders, payments, lessons (book, move, cancel, mark, settle, undo a payment), used calls and trials per address, hours, payment details, settings. Same rules as `apps/members`.                                                                                                                                                                                             |
| `apps/api/`                            | Private API Worker: Effect HttpApi, Better Auth, orders, lesson credits, Drizzle/D1 migrations, mail outbox. Only this Worker gets database and provider secrets                                                                                                                                                                                                                                                                                                                                              |
| `packages/contracts`                   | Browser-safe API schemas and failures. Import `./constants` in browser code to avoid bundling Effect. `./offers` holds the only price list, which the website and the API share. Browser code calls the API with `createRequest()` from `@bubblychinese/portal-ui/client`, which checks routes, input and answers against these contracts. After changing an answer, regenerate `src/answers/*.gen.ts` with `pnpm --filter @bubblychinese/api exec vitest run tests/answers.test.ts -u` — **never hand-edit** |
| `packages/portal-ui`                   | Screens, fetch client, document and middleware shared by the student and admin portals. The website's booking pages use its time picker                                                                                                                                                                                                                                                                                                                                                                       |
| `packages/site-api`                    | Forwards same-origin `/api/*` from the site Workers over a private binding                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `tests/identity/`                      | Playwright account journeys on phone and desktop. Also covers an order from the website to the lessons in the portal. Runs the three built sites and the built API with an empty D1 and a simulated Google                                                                                                                                                                                                                                                                                                    |
| `infra/src/alchemy.run.ts`             | Alchemy v2 Cloudflare Workers deployment via `Cloudflare.Website.Vite` (`rootDir: "../apps/web"`, `nodejs_compat`, `runWorkerFirst` from `infra/src/worker-first.ts`) and `Cloudflare.state()` (`localState()` in `alchemy dev`)                                                                                                                                                                                                                                                                              |

## Bleeding-Edge API Guardrails

This repo uses pre-release / next-gen versions. **Do not fall back to older v1/v3 patterns:**

- **SolidJS 2.0 (`solid-js@^2.0.5`, `@solidjs/web@^2.0.5`) — NOT 1.x:**
  - `createEffect(sourceFn, effectFn)` takes two functions. Return any cleanup from `effectFn` (do not use `onCleanup` inside a 1-arg `createEffect`).
  - Writable signals with reactive defaults use `createSignal(() => derived)`.
  - Use `omit()` from `solid-js` for prop splitting and `JSX` / `useHead` from `@solidjs/web` (not `@solidjs/meta`).
  - SSR runs via `@solidjs/vite-plugin@^3.0.1` `start` mode (`document`, `middleware`, `serverRenderSetup`), not SolidStart.
- **Effect v4 (`effect@^4.2.1`) — NOT v3:**
  - Used in `infra` (`Config`, `Effect`, `Layer`, `Option`).
  - Root `"prepare": "effect-tsgo patch --typescript --oxlint"` patches `tsc` and `oxlint` (`@effect/language-service` plugin).
- **Other core versions:** TanStack Solid Router v2 RC (`@tanstack/solid-router@2.0.0-rc.12`, `defaultPreload: "intent"`, `scrollRestoration: true`), Alchemy v2 (`2.0.0-beta.88`, `@alchemy.run/cloudflare`, `@alchemy.run/frontend-frameworks`), Vite 8 Environment API (no Nitro adapter), Vitest 5 (`^5.1.2`), `@solidjs/testing-library` (`1.0.0-rc.2`), `@testing-library/jest-dom` (`^7.0.1`), TypeScript 7 (`typescript@^7.0.2`).

## Code & Styling Conventions

- **Styling (no Tailwind):** Plain modular CSS using Cascade Layers declared in `packages/ui/src/tokens.css`: `@layer reset, tokens, base, components, layout`. Use `.bc-*` BEM class names and design tokens from `@bubblychinese/ui/tokens.css`.
- **TypeScript (`tsconfig.base.json`):** `strict: true`, `noUncheckedIndexedAccess: true`, `exactOptionalPropertyTypes: true`, `noImplicitOverride: true`, `noImplicitReturns: true`, `noFallthroughCasesInSwitch: true`, `noUnusedLocals: true`, `noUnusedParameters: true`, `isolatedModules: true`, `verbatimModuleSyntax: true` (always use `import type` for type-only imports), `jsxImportSource: "@solidjs/web"`. `apps/web/src/vite-env.d.ts` enables strict `ImportMetaEnv` typing for `VITE_*` variables.
- **Lint & Format:** `oxlint --deny-warnings` (`.oxlintrc.json`) with `typeAware: true` (`oxlint-tsgolint`), `typescript`, `jsx-a11y`, `unicorn`, `oxc` plugins, `correctness`/`suspicious`/`perf`/`pedantic` categories, strict TS rules (`no-explicit-any`, `no-non-null-assertion`, `consistent-type-imports`), and `jsx-a11y` checks (`Link` configured) — zero warnings permitted. Format with `oxfmt`.
- **Content & i18n:** English-only site (`<html lang="en">`, no i18n library). Keep shared copy in `apps/web/src/data/content.ts`. Check route files for page-specific text and JSON-LD. Wrap embedded Chinese text with `lang="zh-Hant"` or `lang="zh-Hans"` and class `.bc-font-cjk`.
- **SEO & Accessibility:** Every content page must call `usePageSeo()` (`src/lib/seo.ts`) and emit structured JSON-LD where appropriate (`__root.tsx` already emits global `WebSite`/`EducationalOrganization`/`Person`). Keep stable `id` attributes on interactive elements (e.g., `hero-cta-book`, `nav-link-*`). `apps/web/tests/a11y.test.tsx` (using `apps/web/vitest.config.ts` SSR `node` posture) runs automated `axe-core` + `jsdom` DOM and landmark checks across every route (with `color-contrast` excluded under `jsdom` since it lacks layout/canvas rendering). `*.hydrate.test.tsx` in both sites hydrates the page from a real dev server and checks IDs, script nonces and interaction.
- **Booking & Media:** Every booking button leads to `/book/call` or `/book/trial`, which need no account. Students book lessons in the student portal (`getMembersUrl()`). Packages link to `/buy/<package>`, which creates an order. The token after `#` in `/booking#<token>` opens that booking: never put it in a request URL, log or stored result. Nothing is paid online: Ines confirms each payment in the admin portal. Use `YouTubeFacade` for YouTube embeds (click-loads `youtube-nocookie.com` to avoid third-party scripts/cookies on initial load). Client state uses local Solid signals/memos only, without a global store. The portals read with `createCached(key, load)` from `@bubblychinese/portal-ui`, which keeps answers in memory with TanStack Query (`@tanstack/query-core`) and shows them at once on the next page. Use `createPrivate(load)` for what no other page needs. The website uses no query library.
- **Navigation in the portals:** Write ordinary `<a href>` links. `followLinks()` opens them without loading the page anew. In code, use `visit()` for another page and `go()` for everything that begins or ends a session, because loading anew empties the memory. Never keep private data in browser storage. A `PATCH`, or a `POST` with an idempotency key, drops the answers kept for other pages. A `POST` without a key counts as a lookup.
- **No feature toggles:** Never add feature flags or on/off variables. Unfinished work stays on its branch.
- **One administrator:** Ines is the only teacher and administrator. There are no other staff, teacher roles or student assignments. Roles are `member` and `admin`.

## Critical Gotchas & Footguns

1. **Never hand-edit `apps/web/src/routeTree.gen.ts`:** Auto-generated by `@tanstack/router-plugin` during `dev`/`build`.
2. **Legacy route 308 redirects (`apps/web/src/server/http.ts`):** `/courses` -> `/classes` and `/book` -> `/pricing` redirect permanently (`308`) before trailing-slash normalization.
3. **Strict CSP (`apps/web/src/server/http.ts`):** `default-src 'self'`, `script-src 'self' 'nonce-<per-request>'` (wired through `event.nonce` in `middleware.ts`), `connect-src 'self'`, `frame-src https://www.youtube-nocookie.com https://www.youtube.com`, `font-src 'self'`, `base-uri 'none'`, `object-src 'none'`. The finished pages get the same policy with `sha256` hashes instead of the nonce. Adding external scripts, APIs, or embeds requires updating the CSP header.
4. **Finished pages:** The pages listed in `apps/web/prerender.ts` must look the same for every visitor and at any time, because they are only rendered while building. Never read the request, cookies or the current time in them. Add new public pages of this kind to the list. The development server still renders every page.
5. **Hardcoded sitemap (`apps/web/src/server/http.ts`):** `SITEMAP_PATHS` (`["/", "/classes", "/pricing", "/about"]`, excluding `/privacy` and `/imprint`) and `SITEMAP_LASTMOD` are maintained manually — update them if adding indexed public routes.
6. **Split HTTP headers:** Static asset headers live in `apps/web/public/_headers`, which also covers the finished pages; SSR response headers live in `applySecurityAndCacheHeaders` (`apps/web/src/server/http.ts`). Update both when changing global security headers.
7. **Non-production indexing block:** Setting `STAGE` (`VITE_STAGE` while building) to `staging`, `preview`, or `dev` forces `X-Robots-Tag: noindex, nofollow` and `Disallow: /` in `/robots.txt`. Hosts starting with `staging.` or ending in `.workers.dev` also trigger this block.
8. **Source-only `@bubblychinese/ui`:** `packages/ui` has no build step and exports `./src/*` directly; `BobaMascot.tsx` relies on Vite `?url` SVG imports (`packages/ui/src/assets.d.ts`).
9. **Infrastructure safety (`infra/`):**
   - `infra/src/identity.ts` adds the API, D1 and student portal. Missing configuration stops the deploy. `infra/src/stage.ts` checks the site addresses. See `infra/README.md` section 6.
   - `Cloudflare.Website.Vite` builds `apps/web` automatically during `dev`, `plan`, and `deploy` (with `memo` tracking `../../packages/*/src/**` and the lockfile).
   - Never run `deploy` or `destroy` without explicit user confirmation.
   - Uses `Cloudflare.state()` for remote stages and `Alchemy.localState()` automatically during `alchemy dev`.
   - Non-production stages use single-level subdomains (`${stage}.${CUSTOM_DOMAIN}`, `${stage}-app.${CUSTOM_DOMAIN}`) to stay compatible with Cloudflare Free Tier Universal SSL.

## Environment Variables

| Scope                                          | Variables                                                                                                       | Notes                                                      |
| ---------------------------------------------- | --------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| Client / Build (`apps/web/src/lib/env.ts`)     | `VITE_SITE_URL`, `VITE_APP_URL`, `VITE_MEMBERS_URL` (student portal, set by infra), `VITE_STAGE` (set by infra) | Read via `import.meta.env` at build time                   |
| Server Runtime (`apps/web/src/server/http.ts`) | `STAGE`, `SITE_URL` (fallback `VITE_SITE_URL`)                                                                  | Runtime staging detection & canonical origin resolution    |
| Infra (`infra/src/alchemy.run.ts`)             | `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` (required); `CUSTOM_DOMAIN`, `SITE_URL`, `VITE_APP_URL`         | The other values are listed in `infra/README.md` section 6 |

## CI/CD

- **CI (`.github/workflows/ci.yml`):** Runs `pnpm install --frozen-lockfile`, `format:check`, `lint`, `lint:design`, `typecheck`, `test`, `test:d1`, `build` and `test:identity` on Node 24 for PRs and pushes to `main`.
- **Deploy (`.github/workflows/deploy.yml`):** Any repository branch can deploy manually to `staging` (the default). Use `staging_branch` from the `main` workflow for older branches. The workflow runs its own checks on Node 24, verifies the Cloudflare account, computes stage URLs (including the `STAGING_SITE_URL` override), and runs `alchemy deploy --stage` (which builds and deploys `apps/web` via `Cloudflare.Website.Vite`). Pushes to `main` deploy `staging` automatically except changes confined to the deploy workflow, `AGENTS.md`, `DESIGN.md` and `infra/README.md`. Production requires a manual dispatch from `main` without a branch override.
