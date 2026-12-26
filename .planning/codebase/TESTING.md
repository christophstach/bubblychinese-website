---
last_mapped_commit: 1f9f815b3ba325a60e979f20dbfda993138d0b84
last_mapped_at: 2026-12-26
---

# Testing Patterns

**Analysis Date:** 2026-12-26

## Test Framework

**Runner:**

- Vitest 5 (`vitest@^5.1.2`) in every workspace that tests.
- Config per workspace:
  - `apps/web/vitest.config.ts`: four Vitest projects (`ssr`, `dom`, `hydrate`) defined in one file.
  - `apps/admin/vitest.config.ts`, `apps/members/vitest.config.ts`: portal configs.
  - `apps/api/vite.config.ts`: API config, workerd-aware (`mode === "workerd"`).
  - `packages/site-api` and `packages/*`: default Vitest discovery.
- Browser tests: Playwright (`@playwright/test`) in `tests/identity/playwright.config.ts`, with `testMatch: "*.spec.ts"`, `workers: 1`, `timeout: 45_000`, Chromium only.
- Assertion library: Vitest's built-in `expect`, plus `@testing-library/jest-dom/vitest` for DOM matchers (`apps/web/tests/setup-dom.ts`).
- DOM testing: `@solidjs/testing-library` (`1.0.0-rc.2`) for `render`, `screen`, `fireEvent`.
- Accessibility: `axe-core` (`^4.14.1`) run inside a `jsdom` context.
- DOM: `jsdom` (`^31.2.0`).

**Run Commands:**

```bash
pnpm test                                       # All Vitest suites across workspaces (CI)
pnpm test:unit                                  # Only *.unit.test.ts across participating workspaces
pnpm --filter @bubblychinese/web test           # One workspace
pnpm --filter @bubblychinese/api test:unit      # API unit tests (vitest run .unit.test.ts)
pnpm --filter @bubblychinese/api test:d1        # API on real D1 in workerd (--mode workerd), slow, CI runs it
pnpm --filter @bubblychinese/api exec vitest watch tests/weekly.unit.test.ts       # Watch one file
pnpm --filter @bubblychinese/api exec vitest run tests/weekly.exhaustive.test.ts   # Exhaustive sweep
pnpm test:identity                              # Playwright account journeys against built Workers (run pnpm build first)
pnpm --filter @bubblychinese/identity-tests exec playwright install --only-shell chromium  # One-time browser install
```

Coverage: no coverage command or threshold was found in any `package.json` or CI workflow. Coverage is not measured.

## Test File Organization

**Location:**

- Co-located in a top-level `tests/` directory of each workspace, not beside the source. Examples: `apps/api/tests/weekly.unit.test.ts` tests `apps/api/src/weekly.ts`; `apps/web/tests/book.test.tsx` tests the booking route.
- Browser journeys live in a separate workspace: `tests/identity/*.spec.ts`.
- `infra/tests/identity.test.ts` and `packages/site-api/tests/forward.unit.test.ts` follow the same `tests/` rule.

**Naming (the suffix decides the runner pass):**

- `*.unit.test.ts`: small, deterministic Node tests. No database, network, filesystem, build, server, DOM, or browser. Matched by `pnpm test:unit`. Examples: `apps/api/tests/weekly.unit.test.ts`, `apps/api/tests/formCheck.unit.test.ts`, `apps/web/tests/http.unit.test.ts`, `apps/members/tests/time.unit.test.ts`.
- `*.test.ts` / `*.test.tsx`: SSR or Node suites with full discovery. In `apps/web`, these run under the `ssr` project (environment `node`).
- `*.dom.test.tsx`: jsdom with Solid DOM rendering, run under the `dom` project with `tests/setup-dom.ts`. Examples: `apps/web/tests/components.dom.test.tsx`, `apps/admin/tests/lessons.dom.test.tsx`.
- `*.hydrate.test.tsx`: jsdom against a real dev server started by `tests/serve.ts` as Vitest `globalSetup`, with the `idProbe` plugin. Examples: `apps/web/tests/book.hydrate.test.tsx`, `apps/admin/tests/lessons.hydrate.test.tsx`.
- `*.exhaustive.test.ts`: slow sweeps, excluded from workerd mode. Example: `apps/api/tests/weekly.exhaustive.test.ts`.
- `*.spec.ts`: Playwright journeys in `tests/identity/`.

**Structure:**

