# Phase 1: Clear Ways Between Website and Portal - Pattern Map

**Mapped:** 2026-12-26
**Files analyzed:** 27 (2 new, 24 modified, 1 regenerated)
**Analogs found:** 27 / 27

## File Classification

| New/Modified File                                  | Status     | Role            | Data Flow        | Closest Analog                                                                                                                     | Match Quality |
| -------------------------------------------------- | ---------- | --------------- | ---------------- | ---------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| `apps/web/src/components/SiteHeader.tsx`           | modify     | component       | event-driven     | `apps/web/src/components/SiteHeader.tsx` + `apps/web/src/components/BookingCta.tsx`                                                | exact         |
| `apps/web/src/components/SiteFooter.tsx`           | modify     | component       | static-render    | `apps/web/src/components/SiteFooter.tsx` + `apps/web/src/components/BookingCta.tsx`                                                | exact         |
| `apps/web/src/styles/sections.css`                 | modify     | stylesheet      | static-css       | `apps/web/src/styles/sections.css`                                                                                                 | exact         |
| `packages/contracts/src/constants.ts`              | modify     | utility         | transform        | `packages/contracts/src/constants.ts`                                                                                              | exact         |
| `packages/contracts/src/accounts.ts`               | modify     | schema          | transform        | `packages/contracts/src/accounts.ts`                                                                                               | exact         |
| `packages/contracts/src/auth.ts`                   | modify     | route-contract  | request-response | `packages/contracts/src/auth.ts`                                                                                                   | exact         |
| `packages/contracts/src/answers/portal.gen.ts`     | regenerate | generated-check | transform        | `apps/api/tests/answers.test.ts` (snapshot generator)                                                                              | exact         |
| `apps/api/src/authRoutes.ts`                       | modify     | controller      | request-response | `apps/api/src/authRoutes.ts`                                                                                                       | exact         |
| `packages/portal-ui/src/navigation.ts`             | modify     | utility         | event-driven     | `packages/portal-ui/src/navigation.ts`                                                                                             | exact         |
| `packages/portal-ui/src/cached.ts`                 | modify     | hook            | request-response | `packages/portal-ui/src/cached.ts`                                                                                                 | exact         |
| `packages/portal-ui/src/private.ts`                | modify     | hook            | request-response | `packages/portal-ui/src/private.ts`                                                                                                | exact         |
| `packages/portal-ui/src/session.ts`                | modify     | utility         | request-response | `packages/portal-ui/src/session.ts`                                                                                                | exact         |
| `packages/portal-ui/src/client.ts`                 | modify     | service         | request-response | `packages/portal-ui/src/client.ts`                                                                                                 | exact         |
| `packages/portal-ui/src/GoogleButton.tsx`          | modify     | component       | request-response | `packages/portal-ui/src/GoogleButton.tsx`                                                                                          | exact         |
| `packages/portal-ui/src/AuthForms.tsx`             | modify     | component       | request-response | `packages/portal-ui/src/AuthForms.tsx`                                                                                             | exact         |
| `packages/portal-ui/src/SignedInPage.tsx`          | modify     | component       | request-response | `packages/portal-ui/src/SignedInPage.tsx`                                                                                          | exact         |
| `packages/portal-ui/src/portal.css`                | modify     | stylesheet      | static-css       | `packages/portal-ui/src/portal.css`                                                                                                | exact         |
| `apps/members/src/components/NextLesson.tsx`       | create     | component       | request-response | `apps/admin/src/components/Today.tsx` + `apps/members/src/components/MyLessons.tsx` + `apps/members/src/components/MyPackages.tsx` | exact         |
| `apps/members/src/routes/index.tsx`                | modify     | route           | request-response | `apps/admin/src/routes/index.tsx` + `apps/members/src/routes/index.tsx`                                                            | exact         |
| `apps/members/src/routes/packages.tsx`             | modify     | route           | static-render    | `apps/members/src/routes/packages.tsx`                                                                                             | exact         |
| `apps/members/src/routes/__root.tsx`               | modify     | route           | static-render    | `apps/members/src/routes/__root.tsx`                                                                                               | exact         |
| `apps/members/src/components/BuyPackage.tsx`       | modify     | component       | request-response | `apps/members/src/components/BuyPackage.tsx` + `apps/members/src/components/CancelForm.tsx`                                        | exact         |
| `apps/members/tests/navigation.unit.test.ts`       | create     | test            | pure-unit        | `apps/members/tests/time.unit.test.ts`                                                                                             | exact         |
| `apps/web/tests/components.dom.test.tsx`           | modify     | test            | dom-render       | `apps/web/tests/components.dom.test.tsx` + `apps/web/tests/renderSsrDocument.tsx`                                                  | exact         |
| `apps/members/tests/portal.dom.test.tsx`           | modify     | test            | dom-render       | `apps/members/tests/portal.dom.test.tsx` + `apps/members/tests/packages.dom.test.tsx` + `apps/admin/tests/today.dom.test.tsx`      | exact         |
| `apps/admin/tests/cached.dom.test.tsx`             | modify     | test            | dom-render       | `apps/admin/tests/cached.dom.test.tsx`                                                                                             | exact         |
| `apps/api/tests/auth.test.ts` & `contract.test.ts` | modify     | test            | request-response | `apps/api/tests/auth.test.ts` + `apps/api/tests/contract.test.ts` + `apps/api/tests/google.ts`                                     | exact         |
| `tests/identity/{orders,access,website}.spec.ts`   | modify     | test            | browser-e2e      | `tests/identity/orders.spec.ts` + `tests/identity/access.spec.ts` + `tests/identity/website.spec.ts`                               | exact         |

---

## Pattern Assignments

### 1. Website Sign-In Entry (`NAV-01`)

#### `apps/web/src/components/SiteHeader.tsx` (component, event-driven)

**Analogs:** `apps/web/src/components/SiteHeader.tsx` (in-place) + `apps/web/src/components/BookingCta.tsx`

**Imports & `getMembersUrl()` pattern** (`apps/web/src/components/BookingCta.tsx` lines 1-13):

```tsx
import { BobaMascot, buttonClasses } from "@bubblychinese/ui";
import { Link } from "@tanstack/solid-router";
import { getMembersUrl } from "../lib/env";

export function BookingCta(props: BookingCtaProps) {
  const membersUrl = getMembersUrl();
```

**External portal link pattern** (`apps/web/src/components/BookingCta.tsx` line 44):

- Use an ordinary `<a>` (not TanStack Router `<Link>`, because `members.` is a separate origin), without `target="_blank"` (same-tab handoff to the portal).

