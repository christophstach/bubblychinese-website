---
last_mapped_commit: 1f9f815b3ba325a60e979f20dbfda993138d0b84
last_mapped_at: 2026-12-26
---

# External Integrations

**Analysis Date:** 2026-12-26

## APIs & External Services

**Google (sign-in and Calendar):**

- Google OAuth 2.0 sign-in through Better Auth `socialProviders.google` - `apps/api/src/auth.ts`
  - Implementation: sign-up disabled (`disableImplicitSignUp: true`); accounts come only from invitation or the first administrator; account linking is manual only (`disableImplicitLinking: true`)
  - Auth: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` (set in `infra/src/identity.ts`)
- Google Calendar API v3 (`https://www.googleapis.com/calendar/v3`) - reads free/busy and events, writes lesson events for the teacher's calendar - `apps/api/src/calendar/google.ts`, `apps/api/src/calendar/events.ts`, `apps/api/src/calendar/writes.ts`, `apps/api/src/calendar/payload.ts`
  - Scopes: `calendar.events.owned`, `calendar.freebusy`, `calendar.calendarlist.readonly` (`apps/api/src/calendar/google.ts`)
  - Client: `fetch` with `AbortSignal.timeout(REQUEST_MS)`; no Google SDK
  - Auth: `CALENDAR_CLIENT_ID`, `CALENDAR_CLIENT_SECRET`, `CALENDAR_SECRET` (signs calendar-side state); token refresh against `https://oauth2.googleapis.com/token`
- Google OAuth consent for calendar access - authorization URL built at `https://accounts.google.com/o/oauth2/v2/auth` in `apps/api/src/calendar/connection.ts`; calendar access is granted separately from sign-in (`includeGrantedScopes: false`)
- Calendar change tracking: periodic incremental sync (not Google push channels). `apps/api/src/calendar/watch.ts` uses a 15-minute interval (`WATCH_INTERVAL_MS`), a request budget of 8 Google calls per run (`WATCH_REQUEST_BUDGET`) and stored sync pages (`watchPage`, `watchSince`); it is driven by the API cron (see Cron Jobs below)

**YouTube:**

- `youtube-nocookie.com` embeds, click-loaded via `YouTubeFacade` - `apps/web/src/components/YouTubeFacade.tsx` (`https://www.youtube-nocookie.com/embed/<id>?autoplay=1&rel=0`)
- Links to `https://www.youtube.com` through `SITE_META.youtubeUrl` in `apps/web/src/data/content.ts`
- Allowed in CSP `frame-src https://www.youtube-nocookie.com https://www.youtube.com` (`apps/web/src/server/http.ts`); no YouTube script loads on first paint

**Cloudflare platform services (the hosting provider):**

- Workers and Static Assets: `apps/web`, `apps/members`, `apps/admin` (via `Cloudflare.Website.Vite`) and `apps/api` (`Cloudflare.Worker` with `main: "../apps/api/src/worker.ts"`) - `infra/src/alchemy.run.ts`, `infra/src/identity.ts`
- Alchemy state backend: `Cloudflare.state()` for remote stages, `Alchemy.localState()` under `alchemy dev` - `infra/src/alchemy.run.ts`
- Cloudflare API (deploy and plan): `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` - used by `alchemy deploy` in `.github/workflows/deploy.yml` and by `pnpm --filter @bubblychinese/infra plan`

**Mail delivery:**

- Cloudflare Email Service via the Worker binding `EMAIL` (`Cloudflare.Email.SendEmail("Email")`) - `infra/src/identity.ts`; sending in `apps/api/src/mail.ts` (`EMAIL.send({ from, to, subject, text })`)
  - Only added outside `dev`; locally the API queues messages and sends nothing (comment in `infra/src/identity.ts`)
  - Free plan reaches verified account destination addresses only (comments in `infra/src/alchemy.run.ts` and `apps/api/src/runtime.ts`)
  - Sender: `MAIL_FROM` (Config value); administrator recipient: `ADMIN_EMAIL`
  - Non-production stages redirect every message to `MAIL_REDIRECT` instead of students (`infra/src/identity.ts`)
  - Delivery is through an outbox (`apps/api/src/outbox.ts`, `apps/api/src/mail.ts`); `mail.ts` sends in small batches so a scheduled run stays inside the free-plan CPU limit
  - Mail links signed with `MAIL_SECRET`
- No third-party mail provider SDK (no SendGrid, Resend, Mailgun or Postmark) is present in the repository

**Fonts:**

- Fontsource packages bundled at build time (no runtime CDN request): `@fontsource-variable/fraunces`, `@fontsource-variable/plus-jakarta-sans`; `?url` imports in `apps/web/src/document.tsx`; `packages/ui/src/fonts.css`

