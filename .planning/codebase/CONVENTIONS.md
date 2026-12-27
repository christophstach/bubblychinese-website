---
last_mapped_commit: 1f9f815b3ba325a60e979f20dbfda993138d0b84
last_mapped_at: 2026-12-26
---

# Coding Conventions

**Analysis Date:** 2026-12-26

## Naming Patterns

**Files:**

- React-style components are PascalCase `.tsx` files: `apps/web/src/components/BookingCta.tsx`, `apps/admin/src/components/StudentList.tsx`, `packages/ui/src/portal/PackageList.tsx`.
- Non-component modules are camelCase `.ts`: `apps/api/src/academyTime.ts`, `apps/api/src/formCheck.ts`, `apps/api/src/calendar/payload.ts`, `packages/contracts/src/offers.ts`.
- Some modules in the web app use kebab-case: `apps/web/src/lib/seo-meta.ts`, `apps/web/src/lib/site-url.ts`, `apps/web/src/lib/visit-text.ts`, `apps/web/src/server/render-setup.tsx`. Treat kebab-case as the existing exception for `apps/web/src`, not the rule for new files. New non-component modules should use camelCase to match `apps/api/src`.
- Route files follow TanStack file routing: `apps/web/src/routes/book.$kind.tsx`, `apps/admin/src/routes/students.$id.tsx`. Do not rename them. `routeTree.gen.ts` is generated and must never be hand-edited (see AGENTS.md).
- Generated files use the `*.gen.ts` suffix and are excluded from lint and format: `packages/contracts/src/answers/*.gen.ts`, `apps/*/src/routeTree.gen.ts`.

**Functions:**

- camelCase for everything: `buttonClasses`, `usePageSeo`, `createBreadcrumbJsonLd`, `expandWeekly`, `captureLogs`.
- React/Solid components are named exports with PascalCase: `export function BookingCta(props: BookingCtaProps)` in `apps/web/src/components/BookingCta.tsx`.
- Hooks use the `use` prefix: `usePageSeo()` in `apps/web/src/lib/seo.ts`.
- Helper factories use `create`: `createCspNonce`, `createFormCheck()`, `createCached(key, load)`, `createPrivate(load)`.
- Test helper factories use plain verbs or nouns: `fixture()` in `apps/api/tests/fixture.ts`, `rule()` in `apps/api/tests/weeklyRule.ts`.

**Variables:**

- camelCase for locals. `UPPER_SNAKE_CASE` for module constants: `MIN_FILL_MS` (`packages/contracts/src/constants.ts`), `REQUEST_LIMIT`, `SITEMAP_LASTMOD` (`apps/web/src/server/http.ts`), `CALENDAR_CLIENT` (`apps/api/tests/calendarGoogle.ts`).
- Private class fields use TypeScript `private readonly` parameter properties: `constructor(private readonly db: DatabaseSync, ...)` in `apps/api/tests/localD1.ts`.

**Types and interfaces:**

- PascalCase names. Props interfaces are named `<Component>Props`: `BookingCtaProps` in `apps/web/src/components/BookingCta.tsx`.
- Domain types come from `@bubblychinese/contracts` and are re-exported from there: `Role`, `Site`, `Weekly`, `FailureTag`, `Warning` (imported in `apps/api/tests/fixture.ts`, `apps/api/src/report.ts`).
- Schemas built with `effect/Schema` use a `Schema` suffix for the value: `EventTimeSchema`, `AttendeeSchema`, `GoogleEventSchema`, `DeliveryInputSchema` (`apps/api/src/calendar/payload.ts`, `apps/api/src/outbox.ts`). Use the same for new schemas.
- Constant-like type unions use PascalCase: `OperationName` in `apps/api/src/report.ts`.

## Code Style

**Formatting:**

- Tool: `oxfmt` (`.oxfmtrc.json`). Run `pnpm format` to write, `pnpm format:check` in CI.
- Ignored by the formatter: `dist/**`, `.alchemy/**`, `.worktrees/**`, `pnpm-lock.yaml`, `**/*.gen.ts`, `lint/**`.
- No Prettier config, no `.editorconfig`. Formatting comes from `oxfmt` defaults. Do not hand-format against it.
- Double quotes, semicolons, and trailing commas are used throughout the sampled files.

**Linting:**

- Tool: `oxlint --type-aware --deny-warnings` with `.oxlintrc.json`. Zero warnings are allowed. Every category (`correctness`, `suspicious`, `perf`, `pedantic`) is set to `error`.
- The base rule set lives in `lint/type-safety.json`. Key rules:
  - `typescript/no-explicit-any`, `typescript/no-non-null-assertion`: error.
  - `typescript/consistent-type-assertions` with `assertionStyle: "never"`: type assertions (`as Foo`) are errors. `as const` is allowed.
  - `typescript/no-unsafe-*` (argument, assignment, call, member-access, return, type-assertion): error.
  - `typescript/ban-ts-comment`: `@ts-ignore` and `@ts-nocheck` banned. `@ts-expect-error` must carry a description.
  - `typescript/consistent-type-imports`: error. Use `import type` for type-only imports.
  - `no-console`: error. Only `scripts/**` may use `console`.
  - `stack/no-raw-d1`: error outside tests. Raw `.prepare(` is banned in source.
  - `stack/no-typed-sql`: error. `sql<T>` is banned. Decode with `.mapWith()` or `effect/Schema`.