```tsx
<a id={`${props.idPrefix}-class`} href={membersUrl} class="bc-final-cta__secondary">
  Already a student? Sign in to book your lessons
</a>
```

**Header actions & mobile drawer pattern** (`apps/web/src/components/SiteHeader.tsx` lines 97-195):

- Desktop actions sit inside `<div class="bc-header__actions">` before `<span class="bc-header__desktop-cta">` (keep `#header-cta-book` as the sole coral CTA). Give the desktop sign-in link `id="header-link-signin"` and reuse/extend `.bc-header__nav-link` styling (hidden below `768px` so the 390px bar stays uncluttered).
- Mobile drawer links live inside `<div id="mobile-nav-drawer" class="bc-header__drawer">` inside `<nav aria-label="Mobile navigation" class="bc-container bc-header__drawer-nav">`, right after `<For each={NAV_ITEMS}>` and before `<div class="bc-header__drawer-cta">`. Give it `id="mobile-nav-link-signin"`, `href={membersUrl}`, `onClick={closeMobile}`, `class="bc-header__drawer-link"`.
- Keep SolidJS 2.0 two-arg `createEffect(() => location().pathname, () => { setMobileOpen(false); })` (lines 43-48) and cleanup-returning `createEffect(() => mobileOpen(), (isOpen) => { ... return () => { ... }; })` (lines 50-64).

---

#### `apps/web/src/components/SiteFooter.tsx` (component, static-render)

**Analogs:** `apps/web/src/components/SiteFooter.tsx` (in-place) + `apps/web/src/components/BookingCta.tsx`

**Imports & env getters pattern** (`apps/web/src/components/SiteFooter.tsx` lines 1-10):

```tsx
import { BobaMascot } from "@bubblychinese/ui";
import { Link } from "@tanstack/solid-router";
import { SITE_META } from "../data/content";
import { getAppUrl, getMembersUrl } from "../lib/env";

const COPYRIGHT_YEAR = 2026;

export function SiteFooter() {
  const appUrl = getAppUrl();
  const membersUrl = getMembersUrl();
```

**Footer link group pattern** (`apps/web/src/components/SiteFooter.tsx` lines 25-37):

```tsx
<nav aria-label="Footer pages" class="bc-footer__links">
  <Link id="footer-link-classes" to="/classes" class="bc-footer__link">
    Classes
  </Link>
  <Link id="footer-link-pricing" to="/pricing" class="bc-footer__link">
    Pricing
  </Link>
  <Link id="footer-link-about" to="/about" class="bc-footer__link">
    About
  </Link>
  <a id="footer-link-signin" href={membersUrl} class="bc-footer__link">
    Sign in
  </a>
</nav>
```

- Note: Prerendered static HTML (`apps/web/prerender.ts`) renders `SiteHeader` and `SiteFooter` at build time. `getMembersUrl()` reads build-time `import.meta.env.VITE_MEMBERS_URL` (`apps/web/src/lib/env.ts` lines 18-20) and never touches request/cookies/time — safe for prerendering.

---

#### `apps/web/src/styles/sections.css` (stylesheet, static-css)

**Analog:** `apps/web/src/styles/sections.css` lines 1-205 (`@layer components`)

**Cascade layer & BEM convention** (`apps/web/src/styles/sections.css` lines 1, 69-125):

```css
@layer components {
  .bc-header__nav {
    display: none;
    align-items: center;
    gap: var(--space-1);
  }

  @media (min-width: 768px) {
    .bc-header__nav {
      display: flex;
    }
  }

  .bc-header__nav-link {
    display: inline-flex;
    align-items: center;
    border-radius: var(--radius-pill);
    padding: var(--space-2) var(--space-4);
    font-family: var(--font-sans);
    font-size: var(--text-sm);
    font-weight: 600;
    color: var(--color-ink-secondary);
    transition:
      background-color var(--duration-fast) var(--ease-out),
      color var(--duration-fast) var(--ease-out);
  }

  .bc-header__actions {
    display: flex;
    flex-shrink: 0;
    align-items: center;
    gap: 0.625rem;
  }

  .bc-header__desktop-cta {
    display: none;
  }

  @media (min-width: 640px) {
    .bc-header__desktop-cta {
      display: inline-flex;
    }
  }
}
```

- Add `.bc-header__signin` (hidden `< 768px`, `display: inline-flex` at `min-width: 768px`, `white-space: nowrap`, `min-height: 2.75rem`, reusing `.bc-header__nav-link` tokens) inside `@layer components` right beside `.bc-header__desktop-cta`. No Tailwind, only tokens from `@bubblychinese/ui/tokens.css`.

---

### 2. Return to Intended Portal Page (`NAV-02`, `NAV-03`, `NAV-04`)

#### `packages/contracts/src/constants.ts` (utility, transform)

**Analog:** `packages/contracts/src/constants.ts` lines 1-42

**Effect-free shared helper pattern** (`packages/contracts/src/constants.ts` lines 1-4, 33-42):

```ts
// Free of Effect, so browser code can import these without loading it.
export const PASSWORD_LENGTH = { min: 12, max: 128 } as const;
export const EMAIL_PATTERN = /^[^\s@\p{Cc}\p{DI}]+@[^\s@\p{Cc}\p{DI}]+\.[^\s@\p{Cc}\p{DI}]+$/u;
export const VISITOR_NAME_LENGTH = 80;
export const GOALS_LENGTH = 1000;
export const MIN_FILL_MS = 2000;
```

- **Why here:** `packages/contracts/package.json` exports `"./constants": "./src/constants.ts"`, and `packages/contracts/src/index.ts` re-exports `export * from "./constants"`. Placing `safeReturnPath(value: string | null | undefined): string | null` (and `RETURN_PATH_MAX`, `PORTAL_ENTRY_PATHS`) in `packages/contracts/src/constants.ts` lets BOTH `packages/portal-ui/src/navigation.ts` (importing `@bubblychinese/contracts/constants` with zero Effect bundle cost) and `apps/api/src/authRoutes.ts` (importing `@bubblychinese/contracts`) share one identical validator.
- **Critical `answers.test.ts` constraint (`apps/api/tests/answers.test.ts` lines 290-303):** Every string literal containing `/api/` in `apps/` or `packages/` is audited by `"no page asks the API past the contracts"` and ONLY exact `"/api/"` or declared routes are permitted. Checking `!pathname.startsWith("/api/")` (exact string `"/api/"`) passes this test cleanly.
- **Validation rules from `01-CONTEXT.md`:**
  - Must be non-empty string, length `<= RETURN_PATH_MAX` (e.g. `256` or `512`), start with `"/"`, NOT start with `"//"`, contain no `"\\"` and no ASCII/Unicode control chars (`/[\p{Cc}]/u`).
  - Parse with `URL.parse(value, "https://portal.invalid")` (no `new URL` throw) and confirm `parsed.origin === "https://portal.invalid"`, `parsed.hash === ""` (or strip/reject hash), `parsed.pathname !== "/"`, `!parsed.pathname.startsWith("/api/")`, and `!PORTAL_ENTRY_PATHS.has(parsed.pathname)` (`"/login"`, `"/activate"`, `"/recover"`, `"/reset"`).
  - Return `parsed.pathname + parsed.search` (canonicalized, safe same-origin relative path) or `null`.