**Social/OG image generation (build-time, not runtime):**

- Headless Chrome (`CHROME_BIN`, default `/usr/bin/google-chrome`) and `sharp` in `scripts/generate-social-assets.ts`; writes `assets/social/`, OG JPEGs and `favicon.ico`; never contacts an external service

**Not detected in the repository:**

- Payment processors (no Stripe, PayPal or similar). Ines confirms each payment manually in the admin portal (`AGENTS.md`)
- Analytics and error trackers (no Google Analytics, Plausible, PostHog, Sentry or similar)
- Video hosting other than YouTube embeds, CRM, chat widgets, CAPTCHA (bot protection is the in-house `form: { website, filledMs }` honeypot and timer in `apps/api/src/formCheck.ts`, `@bubblychinese/ui` `FormCheckField` / `createFormCheck()`)
- Message queues, object storage (R2), KV, Durable Objects, Queues bindings in `infra/src/identity.ts`: only D1, rate limit, email and the API Worker binding are declared

## Data Storage

**Databases:**

- Cloudflare D1 (SQLite) - single database for the whole platform
  - Declared: `Cloudflare.D1.Database("Database", { name: layout.database, migrations: copyMigrations(".alchemy/migrations") })` in `infra/src/identity.ts`
  - Binding name: `DB` on the API Worker (`env: { ...env, DB: database }`)
  - Connection: Worker binding only; no connection string
  - Client: Drizzle ORM (`drizzle-orm/d1`, `drizzle-orm/sqlite-core`) - `apps/api/src/db.ts` (`openDb`)
  - Schema: `apps/api/src/schema/{auth,orders,lessons,academy}.ts`
  - Migrations: `apps/api/migrations/` - `20261223054026_identity`, `20261223094700_orders`, `20261223113850_lessons`, `20261225053529_removal`, `20261225133100_unused`; `infra/src/migrations.ts` maps them to flat filenames recorded on deployed databases
  - Production removal policy: protected (`RemovalPolicy.protect()`); other stages destroy the database
  - Test databases: real D1 in workerd (`pnpm --filter @bubblychinese/api test:d1`, `apps/api/tests/`), SQLite via `node:sqlite` in Node (`pnpm --filter @bubblychinese/api test`), `apps/api/tests/asDatabase.ts` types the fixtures
- The public website has no database; it reads from `apps/web/src/data/content.ts` and reaches the API only for bookings and orders (`@bubblychinese/site-api`)

**File Storage:**

- Local filesystem only at build time: `assets/`, `apps/web/public/`, `.alchemy/migrations`
- No user-file storage (no R2 or other bucket) is declared

**Caching:**

- Browser-side answer cache in the portals: `@tanstack/query-core` via `createCached(key, load)` in `packages/portal-ui` (in memory only; no browser storage)
- HTTP caching: `apps/web/public/_headers` (`/assets/*` `max-age=31536000, immutable`); SSR cache headers in `applySecurityAndCacheHeaders` (`apps/web/src/server/http.ts`)
- Prerendered HTML for `/`, `/classes`, `/pricing`, `/about`, `/imprint`, `/privacy` (written by `apps/web/prerender.ts`) and served without running the Worker
- No Redis, Memcached or KV cache

## Authentication & Identity

**Auth Provider:**

- Better Auth `1.7.30` - self-hosted in the API Worker (`apps/api/src/auth.ts`), mounted at `/api/auth/*` with `basePath: "/api/auth"`; each portal has its own origin, secret and session scope (`ORIGINS[portal]`, `MEMBERS_AUTH_SECRET` / `ADMIN_AUTH_SECRET`)
  - Email and password: enabled with `disableSignUp: true`; passwords hashed through the app's own `hashPassword` with `PASSWORD_PEPPER` (and `PASSWORD_PEPPER_PREVIOUS` for rotation), `apps/api/src/passwords.ts`
  - Google OAuth: see Google section above
  - Invitations and password recovery use mail tokens (`apps/api/src/invitations.ts`, `apps/api/src/recovery.ts`, `MAIL_SECRET`)
  - Roles: `member` and `admin` (AGENTS.md); a single administrator (Ines)
- Session storage: D1 via `@better-auth/drizzle-adapter` (`apps/api/src/schema/auth.ts`)
- Rate limiting: Cloudflare rate-limit binding `REQUEST_LIMIT` (`infra/src/identity.ts`, `apps/api/src/limits.ts`)
- Secret validation: minimum 32 characters for auth, mail, pepper and calendar secrets outside local development (`infra/src/identity.ts`)

## Monitoring & Observability

**Error Tracking:**