```
apps/<workspace>/tests/
├── <feature>.test.ts            # Node / SSR
├── <feature>.dom.test.tsx       # jsdom + Solid render
├── <feature>.hydrate.test.tsx   # real server + hydration
├── <feature>.unit.test.ts       # pure, deterministic
├── <helper>.ts                  # shared helpers (no test suite)
└── setup-dom.ts / serve.ts / idProbePlugin.ts
```

**Unit-test rule (AGENTS.md):** name small, deterministic Node tests `*.unit.test.ts`. Keep database, network, filesystem, build, server, DOM, and browser setup out of them. Every new participating workspace needs `"test:unit": "vitest run .unit.test.ts"` in its `package.json`.

## Test Structure

**Suite Organization:**

- Top-level `test("...")` calls with a full sentence describing behaviour. Most suites do not use `describe`. Example from `apps/api/tests/weekly.unit.test.ts`:
  ```typescript
  test("a weekly time stays the same on the student's clock when the clocks change", () => {
    expect(read(rule(), "Europe/Berlin")).toEqual([...]);
  });
  ```
- `describe` is used in some files, mainly web helpers: `apps/web/tests/http.unit.test.ts` (`describe("HTTP middleware helpers", ...)` with `it(...)`), `apps/web/tests/components.dom.test.tsx` (`describe("Interactive Solid components", ...)`). Both `test` and `describe`/`it` appear. Match the file you edit.
- Test names describe behaviour from the user's or the system's point of view, in plain English. Write names this way.

**Patterns:**

- Setup: a `fixture()` factory returns a fresh database, env, clock, and a `dispose` function. See `apps/api/tests/fixture.ts`.
- Teardown: `onTestFinished(() => worker.dispose())` in `apps/api/tests/worker.test.ts`. Use `onTestFinished` rather than `afterEach` for per-test resources.
- DOM cleanup: `afterEach(() => cleanup())` in `apps/web/tests/setup-dom.ts`.
- Assertion style: `toEqual` for structured data, `toMatchObject` for partial API bodies (`expect(await response.json()).toMatchObject({ _tag: "Unauthenticated" })`), `toHaveAttribute`, `toBeVisible`, `toHaveFocus` for DOM.
- Mixed status and value checks are collapsed into one `toEqual` over an array. Example in `apps/web/tests/components.dom.test.tsx` and `packages/site-api/tests/forward.unit.test.ts`: `expect([unknownHost.status, crossOriginPost.status, publicAdminRead.status]).toEqual([403, 403, 403]);`.
- Sequential awaits in loops are intentional in tests. Each use carries an `oxlint-disable-next-line no-await-in-loop -- reason` (see CONVENTIONS.md).

## Mocking

**Framework:** Vitest's `vi` (`vi.mock`, `vi.spyOn`, `vi.fn`).

**Usage count:** `vi.mock(` appears in 12 places across `apps/admin/tests`, `apps/members/tests`, and `apps/web/tests`. Most `vi.mock` calls replace only the navigation module.

**Patterns:**

Partial module mock that keeps the original exports (`apps/admin/tests/lessons.dom.test.tsx` and most portal DOM tests):

```typescript
vi.mock("@bubblychinese/portal-ui/navigation", async (original) => ({
  ...(await original()),
  // override only what the test must control
}));
```

Spying on `console` to read logs (`apps/api/tests/logs.ts`):

```typescript
export function captureLogs() {
  const spies = METHODS.map((method) =>
    vi.spyOn(console, method).mockImplementation((line: unknown) => {
      lines.push({ method, line });
    }),
  );
  onTestFinished(() => {
    for (const spy of spies) spy.mockRestore();
  });
  // ...
}
```

Tests use `captureLogs()` and assert on `operations()`, `entries()`, or `written()`. `written()` is for checking that a secret is absent.

Time is controlled with an injectable clock, not `vi.useFakeTimers`. The API fixture holds `let time = nowMs` and passes `now: () => time` to the env (`apps/api/tests/fixture.ts`). Use `advance(ms)` to move it forward.

**Fake provider servers:**

- Outbound providers are faked with in-process fixtures rather than vi mocks: `apps/api/tests/googleAnswers.ts`, `apps/api/tests/calendarGoogle.ts`, `apps/api/tests/mailbox.ts`, `apps/api/tests/localRateLimit.ts`.
- Web tests fake API responses with a routes map: `routes.set(BOOK, json({...}))` in `apps/web/tests/visits.ts`.

**What to Mock:**