---

#### `packages/contracts/src/accounts.ts` (schema, transform)

**Analog:** `packages/contracts/src/accounts.ts` lines 1-37

**Effect v4 Schema & `Schema.optionalKey` pattern** (`packages/contracts/src/accounts.ts` lines 20-37):

```ts
export const EnrollPasswordSchema = Schema.Struct({
  password: PasswordSchema,
  // Administrator only. A student's name comes from the record Ines created.
  name: Schema.optionalKey(Schema.Trim.check(Schema.isMinLength(1), Schema.isMaxLength(100))),
});
// ...
export const GoogleUrlSchema = Schema.String.check(
  Schema.isPattern(/^https:\/\/accounts\.google\.com\//u),
);
export const GoogleStartSchema = Schema.Struct({ url: GoogleUrlSchema });
```

- **Add `GoogleSignInSchema`:**
  ```ts
  export const GoogleSignInSchema = Schema.Struct({
    next: Schema.optionalKey(Schema.String.check(Schema.isMaxLength(RETURN_PATH_MAX))),
  });
  ```
- **Critical contract generator constraints (`apps/api/tests/answers.test.ts` lines 38-78, 272-280):**
  - MUST use `Schema.optionalKey(...)`, NEVER `Schema.optional(...)` (line 274 explicitly throws on `Schema.optional`).
  - Browser check generator (`rulesOf`) supports ONLY `isMinLength`, `isMaxLength`, `isBetween`, `isPattern` (max one pattern per string), `isTrimmed`, `isInt`, `isFinite`. Any custom `Schema.makeFilter` MUST either be annotated `{ onlyInApi: true }` or be enforced in `authRoutes.ts` via `safeReturnPath(...)` (recommended: keep `GoogleSignInSchema` simple with `Schema.optionalKey(Schema.String.check(Schema.isMaxLength(RETURN_PATH_MAX)))` and normalize/validate `next` with `safeReturnPath` in `authRoutes.ts`, so invalid `next` either degrades safely to `"/"` or rejects with `Validation` per spec).

---

#### `packages/contracts/src/auth.ts` (route-contract, request-response)

**Analog:** `packages/contracts/src/auth.ts` lines 27-46

**Endpoint declaration pattern** (`packages/contracts/src/auth.ts` lines 27-46):

```ts
const start = { success: GoogleStartSchema, error: StatusErrors };
const change = { success: HttpApiSchema.NoContent, error: StatusErrors };

export const AuthGroup = HttpApiGroup.make("auth").add(
  // ...
  HttpApiEndpoint.post("signInWithGoogle", "/api/auth/sign-in/google", {
    payload: GoogleSignInSchema,
    ...start,
  }),
```

- Keep `Changes` unannotated (`null`) on `signInWithGoogle` so `apps/api/tests/answers.test.ts` line 213 (`"POST /api/auth/sign-in/google": null`) stays unchanged.
- Note: `enrollWithGoogle` and `linkGoogle` keep `start` without `payload`.

---

#### `packages/contracts/src/answers/portal.gen.ts` (generated-check, transform)

**Analog:** `packages/contracts/src/answers/portal.gen.ts` lines 1-40

- **NEVER hand-edit.** Regenerate with:
  ```bash
  pnpm --filter @bubblychinese/api exec vitest run tests/answers.test.ts -u
  ```
- Notice how `POST /api/auth/sign-in/google` will change from `input: is({ fields: {} })` to `input: is({ fields: { body: { fields: { next: { optional: { text: { max: ... } } } } } } })`.

---

#### `apps/api/src/authRoutes.ts` (controller, request-response)

**Analog:** `apps/api/src/authRoutes.ts` lines 44-110, 193-219

**Decoder & body reading pattern** (`apps/api/src/authRoutes.ts` lines 44-50, 68-74):

```ts
const isGoogleUrl = Schema.is(GoogleUrlSchema);
const decodeSignIn = Schema.decodeUnknownSync(SignInSchema);
const decodeGoogleSignIn = Schema.decodeUnknownSync(GoogleSignInSchema);
// ...
async function readBody<A>(request: Request, decode: (input: unknown) => A): Promise<A> {
  try {
    return decode(await request.json());
  } catch {
    throw new Failure("Validation");
  }
}
```

- **Important backward-compatibility note for empty body:** Existing API test helper `apps/api/tests/google.ts` lines 63-73 sends `POST /api/auth/sign-in/google` with NO request body, and `apps/api/tests/auth.test.ts` line 67 sends `post({ scopes: ["x"] })`. Because `apps/api/src/http.ts` line 189 registers `signInWithGoogle` with `.handleRaw(...)`, `authRoutes.ts` reads the body itself. Reading `const text = await request.text();` and treating `text === ""` as `{}` (while invalid JSON throws `new Failure("Validation")`) keeps empty-body callers working, while `decodeGoogleSignIn` ignores excess keys (`scopes: ["x"]`) by default.
- **`toGoogle` callback URL pattern** (`apps/api/src/authRoutes.ts` lines 76-109):

```ts
async function toGoogle(
  { request, env, portal }: AuthCall,
  path: string,
  pages: { done: string; failed: string },
  options: object = {},
) {
  const origin = env.ORIGINS[portal];
  const response = await post(request, env, portal, path, {
    provider: "google",
    callbackURL: origin + pages.done,
    errorCallbackURL: origin + pages.failed,
    ...options,
  });
  // ...
}

export async function signInWithGoogle(call: AuthCall): Promise<{ url: string }> {
  const { request, env, portal } = call;
  await limitSource(request, env, "google");
  const { next } = await readOptionalBody(request, decodeGoogleSignIn);
  const target = safeReturnPath(next);
  const pages = {
    done: target ?? "/",
    failed: target ? "/login?next=" + encodeURIComponent(target) : "/login",
  };
  const first = portal === "admin" && (await awaitsAdmin(env));
  const options = first ? { requestSignUp: true } : {};
  const { url, cookies } = await toGoogle(call, "/sign-in/social", pages, options);
  call.cookies.push(...cookies);
  return { url };
}
```