- None (no Sentry or similar SDK)

**Logs:**

- Cloudflare Workers observability: `OBSERVABILITY` settings from `infra/src/stage.ts`, passed to Workers as `observability:` in `infra/src/alchemy.run.ts`
- Application logs through `report()` and `reportNow()` in `apps/api/src/report.ts`; entries contain only an `OperationName`, a failure tag and the request ID; no messages, paths or provider responses (AGENTS.md, `apps/api/tests/logs.ts`)
- `console` is disallowed by lint (`.oxlintrc.json` via `lint/type-safety.json`)

## CI/CD & Deployment

**Hosting:**

- Cloudflare Workers with Static Assets, custom domains per stage (`infra/src/stage.ts`, `infra/src/alchemy.run.ts`)
- Production site: `bubblychinese.academy`; app/portal hosts: `app.bubblychinese.academy`, `members.` and `admin.` hosts from `infra/src/stage.ts`; staging uses `staging.` and `staging-app.` single-level subdomains

**CI Pipeline:**

- GitHub Actions - `.github/workflows/ci.yml` (format, lint, DESIGN.md lint, typecheck, tests, D1 tests, build, Playwright identity tests) and `.github/workflows/deploy.yml` (staging and production deployment through `alchemy deploy`)
- Dependency updates: Renovate (`renovate.json`) with automerge for non-major updates after CI

## Environment Configuration

**Required env vars (names only; values are never stored in the repository):**

- Infra/deploy: `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `CUSTOM_DOMAIN` (optional), `SITE_URL` (optional), `VITE_APP_URL` (defaults to `https://app.bubblychinese.academy`), `MEMBERS_URL` / `ADMIN_URL` (optional), `MAIL_FROM`, `ADMIN_EMAIL`, `MAIL_REDIRECT` (non-production), `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `CALENDAR_CLIENT_ID`, `CALENDAR_CLIENT_SECRET`, `MEMBERS_AUTH_SECRET`, `ADMIN_AUTH_SECRET`, `MAIL_SECRET`, `PASSWORD_PEPPER`, `CALENDAR_SECRET`, plus optional `PASSWORD_PEPPER_PREVIOUS`
- Build/client: `VITE_SITE_URL`, `VITE_APP_URL`, `VITE_MEMBERS_URL`, `VITE_STAGE`
- Runtime (set by infra, not by hand): `STAGE`, `SITE_URL`, `ORIGINS`, `API`

**Secrets location:**

- Secret values live in Alchemy/Cloudflare deployment configuration read through Effect `Config.Redacted` (`infra/src/identity.ts`); the API Worker is the only Worker that receives database and provider secrets (AGENTS.md)
- The `.env` and `.env.local` files are listed in `.gitignore` and are not read or quoted in this analysis
- GitHub Actions secrets are used for CI deploy credentials (`.github/workflows/deploy.yml`)

## Webhooks & Callbacks

**Incoming:**

- `/api/auth/*` on each portal origin - Better Auth callbacks, including the Google OAuth return (`apps/api/src/auth.ts`, `apps/api/src/index.ts` route guard for `/api/auth/`)
- Calendar connection flow for the teacher's calendar, built in `apps/api/src/calendar/connection.ts`
- Public API routes on the site Workers forwarded through `@bubblychinese/site-api` (`/api/*`, same origin), including `placeOrder`, `bookVisit` and `requestRecovery` (protected by `form: { website, filledMs }`, `apps/api/src/formCheck.ts`)
- No inbound Google push-notification channel: calendar changes are pulled by the scheduled sync (see below)
- No inbound payment provider webhook (no payment provider is integrated)

**Outgoing:**

- Google OAuth token endpoint `https://oauth2.googleapis.com/token` and Google Calendar API `https://www.googleapis.com/calendar/v3` - `apps/api/src/calendar/google.ts`
- Cloudflare Email Service sends from the `EMAIL` binding (outbox in D1, flushed in batches)
- Browser requests to `https://www.youtube-nocookie.com` only after a visitor clicks a YouTube facade
- Browser requests from the portals to their own `/api/*` (same origin via `site-api`)

## Cron Jobs

- `crons: ["* * * * *"]` on the API Worker (`infra/src/identity.ts`) calls `scheduled()` in `apps/api/src/index.ts`, which runs `runSchedule(env, mailer(env))`
- The schedule covers the mail outbox (`apps/api/src/mail.ts`), the calendar sync (`apps/api/src/calendar/watch.ts`, 15-minute interval, Google request budget 8 per run), calendar write jobs (`apps/api/src/calendar/jobs.ts`), and the weekly run (`apps/api/src/weekly.ts`)

---

_Integration audit: 2026-12-26_
