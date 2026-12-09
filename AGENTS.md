# AGENTS.md

Instructions for AI coding agents working in `bubblychinese-website` — a pnpm monorepo for the Bubbly Chinese Academy marketing site deployed to Cloudflare Workers.

## Commands

Requires Node 22 and `pnpm@12.21.0`. Run from repo root unless filtered.

```bash
pnpm install                  # Install workspace dependencies
pnpm dev                      # Start @bubblychinese/web Vite dev server
pnpm build                    # Build @bubblychinese/web (Nitro cloudflare-module -> apps/web/.output/)
pnpm lint                     # oxlint --deny-warnings (zero warnings allowed)
pnpm format                   # oxfmt --write .
pnpm format:check             # oxfmt --check .
pnpm typecheck                # pnpm -r typecheck (effect-tsgo tsc --noEmit per package)
pnpm test                     # pnpm -r --if-present test (vitest run in @bubblychinese/web)
pnpm check                    # Full CI gate: format:check && lint && typecheck && test && build
```

Package-filtered commands:

```bash
pnpm --filter @bubblychinese/web preview      # Preview production build
pnpm --filter @bubblychinese/web test         # Run apps/web/tests/*.test.{ts,tsx} (Vitest via vitest.config.ts)
pnpm --filter @bubblychinese/ui typecheck     # Typecheck @bubblychinese/ui
pnpm --filter @bubblychinese/infra typecheck  # Typecheck @bubblychinese/infra
pnpm --filter @bubblychinese/infra plan       # Dry-run Cloudflare Workers diff (build @bubblychinese/web first)
pnpm --filter @bubblychinese/infra deploy     # Deploy to Cloudflare Workers (NEVER run without explicit user confirmation)
pnpm --filter @bubblychinese/infra destroy    # Tear down Cloudflare Workers (NEVER run without explicit user confirmation)
```

Always run `pnpm check` before concluding code changes.

## Architecture & Source of Truth

Workspaces (`pnpm-workspace.yaml`): `apps/*`, `packages/*`, `infra`.