- The navigation module of `@bubblychinese/portal-ui` in portal DOM tests, because `visit()` and `go()` need the router.
- External providers: Google, calendar, mail. Use the in-repo fakes listed above.
- `console`, through `captureLogs()`, to check what the API logs.
- Time, through the injected `now` clock.

**What NOT to Mock:**

- The database. API tests run against a real SQLite-backed D1 emulation (`apps/api/tests/localD1.ts`, `emptyDatabase.ts`) or real D1 in workerd (`test:d1`). Do not stub Drizzle or D1 calls.
- The Effect runtime, the router, or Solid rendering. The tests use the real ones, as `apps/web/tests/book.hydrate.test.tsx` does.
- The lint-banned raw D1 `.prepare` in source. It is allowed only in tests (`stack/no-raw-d1` is off for `**/tests/**`), and `localD1.ts` shows the pattern.

## Fixtures and Factories

**Test Data:**

- Factories return fresh objects: `rule(change)` in `apps/api/tests/weeklyRule.ts` builds a `Weekly` rule with overrides:
  ```typescript
  const days = (change: Partial<Weekly>) =>
    expandWeekly(rule(change), "Asia/Taipei").map(({ day }) => day);
  ```
- Database seed helpers: `apps/api/tests/shop.ts`, `apps/api/tests/academy.ts`, `apps/api/tests/accounts.ts`, `apps/api/tests/planner.ts`, `apps/api/tests/visitors.ts`, `apps/api/tests/classroom.ts`.
- Migrations for tests come from the real Drizzle migrations: `apps/api/tests/migrate.ts`, and `apps/api/tests/migrationHistory.test.ts` checks the history.
- Typed database fixtures are preferred over raw SQL strings (commit `44b8821` "Type database fixtures and keep workerd parity").

**Location:**

- Test helpers sit next to the tests in the same `tests/` directory, without a `.test` suffix.
- Shared identity-journey fixtures: `tests/identity/fixtures.ts`, `tests/identity/academy.ts`.

**Fixed values:**

- Use fixed IDs and emails in examples: `tom@example.test`, `lena@example.test`, `https://members.example.test`. Use the `.test` TLD for test addresses.
- Test secrets are literal strings in `fixture.ts` (for example `"members-test-secret-members-test-secret"`). They are not real secrets and are allowed in tests only.

## Coverage

**Requirements:** None enforced. No coverage threshold appears in any config or in CI.

**View Coverage:** Not configured. No coverage script exists.

## Test Types

**Unit Tests (`*.unit.test.ts`):**

- Pure functions: date expansion (`apps/api/tests/weekly.unit.test.ts`), form checks (`apps/api/tests/formCheck.unit.test.ts`), payload parsing (`apps/api/tests/payload.unit.test.ts`), academy time (`apps/api/tests/academyTime.unit.test.ts`), HTTP helpers (`apps/web/tests/http.unit.test.ts`), forwarding (`packages/site-api/tests/forward.unit.test.ts`), infra settings (`infra/tests/identity.test.ts`).
- Runs with `pnpm test:unit`. Excluded from the workerd run.

**API Behavioural Tests (`apps/api/tests/*.test.ts`):**

- Use `fixture()` and call the real `handle` from `apps/api/src/index.ts`. Requests are real `Request` objects with `origin` and `x-academy-site` headers. Examples: `apps/api/tests/booking.test.ts`, `apps/api/tests/orders.test.ts`, `apps/api/tests/auth.test.ts`.
- Some files are about contracts: `apps/api/tests/contract.test.ts`, `apps/api/tests/answers.test.ts`. The answers test regenerates `packages/contracts/src/answers/*.gen.ts` with `-u`. Run `pnpm --filter @bubblychinese/api exec vitest run tests/answers.test.ts -u` after changing a contract. Never hand-edit the `.gen.ts` files.

**Workerd Tests (`test:d1`):**

- Runs the same API suites with `--mode workerd` against real D1 in `apps/api/tests/worker.ts` (`builtWorker()`). `isolate: true`. Node-only unit files and the exhaustive sweep are excluded (`apps/api/vite.config.ts`).
- `apps/api/tests/worker.test.ts` runs the built bundle and checks the 401 response, activation, and large-body refusal.

**Component / DOM Tests (`*.dom.test.tsx`):**

- Render Solid components with `@solidjs/testing-library`. Query by role and accessible name, not by test ID:
  ```typescript
  const firstButton = screen.getByRole("button", { name: "First question?" });
  fireEvent.click(firstButton);
  flush();
  expect(firstButton).toHaveAttribute("aria-expanded", "true");
  ```
