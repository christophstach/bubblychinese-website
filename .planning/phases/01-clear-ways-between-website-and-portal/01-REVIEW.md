---
phase: 01-clear-ways-between-website-and-portal
reviewed: 2026-12-26T08:44:57Z
depth: standard
files_reviewed: 39
files_reviewed_list:
  - apps/admin/tests/cached.dom.test.tsx
  - apps/admin/tests/request.test.ts
  - apps/api/src/authRoutes.ts
  - apps/api/tests/auth.test.ts
  - apps/api/tests/contract.test.ts
  - apps/api/tests/google.ts
  - apps/members/src/components/BuyPackage.tsx
  - apps/members/src/components/NextLesson.tsx
  - apps/members/src/routes/__root.tsx
  - apps/members/src/routes/index.tsx
  - apps/members/src/routes/packages.tsx
  - apps/members/tests/home.dom.test.tsx
  - apps/members/tests/navigation.unit.test.ts
  - apps/members/tests/packages.dom.test.tsx
  - apps/members/tests/portal.dom.test.tsx
  - apps/web/src/components/SiteFooter.tsx
  - apps/web/src/components/SiteHeader.tsx
  - apps/web/src/styles/sections.css
  - apps/web/tests/a11y.test.tsx
  - apps/web/tests/components.dom.test.tsx
  - packages/contracts/src/accounts.ts
  - packages/contracts/src/answers/portal.gen.ts
  - packages/contracts/src/auth.ts
  - packages/contracts/src/constants.ts
  - packages/portal-ui/src/AuthForms.tsx
  - packages/portal-ui/src/GoogleButton.tsx
  - packages/portal-ui/src/Settings.tsx
  - packages/portal-ui/src/SignedInPage.tsx
  - packages/portal-ui/src/cached.ts
  - packages/portal-ui/src/client.ts
  - packages/portal-ui/src/index.ts
  - packages/portal-ui/src/navigation.ts
  - packages/portal-ui/src/portal.css
  - packages/portal-ui/src/private.ts
  - packages/portal-ui/src/session.ts
  - tests/identity/access.spec.ts
  - tests/identity/lessons.spec.ts
  - tests/identity/orders.spec.ts
  - tests/identity/website.spec.ts
findings:
  critical: 1
  warning: 3
  info: 2
  total: 6
status: issues_found
---

# Phase 01: Code Review Report

**Reviewed:** 2026-12-26T08:44:57Z
**Depth:** standard
**Files Reviewed:** 39
**Status:** issues_found

## Summary

Reviewed all 39 changed source and test files in Phase 1 (`git diff eb9714c..HEAD -- apps/ packages/ tests/`) covering website Sign in links, shared return-path validation and Google sign-in contracts, portal `?next=` preservation and session-expiry redirects, the student portal Home start page (`NextLesson` and `BuyPackage`), and unit/DOM/API/Playwright coverage.

Note: `~/.gemini/antigravity/gsd-core/references/necessity-review.md` was unreadable (file not found), so necessity classification was omitted from frontmatter and findings.

**Key concern (BLOCKER):** `safeReturnPath()` in `packages/contracts/src/constants.ts` has a proven **open redirect vulnerability** via WHATWG `URL.parse` dot-segment normalization (`/.//evil.example`, `/a/..//evil.example`, `/%2e//evil.example`, `/%2e%2e//evil.example`). Because `!raw.startsWith("//")` is checked only before `URL.parse` and never re-checked on the normalized `pathname`, `safeReturnPath()` returns protocol-relative `"//evil.example"`, which `SignInForm` passes directly to `window.location.assign(...)` after password sign-in, redirecting the authenticated user to `https://evil.example/`.

Three additional warnings were found: case-sensitive entry-path checks in `safeReturnPath()` against TanStack Router's default case-insensitive matching, unguarded length expansion after `URL.parse` percent-encoding that can break Google sign-in client validation, and `NextLesson` discarding `createWatch`'s `paused`/`resume` state so long-settling lessons stop polling silently on Home.

Across the rest of the phase, SolidJS 2.0 idioms (`createEffect` two-argument form, `onSettled`, reactive `props`), Effect v4 contracts, Effect-free browser imports (`@bubblychinese/contracts/constants`), static prerendering purity on `apps/web`, `webAddress()` HTTPS-only Zoom checks, and browser-storage / cookie isolation rules in `AGENTS.md` are properly followed.