| Path                                   | Responsibility                                                                                                                                                                                                  |
| -------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/web/src/data/content.ts`         | Single source of truth for all site copy, courses (`ALL_COURSES`, `isCourseId`), `PRICING_TIERS`, `BOOKING_STEPS`, `INTERACTIVE_SENTENCES`, `APP_SHOWCASE`, `TESTIMONIALS`, `FAQS`, `SITE_META`, `INES_PROFILE` |
| `apps/web/src/routes/`                 | File-based TanStack Router routes: `__root.tsx`, `index.tsx`, `courses.tsx`, `about.tsx`, `pricing.tsx`, `book.tsx` (validates `plan`/`course` search params), `imprint.tsx`, `privacy.tsx`                     |
| `apps/web/src/routeTree.gen.ts`        | Auto-generated route tree — **never hand-edit**                                                                                                                                                                 |
| `apps/web/src/components/`             | App components: `SiteHeader`, `SiteFooter`, `BookingForm`, `InteractiveChinesePreview`, `PricingGrid`, `YouTubeFacade`                                                                                          |
| `apps/web/src/lib/`                    | `env.ts` (`VITE_*` getters), `inquiry-schema.ts` (shared validation constants/guards), `seo.ts` (`usePageSeo`, `createBreadcrumbJsonLd`)                                                                        |
| `apps/web/src/server/middleware.ts`    | `StartMiddleware`: 308 trailing-slash redirects, `/robots.txt`, `/sitemap.xml`, `/api/inquiry`, security/cache headers                                                                                          |
| `apps/web/src/server/http.ts`          | `readRuntimeEnv`, CSP & security/cache headers (`applySecurityAndCacheHeaders`), hardcoded `SITEMAP_PATHS` / `SITEMAP_LASTMOD`, `robots.txt` / `sitemap.xml` builders                                           |
| `apps/web/src/server/inquiry.ts`       | Effect v4 `POST /api/inquiry` handler (16 KB limit, honeypots `company_fax`/`website`, Turnstile, 5 req/15 min per-IP rate limit, `InquiryNotifier` service)                                                    |
| `apps/web/src/server/render-setup.tsx` | Per-request SSR memory-history router + HTTP 404 detection                                                                                                                                                      |
| `apps/web/src/document.tsx`            | HTML shell, `?url` preloads for `@fontsource-variable/fraunces` & `plus-jakarta-sans` (`latin` subsets)                                                                                                         |
| `apps/web/src/styles/`                 | `app.css` (imported in `__root.tsx`), `fonts.css` (`latin` + `latin-ext` `@font-face` rules for Pinyin tone marks), `layout.css`, `sections.css`, `pages.css`                                                   |
| `apps/web/public/_headers`             | Cache and security headers for static assets                                                                                                                                                                    |
| `packages/ui` (`@bubblychinese/ui`)    | Source-only UI primitives (`Button`, `buttonClasses`, `Card`, `Badge`, `SectionHeader`, `Accordion`, `BobaMascot`) + CSS exports (`./tokens.css`, `./components.css`)                                           |
| `infra/src/alchemy.run.ts`             | Alchemy v2 Cloudflare Workers deployment of `apps/web/.output/` (`nodejs_compat`, `runWorkerFirst: ["/api/*", "/robots.txt", "/sitemap.xml"]`)                                                                  |

## Bleeding-Edge API Guardrails

This repo uses pre-release / next-gen versions. **Do not fall back to older v1/v3 patterns:**

- **SolidJS 2.0 (`solid-js@^2.0.5`, `@solidjs/web@^2.0.5`) — NOT 1.x:**
  - `createEffect(sourceFn, effectFn)` takes two functions and returns the cleanup function from `effectFn` (do not use `onCleanup` inside a 1-arg `createEffect`).
  - Writable signals with reactive defaults use `createSignal(() => derived)` (see `BookingForm.tsx`).
  - Use `omit()` from `solid-js` for prop splitting and `JSX` / `useHead` from `@solidjs/web` (not `@solidjs/meta`).
  - SSR runs via `@solidjs/vite-plugin@^3.0.1` `start` mode (`document`, `middleware`, `serverRenderSetup`), not SolidStart.
- **Effect v4 (`effect@^4.2.1`) — NOT v3:**
  - Services use `Context.Service` (not `Context.Tag`).
  - Schemas use `Schema.check`, `Schema.isMinLength`, `Schema.isMaxLength`, `Schema.isPattern`, `Schema.Literals`, `Schema.decodeUnknownEffect`.
  - Errors use `Data.TaggedError`.
  - Typechecking runs via `effect-tsgo tsc --noEmit` (`@effect/language-service` plugin).
- **Other core versions:** TanStack Solid Router v2 RC (`@tanstack/solid-router@2.0.0-rc.12`, `defaultPreload: "intent"`, `scrollRestoration: true`), Nitro v3 RC (`preset: "cloudflare-module"`, `serverEntry: false`), Alchemy v2 (`2.0.0-beta.88`), Vite 8, Vitest 4, TypeScript 7 (`typescript@^7.0.2`).

## Code & Styling Conventions

- **Styling (no Tailwind):** Plain modular CSS using Cascade Layers declared in `packages/ui/src/tokens.css`: `@layer reset, tokens, base, components, layout`. Use `.bc-*` BEM class names and design tokens from `@bubblychinese/ui/tokens.css`.
- **TypeScript (`tsconfig.base.json`):** `strict: true`, `noUncheckedIndexedAccess: true`, `exactOptionalPropertyTypes: true`, `noImplicitOverride: true`, `noImplicitReturns: true`, `noFallthroughCasesInSwitch: true`, `noUnusedLocals: true`, `noUnusedParameters: true`, `isolatedModules: true`, `verbatimModuleSyntax: true` (always use `import type` for type-only imports), `jsxImportSource: "@solidjs/web"`. `apps/web/src/vite-env.d.ts` enables strict `ImportMetaEnv` typing for `VITE_*` variables.
- **Lint & Format:** `oxlint --deny-warnings` (`.oxlintrc.json`) with `typeAware: true` (`oxlint-tsgolint`), `typescript`, `jsx-a11y`, `unicorn`, `oxc` plugins, `correctness`/`suspicious`/`perf`/`pedantic` categories, strict TS rules (`no-explicit-any`, `no-non-null-assertion`, `consistent-type-imports`), and all 36 `jsx-a11y` rules (`Button` and `Link` configured) — zero warnings permitted. Format with `oxfmt`.
- **Content & i18n:** English-only site (`<html lang="en">`, no i18n library). Put all marketing copy and structured data in `apps/web/src/data/content.ts`. Wrap embedded Chinese text with `lang="zh-Hant"` or `lang="zh-Hans"` and class `.bc-font-cjk`.
- **SEO & Accessibility:** Every route must call `usePageSeo()` (`src/lib/seo.ts`) and emit structured JSON-LD where appropriate (`__root.tsx` already emits global `WebSite`/`EducationalOrganization`/`Person`). Keep stable `id` attributes on interactive elements (e.g., `hero-cta-book`, `nav-link-*`, `inquiry-name`). `apps/web/tests/a11y.test.tsx` (using `apps/web/vitest.config.ts` SSR `node` posture) runs automated `axe-core` + `jsdom` DOM and landmark checks across every route (with `color-contrast` excluded under `jsdom` since it lacks layout/canvas rendering).
- **Media & State:** Use `YouTubeFacade` for YouTube embeds (click-loads `youtube-nocookie.com` to avoid third-party scripts/cookies on initial load). Client state uses local Solid signals/memos only — no global store or query library.

## Critical Gotchas & Footguns

1. **Never hand-edit `apps/web/src/routeTree.gen.ts`:** Auto-generated by `@tanstack/router-plugin` during `dev`/`build`.
2. **Non-enumerable Cloudflare bindings:** In `apps/web/src/server/http.ts`, `readRuntimeEnv` copies `INQUIRY_EMAIL` explicitly because object spread (`{ ...env }`) drops non-enumerable Cloudflare bindings. Any new Cloudflare binding must be copied explicitly in `readRuntimeEnv`.
3. **Strict CSP (`apps/web/src/server/http.ts`):** `default-src 'self'`, `script-src 'self' 'unsafe-inline'`, `connect-src 'self'`, `frame-src https://www.youtube-nocookie.com https://www.youtube.com`, `font-src 'self'`. Adding external scripts, APIs, or embeds requires updating the CSP header.
4. **Hardcoded sitemap (`apps/web/src/server/http.ts`):** `SITEMAP_PATHS` (`["/", "/courses", "/about", "/pricing", "/book"]`, excluding `/privacy` and `/imprint`) and `SITEMAP_LASTMOD` are maintained manually — update them when adding public routes.
5. **Split HTTP headers:** Static asset headers live in `apps/web/public/_headers`; SSR and API response headers live in `applySecurityAndCacheHeaders` (`apps/web/src/server/http.ts`). Update both when changing global security headers.
6. **Non-production indexing block:** Setting `STAGE` to `staging`, `preview`, or `dev` forces `X-Robots-Tag: noindex, nofollow` and `Disallow: /` in `/robots.txt`.
7. **Source-only `@bubblychinese/ui`:** `packages/ui` has no build step and exports `./src/*` directly; `BobaMascot.tsx` relies on Vite `?url` SVG imports (`packages/ui/src/assets.d.ts`).
8. **Infrastructure safety (`infra/`):**
   - Always build `@bubblychinese/web` before running `plan` or `deploy`.
   - Never run `deploy` or `destroy` without explicit user confirmation.
   - Uses `Alchemy.localState()` (ephemeral in CI) — migrate to `Cloudflare.StateStore.state()` before introducing stateful resources (D1, KV, managed DNS).
   - Non-production stages use single-level subdomains (`${stage}.${CUSTOM_DOMAIN}`, `${stage}-app.${CUSTOM_DOMAIN}`) to stay compatible with Cloudflare Free Tier Universal SSL.