- Call `flush()` from `solid-js` after `fireEvent` before asserting. Solid updates are synchronous only after flush.
- Keyboard navigation is tested with `fireEvent.keyDown`.

**SSR Tests (`*.test.tsx` in `apps/web`):**

- Render with `renderToString` from `@solidjs/web`, parse with `JSDOM` (`apps/web/tests/a11y.test.tsx`, `apps/web/tests/seo-ssr.test.tsx`).
- `apps/web/tests/isolation.test.tsx` checks that concurrent requests do not share router history.

**Accessibility Tests:**

- `apps/web/tests/a11y.test.tsx` runs axe on every route and checks landmarks, `<html lang>`, a single `<h1>`, duplicate IDs, and `aria-labelledby` targets.
- `color-contrast` is disabled, because jsdom does not do layout. Do not re-enable it in jsdom.

**Hydration Tests (`*.hydrate.test.tsx`):**

- Start a real dev server in `globalSetup` (`apps/web/tests/serve.ts`), hydrate pages, and check that server and browser IDs match (`apps/web/tests/idProbe.tsx`), that script nonces are present, and that interactions work.
- Use `startPage(path)` from `apps/web/tests/startPage.tsx` to boot a page, and `testTimeout: 30_000`.

**Identity / Browser Journeys (`tests/identity/*.spec.ts`):**

- Playwright, Chromium only, one worker. Journeys cover: `access.spec.ts`, `activation.spec.ts`, `lessons.spec.ts`, `orders.spec.ts`, `website.spec.ts`.
- They run the three built sites and the built API with an empty D1 and a simulated Google. Build first (`pnpm build`).
- Each test starts its own academy on the same ports, so tests are serial.
- Journeys use phone and desktop viewports (`PHONE`, `DESKTOP` from `tests/identity/fixtures.ts`).
- Playwright's `forbidOnly` is set in CI.

**E2E:** Playwright journeys above are the only E2E layer. Run `pnpm test:identity` after changes to accounts or the portals.

## Common Patterns

**Async Testing:**

```typescript
const call = (path: string, cookies: string[], body?: object) =>
  worker.dispatchFetch(ORIGINS.members + path, { method: body ? "POST" : "GET", ... });

const done = await call(callbackPath(await googleUrl(start), { id: "tom" }), cookies);
expect(done.headers.get("location")).toBe(ORIGINS.members + "/");
```

Await each step in order. Where order matters, use the `oxlint-disable-next-line no-await-in-loop` comment with a reason.

**Async UI waits:**

```typescript
fireEvent.click(await screen.findByRole(role, { name }));
expect(await screen.findByText(/^Booked: Tuesday 12 January/u)).toBeVisible();
```

Use `findBy*` for async content, not `waitFor` with sleeps.

**Timing in tests:** Use `later(MIN_FILL_MS)` from `apps/web/tests/visits.ts` when a form must wait the minimum fill time. It replaces real sleeps with the contract constant, so the test stays fast.

**Error Testing:**

```typescript
const refused = (change: Partial<Weekly>, timezone = "Asia/Taipei") => {
  expect(() => expandWeekly(rule(change), timezone)).toThrow("Validation");
};
```

For API failures, assert the tag: `expect(await response.json()).toMatchObject({ _tag: "Unauthenticated" })`. Assert the logged operation with `captureLogs().operations()`.

**Log and secret checks:**

```typescript
const logs = captureLogs();
// ...
expect(logs.written()).not.toContain(token);
```

Use `written()` to prove that a token or address never reaches the log.

**Contract checks:** Browser code is checked against generated answer schemas. After a contract change, regenerate the answers and commit them with the change (see `apps/api/tests/answers.test.ts`).

## CI Test Gates

From `.github/workflows/ci.yml`, in order: `pnpm install --frozen-lockfile`, `pnpm format:check`, `pnpm lint`, `pnpm lint:design`, `pnpm typecheck`, `pnpm test`, `pnpm --filter @bubblychinese/api test:d1`, `pnpm build`, `pnpm --filter @bubblychinese/identity-tests exec playwright install --with-deps --only-shell chromium`, `pnpm test:identity`.

Run `pnpm check` before concluding code changes (AGENTS.md). For account or portal changes, also run `pnpm test:identity`.

---

_Testing analysis: 2026-12-26_