- Note: If `next` is supplied and `safeReturnPath(next)` is `null`, decide clearly whether to fall back to `"/"` (matches `01-CONTEXT.md`: "When the current path is `/` or invalid, redirect to plain `/login` without `?next=`") or reject with `Validation` — falling back to `null` (so `done: "/"`, `failed: "/login"`) guarantees open-redirect safety even for tampered payloads without breaking edge cases. Check `finishGoogle` (lines 194-219) as well: Better Auth appends `&error=...` cleanly when `errorCallbackURL` already has `?next=...`, and on Better Auth `< 400` redirects `finishGoogle` passes the redirect `response` straight through.

---

#### `packages/portal-ui/src/navigation.ts` (utility, event-driven)

**Analog:** `packages/portal-ui/src/navigation.ts` lines 1-86

**Existing navigation & arrival pattern** (`packages/portal-ui/src/navigation.ts` lines 1-25, 62-75):

```ts
// Always loads a new page, so nothing private stays in memory. For everything that begins or ends a
// session.
export function go(url: string): void {
  window.location.assign(url);
}
// ...
const ENTRIES = new Set(["/login", "/activate", "/recover", "/reset"]);
const isInside = ({ origin, pathname }: URL | Location) =>
  origin === window.location.origin && !ENTRIES.has(pathname) && !pathname.startsWith("/api/");
// ...
interface Arrival {
  token: string | null;
  error: string | null;
  next: string | null;
}

// Reads what an email link or a trip to Google left in the address, then removes it.
export function takeArrival(): Arrival {
  const { hash, search, pathname } = window.location;
  const token = hash.length > 1 ? hash.slice(1) : null;
  const params = new URLSearchParams(search);
  const error = params.get("error");
  const next = safeReturnPath(params.get("next"));
  if (token !== null || error !== null) {
    const kept = next !== null && pathname === "/login" ? "?next=" + encodeURIComponent(next) : "";
    window.history.replaceState(window.history.state, "", pathname + kept);
  }
  return { token, error, next };
}
```

- **Add `loginPathFor(path: string)` and `goToLogin()`:**
  ```ts
  export function loginPathFor(path: string): string {
    const next = safeReturnPath(path);
    return next === null ? "/login" : "/login?next=" + encodeURIComponent(next);
  }

  export function goToLogin(): void {
    go(loginPathFor(window.location.pathname + window.location.search));
  }
  ```
- **Mocking compatibility note:** Existing DOM tests (`apps/members/tests/portal.dom.test.tsx` line 17, `apps/admin/tests/cached.dom.test.tsx` line 8, `apps/members/tests/lessons.dom.test.tsx` line 12) mock `go` via:
  ```ts
  vi.mock("@bubblychinese/portal-ui/navigation", async (original) => ({
    ...(await original<object>()),
    go: vi.fn(),
  }));
  ```
  **CRITICAL ESM GOTCHA:** In ESM, if `goToLogin()` inside `navigation.ts` calls the local `go(...)` binding directly, `vi.mock("@bubblychinese/portal-ui/navigation", ...)` replacing the _exported_ `go` will NOT intercept internal calls to `go` inside `navigation.ts`!
  - Either call `go(loginPathFor(window.location.pathname + window.location.search))` in `cached.ts` / `private.ts` / `session.ts` (importing both `go` and `loginPathFor` from `./navigation`, so mocked `go` IS called directly and every existing `expect(go).toHaveBeenCalledWith(...)` test works with zero test-harness breakage!), OR mock `goToLogin` in every test file.
  - Calling `go(loginPathFor(currentLocation()))` in `cached.ts`, `private.ts`, and `session.ts` (or exposing `currentLoginPath()` from `navigation.ts` and calling `go(currentLoginPath())`) preserves 100% compatibility with all 3 existing `vi.mock("@bubblychinese/portal-ui/navigation", ... { go: vi.fn() })` suites!

---

#### `packages/portal-ui/src/cached.ts`, `private.ts`, `session.ts` (hooks/utilities, request-response)

**Analogs:**

- `packages/portal-ui/src/cached.ts` lines 77-82
- `packages/portal-ui/src/private.ts` lines 26-31
- `packages/portal-ui/src/session.ts` lines 6-11

**Exact lines to update:**

- `cached.ts` lines 78-82:
  ```ts
  const end = () => {
    forgetAnswers();
    setState({ status: "signed-out" });
    go(loginPathFor(window.location.pathname + window.location.search));
  };
  ```
- `private.ts` lines 26-31:
  ```ts
  const ended = result.failure === "Unauthenticated" || result.failure === "Forbidden";
  if (keeps && !ended && state().status === "ready") return false;
  setState({ status: ended ? "signed-out" : "failed" });
  if (ended) go(loginPathFor(window.location.pathname + window.location.search));
  ```
- `session.ts` lines 7-11:
  ```ts
  export function leaveIfEnded(failure: FailureTag): boolean {
    const ended = failure === "Unauthenticated" || failure === "Forbidden";
    if (ended) go(loginPathFor(window.location.pathname + window.location.search));
    return ended;
  }
  ```
- **Do NOT change** `packages/portal-ui/src/SignedInPage.tsx` line 107:
  ```ts
  if (result.ok || result.failure === "Unauthenticated") go("/login");
  ```
  Explicit sign-out stays clean with plain `"/login"` (no `?next=`).

---

#### `packages/portal-ui/src/client.ts` (service, request-response)

**Analog:** `packages/portal-ui/src/client.ts` lines 142-186

**Existing `startGoogle` pattern** (`packages/portal-ui/src/client.ts` lines 142-186):

```ts
export type GoogleStart = "sign-in" | "enroll" | "methods";

const GOOGLE_STARTS = {
  "sign-in": "POST /api/auth/sign-in/google",
  enroll: "POST /api/auth/enroll/google",
  methods: "POST /api/auth/methods/google",
} as const satisfies Record<GoogleStart, Route>;
// ...
  startGoogle: (start: GoogleStart, next?: string | null) =>
    pick(
      start === "sign-in"
        ? request("POST /api/auth/sign-in/google", {
            body: next ? { next } : {},
          })
        : request(GOOGLE_STARTS[start], {}),
      ({ url }) => url,
    ),
```

- Notice how narrowing `start === "sign-in"` keeps TypeScript's `RouteInput<R>` strictly satisfied (no type assertions!) because `"POST /api/auth/sign-in/google"` has `body: { next?: string }` while `"enroll"` and `"methods"` have no `body`.

---