## Narrative Findings (AI reviewer)

## Critical Issues

### CR-01: Open redirect bypass in `safeReturnPath` via dot-segment normalization to protocol-relative `//host`

**Severity:** Critical (BLOCKER)
**File:** `packages/contracts/src/constants.ts:53-69` (sink: `packages/portal-ui/src/AuthForms.tsx:38`)
**Issue:** `safeReturnPath()` rejects `raw.startsWith("//")` **before** calling `URL.parse(raw, RETURN_ORIGIN)`, but never checks `pathname.startsWith("//")` **after** `URL.parse` resolves dot-segments. Inputs such as `"/.//evil.example/phish"`, `"/a/..//evil.example"`, `"/%2e//evil.example"`, and `"/%2e%2e//evil.example"` pass every pre-parse check (`startsWith("/")`, `!startsWith("//")`, no `\`, no `#`, no control chars, no `%2f`/`%5c`), and WHATWG `URL.parse` normalizes them to:

- `parsed.origin === "https://return.invalid"` (passes origin check)
- `parsed.pathname === "//evil.example/phish"`

`safeReturnPath("/.//evil.example/phish")` therefore returns `"//evil.example/phish"` (notably, the function is not even idempotent: `safeReturnPath(safeReturnPath("/.//evil.example/phish"))` returns `null`). When a user visits `https://members.bubblychinese.academy/login?next=/.//evil.example/phish` and signs in with email and password, `SignInForm` calls `go(next() ?? "/")` -> `window.location.assign("//evil.example/phish")`, redirecting the authenticated user off-origin to `https://evil.example/phish`. On Google sign-in (`apps/api/src/authRoutes.ts:121-125`), `target` is also concatenated into `callbackURL` as `origin + "//evil.example/phish"`.

**Fix:** Validate the normalized `pathname` after `URL.parse` so it starts with a single `/` (never `//`), and re-parse `normalized` against `RETURN_ORIGIN` as defense-in-depth (combined with WR-01 and WR-02 below):

```ts
const parsed = URL.parse(raw, RETURN_ORIGIN);
if (parsed === null || parsed.origin !== RETURN_ORIGIN) return null;
const { pathname } = parsed;
if (!pathname.startsWith("/") || pathname.startsWith("//")) return null;
const lower = pathname.toLowerCase();
if (lower === "/" || lower === "/api" || lower.startsWith("/api/")) return null;
if (PORTAL_ENTRY_PATHS.some((entry) => lower === entry || lower.startsWith(entry + "/")))
  return null;
const normalized = pathname + parsed.search;
if (normalized.length > RETURN_PATH_MAX_LENGTH) return null;
if (URL.parse(normalized, RETURN_ORIGIN)?.origin !== RETURN_ORIGIN) return null;
return normalized;
```

Also add regression test cases for `"/.//evil.example"`, `"/a/..//evil.example"`, `"/%2e//evil.example"`, and `"/%2e%2e//evil.example"` to `apps/members/tests/navigation.unit.test.ts` and `apps/api/tests/auth.test.ts`.

## Warnings

### WR-01: Case-sensitive entry-path check in `safeReturnPath` allows uppercase portal entry routes to bypass loop guard

**Severity:** Warning
**File:** `packages/contracts/src/constants.ts:65-68`
**Issue:** `safeReturnPath()` checks `pathname === "/api"`, `pathname.startsWith("/api/")`, and `PORTAL_ENTRY_PATHS` (`["/login", "/activate", "/recover", "/reset"]`) using exact lowercase comparison. However, TanStack Router matches routes case-insensitively by default (`caseSensitive: false` in `@tanstack/router-core`, and neither `apps/members/src/router.tsx` nor `apps/admin/src/router.tsx` enables `caseSensitive: true`). As a result, `safeReturnPath("/Login")` or `safeReturnPath("/Activate")` returns `"/Login"` / `"/Activate"`, redirecting a newly signed-in user back onto an entry page (and `loginPath()` from `/Login` produces `/login?next=%2FLogin`).
**Fix:** Compare `const lower = pathname.toLowerCase();` against `"/api"`, `"/api/"`, and `PORTAL_ENTRY_PATHS` (shown in the CR-01 snippet above), and add uppercase test cases (`"/Login"`, `"/ACTIVATE"`, `"/API/v1/me"`) to `apps/members/tests/navigation.unit.test.ts`.

### WR-02: `safeReturnPath` checks max length only on raw input, allowing percent-expanded outputs > 500 chars that break Google sign-in

**Severity:** Warning
**File:** `packages/contracts/src/constants.ts:54-69` (interacting with `packages/contracts/src/accounts.ts:38-40` and `packages/portal-ui/src/GoogleButton.tsx:19`)
**Issue:** `safeReturnPath()` enforces `raw.length > RETURN_PATH_MAX_LENGTH` (500) before `URL.parse()`, which percent-encodes spaces and non-ASCII characters. For example, `"/packages?q=" + "中".repeat(100)` has raw length 112 (accepted), but `pathname + parsed.search` expands to 912 characters. When `takeArrival()` passes that 912-character value into `SignInForm`, clicking "Continue with Google" sends `{ next }` through `portalClient.startGoogle("sign-in", next)`, where the generated contract check (`packages/contracts/src/answers/portal.gen.ts:36`, max 500 from `GoogleSignInSchema`) fails client-side with `Validation` and blocks Google sign-in with an error notice.
**Fix:** Check `normalized.length > RETURN_PATH_MAX_LENGTH` on `pathname + parsed.search` before returning (shown in the CR-01 snippet above), and add a unit test with multi-byte characters that expand past `RETURN_PATH_MAX_LENGTH`.

### WR-03: `NextLesson` discards `createWatch` pause state so long-settling lessons stop polling silently on Home

**Severity:** Warning
**File:** `apps/members/src/components/NextLesson.tsx:17`
**Issue:** `NextLesson` calls `createWatch(lessons, () => lessons.value() ?? [])` without capturing its `{ paused, resume }` return value and does not render `<LessonsPaused>` (unlike `apps/members/src/components/MyLessons.tsx:213`). When a student's next lesson remains in `state === "holding"` ("Being confirmed") or `changing !== null` past `LIMIT_MS` (20 minutes in `packages/portal-ui/src/lessons.ts:55-58`), `createWatch` stops polling and sets `paused(true)`, leaving the Home card silently stuck without a "Check again" control.
**Fix:** Capture the watch handle and render `<LessonsPaused lessons={watch} />` inside the card once lessons are loaded:

```tsx
const watch = createWatch(lessons, () => lessons.value() ?? []);
// inside <Show when={lessons.value()} ...>:
<LessonsPaused lessons={watch} />;
```

## Info

### IN-01: `NextLesson` uses a read-only `createSignal` instead of `createMemo`

**Severity:** Info
**File:** `apps/members/src/components/NextLesson.tsx:18-27`
**Issue:** `const [now] = createSignal(() => { lessons.value(); return Date.now(); });` creates a writable signal whose setter is never used (unlike `MyLessons.tsx:48`, which calls `setNow`). Similarly, `upcoming` is a plain closure called repeatedly by `next()` and `moreCount()`.
**Fix:** Use `createMemo` for `now` and `upcoming` to express read-only derived state cleanly.

### IN-02: `takeArrival()` preserves `?next=` in the address bar on non-login routes

**Severity:** Info
**File:** `packages/portal-ui/src/navigation.ts:84-88`
**Issue:** `takeArrival()` is called by `/login`, `/activate`, `/reset`, `/settings`, and `/hours`, and now keeps any valid `?next=` query parameter during `history.replaceState`. Only `SignInForm` (`/login`) consumes `arrival.next`; on other routes, an incidental `?next=` alongside `#token` or `?error=` stays in the URL unnecessarily (and on `/settings`, would be nested into `?next=` again if the session expired).
**Fix:** Keep `?next=` in `replaceState` only when requested (e.g., `takeArrival({ keepNext: true })` from `SignInForm`) or when `pathname === "/login"`.

---

_Reviewed: 2026-12-26T08:44:57Z_
_Reviewer: the agent (gsd-code-reviewer)_
_Depth: standard_