## Environment Variables

| Scope                                          | Variables                                                                                                                                                                          | Notes                                                                                                                                            |
| ---------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Client / Build (`apps/web/src/lib/env.ts`)     | `VITE_SITE_URL`, `VITE_APP_URL`, `VITE_CALENDLY_INTRO_URL`, `VITE_CALENDLY_URL` (intro fallback), `VITE_CALENDLY_CLASS_URL`                                                        | Read via `import.meta.env` at build time                                                                                                         |
| Server Runtime (`apps/web/src/server/http.ts`) | `STAGE`, `SITE_URL` (fallback `VITE_SITE_URL`), `INQUIRY_EMAIL` (CF `send_email` binding), `INQUIRY_TO_EMAIL`, `INQUIRY_FROM_EMAIL`, `INQUIRY_WEBHOOK_URL`, `TURNSTILE_SECRET_KEY` | `/api/inquiry` returns `503 delivery_unconfigured` if neither email nor webhook is configured (`BookingForm` falls back to Calendly/Google Form) |
| Infra (`infra/src/alchemy.run.ts`)             | `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` (required); `CUSTOM_DOMAIN`, plus optional runtime vars above                                                                      | `INQUIRY_EMAIL` binding attaches only when `INQUIRY_TO_EMAIL` is set                                                                             |

## CI/CD & Agent Skills

- **CI (`.github/workflows/ci.yml`):** Runs `pnpm install --frozen-lockfile`, `format:check`, `lint`, `typecheck`, `test`, and `build` on Node 22 for PRs and pushes to `main`.
- **Deploy (`.github/workflows/deploy.yml`):** Pushing to `main` automatically deploys `staging` after checks pass; `production` deployments are triggered manually via `workflow_dispatch` (default stage: `production`, also supports `staging`).
- **Repo Skills:** `.agents/skills/orchestrator/SKILL.md` defines the repo's multi-agent orchestration workflow (uses `.worktrees/`, which is already ignored by git, `oxlint`, and `oxfmt`).