#### `packages/portal-ui/src/GoogleButton.tsx` (component, request-response)

**Analog:** `packages/portal-ui/src/GoogleButton.tsx` lines 1-25

**Props & click handler pattern** (`packages/portal-ui/src/GoogleButton.tsx` lines 6-24):

```tsx
export function GoogleButton(
  props: ParentProps<{
    start: GoogleStart;
    next?: string | null;
    onFailure: (failure: FailureTag) => void;
  }>,
) {
  const [busy, setBusy] = createSignal(false);
  let running = false;
  const open = async () => {
    if (running) return;
    running = true;
    setBusy(true);
    const result = await portalClient.startGoogle(props.start, props.next);
    if (result.ok) {
      go(result.value);
      return;
    }
    running = false;
    setBusy(false);
    props.onFailure(result.failure);
  };
```

- Existing callers in `packages/portal-ui/src/Settings.tsx` (`start="methods"`) and `packages/portal-ui/src/Activation.tsx` (`start="enroll"`) remain unchanged because `next` is optional.

---

#### `packages/portal-ui/src/AuthForms.tsx` (component, request-response)

**Analog:** `packages/portal-ui/src/AuthForms.tsx` lines 21-77

**`SignInForm` arrival + redirect pattern** (`packages/portal-ui/src/AuthForms.tsx` lines 23-58):

```tsx
export function SignInForm(props: PortalProps) {
  const [problem, setProblem] = createSignal<string>();
  const [next, setNext] = createSignal<string | null>(null);
  const { busy, run } = createTask();
  onSettled(() => {
    const arrival = takeArrival();
    setNext(arrival.next);
    if (arrival.error !== null) setProblem(arrivalMessage(arrival.error, props.portal));
  });
  const submit = (event: Submit) => {
    const field = readForm(event);
    void run(async () => {
      setProblem(undefined);
      const result = await portalClient.signIn(field("email"), field("password"));
      if (result.ok) {
        go(next() ?? "/");
        return;
      }
      // ...
    });
  };
  return (
    <div class="bc-portal-form">
      <Show when={problem()}>{(message) => <Notice tone="problem">{message()}</Notice>}</Show>
      <GoogleButton
        start="sign-in"
        next={next()}
        onFailure={(failure) => {
          setProblem(failureMessage(failure));
        }}
      >
        Continue with Google
      </GoogleButton>
```

- **Hydration & SSR safety:** Reading `window.location` inside `onSettled()` (NOT during SSR render!) preserves neutral SSR HTML (`apps/members/tests/ssr.test.tsx`, `portal.hydrate.test.tsx`). Passing `next={next()}` reactively into `<GoogleButton>` ensures `props.next` is read inside `open()` on click after `onSettled()` has run.

---

#### `apps/members/src/components/BuyPackage.tsx` (component, request-response)

**Analogs:** `apps/members/src/components/BuyPackage.tsx` lines 40-65, 130-137 + `apps/members/src/components/CancelForm.tsx` line 44

**Mutation failure & `leaveIfEnded` pattern** (`apps/members/src/components/BuyPackage.tsx` lines 50-61):

```tsx
const result = await portalClient.placeOrder(order, keyFor(order));
if (left()) return;
if (result.ok) setPlaced(result.value);
else if (!leaveIfEnded(result.failure))
  setProblem(
    failureMessage(result.failure, {
      TemporaryFailure:
        "We can’t tell whether your order arrived. Press the button again, you won’t order twice.",
    }),
  );
```

- Also update line 134 back-link label from `"Back to your profile"` to `"Back to Home"` (matching `HOME-01` framing). Keep `id="buy-done"`.

---

### 3. Student Portal Start Page (`HOME-01`, `HOME-02`, `HOME-03`, `HOME-04`)

#### `packages/portal-ui/src/SignedInPage.tsx` (component, request-response)

**Analog:** `packages/portal-ui/src/SignedInPage.tsx` lines 41-55, 121-130

**Navigation definition pattern** (`packages/portal-ui/src/SignedInPage.tsx` lines 41-55):

```tsx
const NAVIGATION: Record<Portal, { href: string; label: string }[]> = {
  members: [
    { href: "/", label: "Home" },
    { href: "/lessons", label: "Lessons" },
    { href: "/settings", label: "Settings" },
  ],
  admin: [
    { href: "/", label: "Today" },
    // ...
  ],
};
```

- Line 124 computes `id={"nav-link-" + item.label.toLowerCase()}`, so changing `"Profile"` to `"Home"` automatically produces `id="nav-link-home"`.

---

#### `apps/members/src/components/NextLesson.tsx` (NEW — component, request-response)

**Analogs:**

- `apps/admin/src/components/Today.tsx` lines 109-165 (`LessonGroup` rendering `DayLeaf`, `LessonTime`, `LessonState`, and `webAddress(lesson.zoomUrl)` Zoom link)
- `apps/members/src/components/MyLessons.tsx` lines 1-51 (`createCached(["lessons"], portalClient.lessons)`, `detectTimezone()`, `isUpcoming`, reactive `[now] = createSignal(() => { lessons.value(); return Date.now(); })`)
- `apps/members/src/components/MyPackages.tsx` lines 1-28 (compact `createCached` + `<Show when={...} fallback={<Unavailable ... />}>` component)

**Imports pattern:**

```tsx
import {
  createCached,
  DayLeaf,
  isUpcoming,
  LessonState,
  LessonTime,
  Unavailable,
} from "@bubblychinese/portal-ui";
import { portalClient, webAddress } from "@bubblychinese/portal-ui/client";
import { buttonClasses, dayAt, dayText, detectTimezone, timezoneText } from "@bubblychinese/ui";
import { createSignal, Show } from "solid-js";
```

**Core pattern (copied from `MyLessons.tsx` lines 38-51 & `Today.tsx` lines 131-161, 369-388):**

```tsx
export function NextLesson() {
  const timezone = detectTimezone();
  // Exact same query key as MyLessons so / and /lessons share cache immediately.
  const lessons = createCached(["lessons"], portalClient.lessons);
  const [now] = createSignal(() => {
    lessons.value();
    return Date.now();
  });
  const upcoming = () =>
    (lessons.value() ?? [])
      .filter((lesson) => isUpcoming(lesson, now()))
      .toSorted((a, b) => a.startsAt - b.startsAt);
  const next = () => upcoming()[0];
  // ...
```