- `.oxlintrc.json` turns off `eslint/max-lines`, `eslint/max-lines-per-function`, `eslint/no-negated-condition`, `unicorn/no-negated-condition`, `unicorn/prefer-query-selector`, and `typescript/strict-boolean-expressions`. Negated conditions and long functions are allowed.
- `jsx-a11y` is on, and `Link` is configured as an anchor component (`anchor-has-content`, `anchor-is-valid`).
- `reportUnusedDisableDirectives: "error"`: a stale suppression fails the lint.
- `lint/` is a copy of an external stack and must not be edited or formatted.

**Suppressions:**

- Every `oxlint-disable` must name one rule and give a reason after `--`. About 85 are in use. Nearly all are `no-await-in-loop` in tests, where sequential awaits are intentional.
- Example from `apps/api/tests/passwords.test.ts`:
  ```typescript
  // oxlint-disable-next-line no-await-in-loop -- each value is an independent case
  ```
- Prefer the block form `/* oxlint-disable no-await-in-loop -- reason */` only when a whole block is affected, as in `apps/admin/tests/lessons.dom.test.tsx`.

**TypeScript compiler (`tsconfig.base.json`):**

- `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `noImplicitOverride`, `noImplicitReturns`, `noFallthroughCasesInSwitch`, `noUnusedLocals`, `noUnusedParameters`, `isolatedModules`, `verbatimModuleSyntax`.
- Practical effects: index access returns `T | undefined` and must be narrowed. Optional props cannot be assigned `undefined` unless typed `| undefined`. `override` is required on overridden members (see `apps/api/src/failure.ts`, where `Unconfirmed extends Failure` is written as a subclass).
- `jsxImportSource: "@solidjs/web"`. JSX is Solid JSX, not React.

## Import Organization

**Order (observed):**

1. Package imports from external npm packages (`effect`, `vitest`, `@solidjs/web`, `@tanstack/solid-router`).
2. Workspace imports (`@bubblychinese/contracts`, `@bubblychinese/ui`, `@bubblychinese/portal`).
3. Relative imports (`../src/...`, `./...`).

Example from `apps/api/tests/fixture.ts`: type import from `@bubblychinese/contracts`, then local test helpers, then `../src/...` modules.

**Path aliases:** No path aliases are configured in `tsconfig.base.json`. Use workspace package names and relative paths. Subpath exports are used for workspace packages: `@bubblychinese/contracts/constants`, `@bubblychinese/contracts/offers`, `@bubblychinese/portal/navigation`, `@bubblychinese/portal/client`, `@bubblychinese/ui/tokens.css`.

**Browser-safe imports:** Browser code imports `@bubblychinese/contracts/constants` instead of the package root to avoid bundling Effect (see `apps/web/tests/book.hydrate.test.tsx`).

**Type-only imports:** Always `import type`. Inline type modifiers appear in mixed imports: `import { type ApiEnv, handle } from "../src/index"` in `apps/api/tests/fixture.ts`.

## Error Handling

**API (Effect v4):**

- Expected, user-visible errors are `TaggedError` subclasses from `effect/Data`. The base is `Failure` in `apps/api/src/failure.ts`:
  ```typescript
  export class Failure extends TaggedError("Failure")<{ tag: FailureTag; message: string }> {
    constructor(tag: FailureTag) {
      super({ tag, message: tag });
    }
  }
  ```
- Specialised failures extend `Failure` and add fields: `Unconfirmed` carries `warnings`.
- Only `Failure` errors reach the browser. Anything else becomes a temporary failure. Keep it that way: throw a `Failure` with a `FailureTag` for anything a user should see.
- Effect pipelines use `Effect.gen(function* () { ... })` (about 4 uses in `apps/api/src/http.ts`) and `Effect.fn`. Some code is still plain async/await. Follow the file you are editing.
- Input is decoded with `effect/Schema` (`Schema.Struct`, `Schema.decodeUnknownSync`, `Schema.fromJsonString`). Do not cast input. Decode it.

**Logging errors in the API:**

- Use `report()` from `apps/api/src/report.ts` inside Effect, or `reportNow()` outside it.
- An entry holds only an `OperationName` from the closed union in that file, a failure tag, and the request ID shown to the caller.
- Never log messages, paths, personal IDs, or provider responses.

**Web/UI:**

- Browser code does not use `console`. Errors surface as UI state.
- `Schema.is` is used as a type guard: `const isLogin = Schema.is(Schema.Struct({ ... }))` in `apps/api/src/auth.ts`. Prefer a guard over `as`.
- Where a value is required and absent, throw with a clear message rather than using `!`: `if (!Page) throw new Error("The page is missing");` (`apps/web/tests/a11y.test.tsx`).

## Logging

**Framework:**

- API: Effect `Logger` plus the `report()` helper (`apps/api/src/report.ts`). Logs are structured JSON with `level`, `message`, and `annotations`.
- Web and portals: none. Do not add `console` calls.
- Scripts in `scripts/` may use `console`.

**Patterns:**

- Log only operation names and failure tags. Tests read logs with `captureLogs()` from `apps/api/tests/logs.ts`, which spies on `console` and decodes each line with `Schema`.

## Comments

**When to comment:**

- Comments explain why something is the way it is, especially a constraint or a platform limit. Examples observed:
  - `// D1 refuses statements with more values than this.` (`apps/api/tests/localD1.ts`)
  - `// Shared chunks add exports to the entry, and workerd accepts only handlers there.` (`apps/api/vite.config.ts`)
  - `// Ines has to confirm all of these first.` (`apps/api/src/failure.ts`)