- **Rendering a single lesson row inside `<ul class="bc-lesson-list">` (from `LessonList.tsx` lines 78-115 & `Today.tsx` lines 129-161):**
  ```tsx
  <section class="bc-lessons" aria-labelledby="home-next-lesson">
    <h2 id="home-next-lesson">Next lesson</h2>
    <Show
      when={lessons.value()}
      fallback={<Unavailable status={lessons.status()} retry={lessons.refresh} />}
    >
      <Show
        when={next()}
        fallback={
          <>
            <p>No upcoming lesson booked.</p>
            <div class="bc-portal-actions">
              <a id="home-next-book-link" href="/book" class={buttonClasses()}>
                Book a lesson
              </a>
            </div>
          </>
        }
      >
        {(lesson) => (
          <>
            <p>Time is shown in {timezoneText(timezone)}.</p>
            <ul class="bc-lesson-list" aria-label="Next lesson">
              <li>
                <DayLeaf startsAt={lesson().startsAt} timezone={timezone} />
                <div class="bc-lesson-list__text">
                  <h3>
                    <LessonTime
                      startsAt={lesson().startsAt}
                      endsAt={lesson().endsAt}
                      timezone={timezone}
                    />
                  </h3>
                  <LessonState lesson={lesson()} upcoming />
                </div>
                <div class="bc-lesson-list__more">
                  <div class="bc-lesson-list__buttons">
                    <Show when={webAddress(lesson().zoomUrl)}>
                      {(url) => (
                        <a
                          id={"home-zoom-" + lesson().id}
                          href={url()}
                          target="_blank"
                          rel="noopener noreferrer"
                          class="bc-lesson-list__zoom"
                        >
                          Open Zoom <span aria-hidden="true">↗</span>
                          <span class="bc-visually-hidden">
                            for {dayText(dayAt(lesson().startsAt, timezone))}
                          </span>
                        </a>
                      )}
                    </Show>
                  </div>
                </div>
              </li>
            </ul>
            <p>
              <a id="home-all-lessons-link" href="/lessons">
                All lessons
              </a>
            </p>
          </>
        )}
      </Show>
    </Show>
  </section>
  ```
- **Safety & Accessibility checks:**
  - `webAddress(lesson().zoomUrl)` guarantees only `https:` URLs become links (copied from `LessonList.tsx` line 99 and `Today.tsx` line 372).
  - Visually-hidden date suffix on `"Open Zoom"` matches `LessonList.tsx` lines 107-109.
  - Because `NextLesson` uses `createCached(["lessons"], portalClient.lessons)`, an expired session automatically redirects to `/login` (with `?next=`).
  - Note: Only show `"Time is shown in ..."` when `next()` exists (matching `LessonList.tsx` line 122).
  - Avoid duplicate `id`s with `apps/members/src/routes/index.tsx` (e.g., use `home-next-lesson`, `home-zoom-*`, `home-all-lessons-link`, `home-next-book-link`).

---

#### `apps/members/src/routes/index.tsx` (route, request-response)

**Analogs:** `apps/admin/src/routes/index.tsx` lines 1-11 + `apps/members/src/routes/index.tsx` lines 1-38

**Start page structure pattern** (`apps/members/src/routes/index.tsx` lines 9-37):

```tsx
export const Route = createFileRoute("/")({
  component: () => (
    <SignedInPage portal="members" title="Home" path="/">
      {() => (
        <div class="bc-columns">
          <div class="bc-column bc-column--wide">
            <NextLesson />
            <section class="bc-portal-section" aria-labelledby="home-packages">
              <h2 id="home-packages">Your packages</h2>
              <ExpiryNotice />
              <MyPackages />
              <div class="bc-portal-actions">
                <a id="profile-book-link" href="/book" class={buttonClasses()}>
                  Book a lesson
                </a>
                <BuyLink id="profile-packages-link" />
              </div>
            </section>
            <OpenOrders />
          </div>
          <div class="bc-column">
            <section class="bc-portal-section" aria-labelledby="profile-details">
              <h2 id="profile-details">Your details</h2>
              <ProfileView />
            </section>
          </div>
        </div>
      )}
    </SignedInPage>
  ),
});
```

- Notice how `apps/admin/src/routes/index.tsx` uses `<SignedInPage portal="admin" title="Today" path="/">` — `title="Home"` mirrors it directly.
- Keeps existing `<ExpiryNotice />`, `<MyPackages />`, `<OpenOrders />`, `<ProfileView />`, and stable CTA links (`href="/book"`, `href="/packages"`).

---

#### `apps/members/src/routes/packages.tsx` & `apps/members/src/routes/__root.tsx` (routes, static-render)

**Analogs:** `apps/members/src/routes/packages.tsx` line 11 & `apps/members/src/routes/__root.tsx` lines 16-18, 29-31

- `packages.tsx`: `back={{ id: "packages-back", href: "/", label: "Home" }}` (was `"Your profile"`).
- `__root.tsx`: `"Go to Home"` inside `#notfound-home-link` and `#error-home-link` (was `"Go to your profile"`).

---

#### `packages/portal-ui/src/portal.css` (stylesheet, static-css)

**Analog:** `packages/portal-ui/src/portal.css` lines 1-1519 (`@layer layout`)

**Key existing selectors already usable by `NextLesson` and `Home` with minimal/no new CSS:**

- `.bc-columns`, `.bc-column`, `.bc-column--wide` (lines 441-471)
- `.bc-portal-section`, `.bc-lessons`, `.bc-portal-card` (lines 510-544) — shared white surface card with `padding: var(--space-5)` / `var(--space-7)`, `border: 1px solid var(--color-border)`, `border-radius: var(--radius-2xl)`, `box-shadow: var(--shadow-sm)`
- `.bc-portal-section p a:not([class])` (line 190) — NOTE: `.bc-lessons p a:not([class])` is NOT currently paired with `.bc-portal-section p a:not([class])` on line 190! If `NextLesson` renders `<section class="bc-lessons">` with `<p><a href="/lessons">All lessons</a></p>`, add `.bc-lessons p a:not([class])` to lines 190 and 210 (or use `class="bc-text-button"`).
- `.bc-lesson-list` + `.bc-leaf` + `.bc-lesson-list__time` + `.bc-lesson-list__state` + `.bc-lesson-list__zoom` (lines 916-1102) — uses `@container (min-width: 34rem)` responsive 3-column row layout automatically.
- `.bc-portal-actions` (line 792) — flex row for action buttons/links.

---

### 4. Test Files

#### `apps/members/tests/navigation.unit.test.ts` (NEW — pure Node unit test)

**Analog:** `apps/members/tests/time.unit.test.ts` lines 1-224

**Conventions (`AGENTS.md` + `apps/members/tests/time.unit.test.ts`):**

- Filename MUST end in `.unit.test.ts` so `pnpm test:unit` (`vitest run .unit.test.ts`) picks it up AND normal `pnpm test` runs it in the `ssr` (Node) Vitest project.
- Pure Node only: zero DOM (`window`, `document`), zero network, zero filesystem.
- Import pure functions directly (`safeReturnPath` from `@bubblychinese/contracts/constants` and `loginPathFor` from `@bubblychinese/portal-ui/navigation`).
- Use `describe` / `it` / `it.each` tables (like `time.unit.test.ts` lines 202-224) to cover valid paths (`/packages`, `/lessons`, `/book?week=2`, `/students/abc`), rejected paths (`""`, `"/"`, `"//evil.example"`, `"/\\evil"`, `"https://evil.example"`, `"/login"`, `"/login?next=/book"`, `"/activate"`, `"/recover"`, `"/reset"`, `"/api/v1/me"`, `"/packages\n"`, `"/packages#frag"`, over-max-length paths).

---

#### `apps/web/tests/components.dom.test.tsx` (modify — DOM test)

**Analogs:** `apps/web/tests/components.dom.test.tsx` lines 1-61 + `apps/web/tests/renderSsrDocument.tsx` lines 1-18

**DOM & SSR test pattern:**

- For rendering `SiteHeader` / `SiteFooter` in `jsdom` (which use `<Link>` and `useLocation()` from `@tanstack/solid-router`), create a memory router via `createAppRouter({ url: "/" })`, call `await router.load()`, and render `<RouterProvider router={router} />` (or test SSR HTML across all public routes in `apps/web/tests/a11y.test.tsx` / `seo-ssr.test.tsx` via `renderSsrDocument(route, origin)`).
- Assert desktop `#header-link-signin`, mobile drawer `#mobile-nav-link-signin` (after clicking `#mobile-menu-toggle` + `flush()`), and `#footer-link-signin` all carry `href={getMembersUrl()}`.
- `apps/web/tests/a11y.test.tsx` automatically validates zero duplicate IDs, zero missing `aria-labelledby`, and zero `axe-core` violations across every website route once `SiteHeader`/`SiteFooter` are updated.

---

#### `apps/members/tests/portal.dom.test.tsx` (modify — DOM test) & `apps/members/tests/home.dom.test.tsx` (optional new DOM test)

**Analogs:**

- `apps/members/tests/portal.dom.test.tsx` lines 1-125 (auth forms, `vi.mock("@bubblychinese/portal-ui/navigation", ...)`, `history.replaceState`, `routes` Map stubbing `globalThis.fetch`, `expect(go).toHaveBeenCalledWith(...)`)
- `apps/members/tests/packages.dom.test.tsx` lines 1-70 (isolated component DOM tests)
- `apps/members/tests/lessons.dom.test.tsx` lines 16-43 (`lesson()` factory + `axe` check)
- `apps/admin/tests/today.dom.test.tsx` lines 1-90 (`Today` start page DOM tests + `expectAccessible(container)`)

**Exact mock setup pattern (`apps/members/tests/portal.dom.test.tsx` lines 17-66):**

```tsx
vi.mock("@bubblychinese/portal-ui/navigation", async (original) => ({
  ...(await original<object>()),
  go: vi.fn(),
}));
// In beforeEach:
history.replaceState(null, "", "/");
vi.stubGlobal("fetch", (path: string, init?: RequestInit) => { ... });
```

- Test cases to add:
  - `SignInForm` on `/login?next=%2Fpackages`: password sign-in calls `go("/packages")`; invalid `?next=//evil.example` falls back to `go("/")`.
  - `SignInForm` on `/login?next=%2Fpackages&error=no_access`: shows alert, removes `error` from `location.search`, **keeps** `?next=%2Fpackages` in `location.search`, and clicking "Continue with Google" sends `{ next: "/packages" }` to `POST /api/auth/sign-in/google`.
  - Expired session on `/packages` (`history.replaceState(null, "", "/packages")`) redirects via `go("/login?next=%2Fpackages")`, while expired session on `/` redirects via `go("/login")`.
  - Explicit "Sign out" click on `/packages` still calls `go("/login")` (no `?next=`).
  - `NextLesson`: shows earliest upcoming lesson (ignoring past/cancelled) with Zoom link (`https:` only), `"All lessons"` link, empty state (`"No upcoming lesson booked."` + `/book` link), and `Unavailable` retry on 503.

---

#### `apps/admin/tests/cached.dom.test.tsx` (modify — DOM test)

**Analog:** `apps/admin/tests/cached.dom.test.tsx` lines 146-160

- Verify `history.replaceState(null, "", "/students/s-1")` + `Unauthenticated` answer calls `go("/login?next=%2Fstudents%2Fs-1")`, and on `"/"` still calls `go("/login")`.

---

#### `apps/api/tests/auth.test.ts`, `contract.test.ts`, `google.ts` (modify — API tests)

**Analogs:**

- `apps/api/tests/auth.test.ts` lines 65-80 (`POST /api/auth/sign-in/google`)
- `apps/api/tests/contract.test.ts` lines 55-58 (`auth.signInWithGoogle({ payload: {} })`)
- `apps/api/tests/google.ts` lines 63-102 (`startGoogle` & `signInWithGoogle`)

- **Important:** `apps/api/tests/contract.test.ts` line 56 calls `auth.signInWithGoogle()` — once `GoogleSignInSchema` is added as `payload`, update that call to `auth.signInWithGoogle({ payload: {} })` (and add a `{ payload: { next: "/packages" } }` check!).
- Add API tests in `auth.test.ts` verifying:
  - `POST /api/auth/sign-in/google` with `{ next: "/packages" }` completes Google callback with `location === f.env.ORIGINS.members + "/packages"`.
  - Denied/failed Google callback with `{ next: "/packages" }` returns `location` containing `/login?next=%2Fpackages` and `error=...`.
  - Open-redirect payloads (`{ next: "https://evil.example" }`, `{ next: "//evil.example" }`, `{ next: "/login" }`, `{ next: "/api/v1/me" }`) never leave the portal origin and fall back to `"/"`.

---

#### `tests/identity/orders.spec.ts`, `access.spec.ts`, `website.spec.ts` (modify — Playwright E2E)

**Analogs:**

- `tests/identity/orders.spec.ts` lines 55-85 (`PHONE` viewport, `expectFits(page)`, line 73 `"Back to your profile"` -> update to `"Back to Home"`!)
- `tests/identity/access.spec.ts` lines 50-95 (`signInWithPassword`, `signInWithGoogle`, `button()`, `ORIGINS`)
- `tests/identity/website.spec.ts` lines 6-36 (checking every prerendered page in `FINISHED`, mobile drawer, headers)