- Comments are short full sentences in English. Keep them that way.
- Do not restate the code.

**JSDoc/TSDoc:**

- Not used as a rule. Doc comments are sparse. Exported helpers in `apps/api/src` mostly rely on names and short `//` comments above the declaration.

**Other annotations:**

- `// @ts-expect-error <reason>` is the only allowed TypeScript suppression, and it must include a reason. Example in `apps/admin/tests/request.test.ts`: `// @ts-expect-error A method that doesn't exist.`
- `// oxlint-disable-next-line <rule> -- <reason>` as described under Code Style.

## Function Design

**Size:** No line or function limit is enforced (both rules are off). Keep functions focused anyway. Split out pure helpers, as `apps/api/src/weekly.ts` and `apps/api/src/availability.ts` do.

**Parameters:**

- Positional parameters are the norm, as in `forward(request, site, origin, api)` in `apps/api/src/index.ts`.
- Use `exactOptionalPropertyTypes`-compatible optional props: write `foo?: string | undefined` only when `undefined` must be passed explicitly.
- Props are destructured with `props.x` (not destructured at the parameter), because Solid tracks props by access. See `apps/web/src/components/BookingCta.tsx`: `props.title ?? "..."`. Use `omit()` from `solid-js` to split props (AGENTS.md).

**Return Values:**

- Explicit return types on exported functions where the type is not obvious. `noImplicitReturns` is enforced.
- Functions that can fail return a `Failure` through Effect rather than throwing a bare `Error`.

## Module Design

**Exports:**

- Named exports only. No default exports in the sampled source, except route modules and `vitest.config.ts`/`playwright.config.ts`/Vite configs, which must default-export.
- Mirror the existing name: a file `apps/web/src/components/YouTubeFacade.tsx` exports `YouTubeFacade`.

**Barrel files:**

- Used in packages only, to define the public surface: `packages/ui/src/index.ts`, `packages/ui/src/portal/index.ts`, `packages/portal/src/index.ts`, `packages/contracts/src/index.ts`.
- Inside apps, import from the concrete module, not from a barrel.

## Styling (web and portals)

- No Tailwind. Plain modular CSS with Cascade Layers declared in `packages/ui/src/tokens.css` (`@layer reset, tokens, base, components, layout`).
- Class names are BEM with a `bc-` prefix: `bc-final-cta`, `bc-final-cta__box`, `bc-final-cta__inner`, `bc-eyebrow` (`apps/web/src/components/BookingCta.tsx`).
- Use the design tokens from `@bubblychinese/ui/tokens.css` rather than hard-coded values. See `DESIGN.md` for the design system.
- Use `buttonClasses({ variant, size })` from `@bubblychinese/ui` for button styling, not hand-written button class strings.

## Accessibility and Stable IDs

- Interactive elements carry stable `id` attributes, built from a prefix prop. In `BookingCta`, `id={\`${props.idPrefix}-book\`}`. The hydration tests compare these IDs between server and browser (`apps/web/tests/idProbe.tsx`), so do not generate them randomly.
- Each section uses `aria-labelledby` pointing at its heading `id`.
- Chinese text is wrapped in `lang="zh-Hant"` or `lang="zh-Hans"` with class `bc-font-cjk`.

## Content and i18n

- English only, `<html lang="en">`. No i18n library.
- Shared copy lives in `apps/web/src/data/content.ts`. Put page-specific copy in the route file.
- Every content page calls `usePageSeo()` from `apps/web/src/lib/seo.ts`.

## Security-Relevant Conventions

- Do not read or commit secrets. `.env*` files are forbidden. Use `VITE_*` for client values (`apps/web/src/lib/env.ts`).
- Never put a booking token in a request URL, a log, or stored state. It lives after `#` in `/booking#<token>` (AGENTS.md).
- No feature flags or on/off variables. Unfinished work stays on its branch (AGENTS.md).
- Browser code never uses raw storage for private data. Use `createPrivate` or `createCached` from `@bubblychinese/portal`.

---

_Convention analysis: 2026-12-26_