- **Critical existing assertion to update:** `tests/identity/orders.spec.ts` line 73 asserts `phone.getByRole("link", { name: "Back to your profile" }).click();` — update to `"Back to Home"` when `BuyPackage.tsx` changes.
- Add E2E journeys for:
  - `NAV-01`: desktop (`#header-link-signin`, `#footer-link-signin`) and mobile (`#mobile-menu-toggle` -> `#mobile-nav-link-signin`, `#footer-link-signin`) reach `ORIGINS.members` from public pages.
  - `NAV-02`, `NAV-03`, `NAV-04`: visiting `/packages` signed-out redirects to `/login?next=%2Fpackages`; signing in with password OR Google lands on `/packages`; revoking/expiring session on `/lessons` redirects to `/login?next=%2Flessons` and re-signing in returns to `/lessons`; explicit Sign out lands on plain `/login`.
  - `HOME-01..04`: signed-in student on `/` sees `"Home"` nav tab (`aria-current="page"`), upcoming next lesson + Zoom link, remaining lessons & validity dates, open payment order, and direct `"Book a lesson"` & `"Buy a package"` links on both desktop and phone (`expectFits`).

---

## Shared Patterns

### SolidJS 2.0 (NEVER fall back to 1.x)

**Sources:** `apps/web/src/components/SiteHeader.tsx` lines 43-64, `packages/portal-ui/src/AuthForms.tsx` lines 25-29, `apps/members/src/components/MyLessons.tsx` lines 46-51

- Two-argument `createEffect(sourceFn, effectFn)` with cleanup returned from `effectFn` (never 1-arg `createEffect` + `onCleanup`).
- Reactive writable signal default: `const [now, setNow] = createSignal(() => { lessons.value(); return Date.now(); });`.
- Client-only mount/DOM effects use `onSettled(() => { ... return cleanup; })` (keeps SSR pure).
- Narrowed `<Show when={val()}>{(current) => ...}</Show>` uses `current()` accessor; `<For each={...}>` renders lists (with `keyed={(item) => item.id}` when items carry stable IDs and internal state).

### Effect v4 Schema & Generated Browser Checks

**Sources:** `packages/contracts/src/accounts.ts`, `packages/contracts/src/auth.ts`, `apps/api/tests/answers.test.ts`

- Optional struct keys MUST use `Schema.optionalKey(...)`, never `Schema.optional(...)`.
- String constraints use `.check(Schema.isMinLength(...), Schema.isMaxLength(...), Schema.isPattern(...))` (at most one `isPattern` per string).
- API request decoding uses `Schema.decodeUnknownSync(SomeSchema)`.
- Browser-safe helpers live in `packages/contracts/src/constants.ts` (zero `effect` imports).
- After ANY contract edit, regenerate `packages/contracts/src/answers/*.gen.ts` with `pnpm --filter @bubblychinese/api exec vitest run tests/answers.test.ts -u`.

### Strict oxlint & TypeScript Rules

**Sources:** `AGENTS.md`, `.oxlintrc.json`, `tsconfig.base.json`

- `verbatimModuleSyntax: true` — ALWAYS use `import type` for type-only imports (or inline `type` specifier).
- `exactOptionalPropertyTypes: true` — NEVER pass `prop={undefined}` unless the prop type explicitly includes `| undefined`; spread conditionally (`...(x === undefined ? {} : { x })`) or type `next?: string | null` / `next?: string | undefined`.
- `noUncheckedIndexedAccess: true` — handle `arr[0]` as `T | undefined`.
- Zero `any`, zero type assertions (`as Foo` — only `as const` / `satisfies` are allowed), zero `!` non-null assertions, zero `console.*`, zero `oxlint` warnings.
- `jsx-a11y`: `aria-labelledby` must reference an existing heading `id`, every page has one `<h1>`, every icon-only SVG has `aria-hidden="true"`, interactive elements have stable `id` attributes, links/buttons meet `min-height: 2.75rem` touch targets.

### CSS Cascade Layers & `.bc-*` BEM Naming

**Sources:** `apps/web/src/styles/sections.css` (`@layer components`), `packages/portal-ui/src/portal.css` (`@layer layout`)

- No Tailwind. Plain modular CSS inside declared cascade layers (`@layer reset, tokens, base, components, layout`).
- All classes use `.bc-*` BEM naming and tokens from `@bubblychinese/ui/tokens.css` (`--space-*`, `--color-*`, `--radius-*`, `--text-*`, `--shadow-*`, `--duration-*`, `--ease-*`).

### Portal Navigation & Zero Browser Storage

**Sources:** `AGENTS.md`, `packages/portal-ui/src/navigation.ts`, `packages/portal-ui/src/cached.ts`

- Never use `localStorage` or `sessionStorage` (checked by `apps/members/tests/ssr.test.tsx` line 40).
- Use `go(url)` for session transitions (login, logout, session expiry, OAuth start) so page reload clears in-memory TanStack Query cache; use plain `<a href="...">` for in-portal navigation (`followLinks()` handles SPA transitions).
- In `portal-ui` modules (`cached.ts`, `private.ts`, `session.ts`), call `go(loginPathFor(...))` directly rather than wrapping `go` inside another function in `navigation.ts`, so existing ESM `vi.mock("@bubblychinese/portal-ui/navigation", ... { go: vi.fn() })` tests continue intercepting redirects cleanly.

### Test Layering

**Sources:** `AGENTS.md`, `apps/members/vitest.config.ts`, `apps/members/tests/*`, `tests/identity/*`

- `*.unit.test.ts`: Pure Node logic, zero DOM/network/FS (`pnpm test:unit`).
- `*.dom.test.tsx`: `jsdom` + `@solidjs/testing-library` + `fetch` stub + mocked `go` (`pnpm test`).
- `apps/api/tests/*.test.ts`: SQLite fixture + simulated Google (`apps/api/tests/google.ts`) + contract/snapshot checks (`answers.test.ts`).
- `tests/identity/*.spec.ts`: Playwright E2E against built Workers (`pnpm build && pnpm test:identity`).

---

## No Analog Found

None — all 27 files to be created or modified have direct, git-tracked analogs in the repository.

---

## Metadata

**Analog search scope:** `apps/web/src/`, `apps/web/tests/`, `apps/members/src/`, `apps/members/tests/`, `apps/admin/src/`, `apps/admin/tests/`, `apps/api/src/`, `apps/api/tests/`, `packages/portal-ui/src/`, `packages/contracts/src/`, `tests/identity/`
**Files scanned:** 47
**Pattern extraction date:** 2026-12-26
