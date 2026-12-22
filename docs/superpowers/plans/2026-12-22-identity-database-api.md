# Identity, Database and Effect HttpApi Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give Ines a private staff portal for managing students and invitations, and let each invited student access their own persistent profile from another device.

**Architecture:** Three SolidJS sites forward same-origin requests over private bindings to one API Worker. Better Auth handles credentials and session protocols while Effect HttpApi checks access to application resources. Drizzle describes one D1 database per stage and the same Worker drains a durable identity mail outbox.

**Tech Stack:** Node 24, pnpm 12.29.0, TypeScript 7, Effect 4.2.1, SolidJS 2, TanStack Solid Router 2 RC, Vite 8, Vitest 5, Better Auth, Drizzle, Cloudflare D1 and Alchemy 2.0.0-beta.88.

**Spec:** [Approved identity design](../specs/2026-12-22-identity-database-api-design.md) and [platform rules](../specs/2026-12-22-bubbly-chinese-platform-design.md). This implements **Identity and storage** in the [milestone plan](2026-12-22-learning-platform.md).

## Global Constraints

- Work on `feat/academy-platform`. Read `AGENTS.md`. Keep strict TS, Effect v4, Solid 2 two-function effects, local signals, shared UI tokens, accessible English copy and stable control IDs. Generate route trees with Vite.
- One student per member and at most one member per student. Guest contacts need no login. Enroll by invitation only. Require a matching verified Google address or email and password. No second factor at launch.
- One role directory per environment. Separate portal sessions. Authorize every resource in the API. Only that Worker receives database and identity provider credentials. Keep secrets and personal data out of logs, fixtures, bundles and test reports.
- No demo or sample data on any stage. Neither portal shows balances until the orders milestone provides real ones. Preserve production Calendly, public SEO, CSP, static headers, legacy redirects and the independent learning app.
- Stop this milestone at contact claims. Defer orders, payments, credits, lesson history, guest management links, calendar consent and scheduling to their owning milestones. No live student data, production migration, deployment or teardown is authorized here.
- Run `pnpm check` before concluding code changes. Keep each commit scoped to its task. Include lockfile updates with dependency changes and generated route trees with their routes.

## Review Focus

- Two tabs redeem a link while Ines replaces it. Only a still-current invitation may commit, with one owner and no partial claims (Task 8).
- A matching Google email belongs to a different provider subject. Do not silently link or change the student (Task 7).
- A teacher loses an assignment between pages of results. Remove the student from detail, lists and totals immediately (Task 5).
- A member session reaches the staff host, including an auth management route. Reject it before reading private data (Tasks 3 and 4).
- A mail worker resumes after its lease expired or a link was revoked. It cannot overwrite a newer delivery or authorize an old link (Task 9).

---

## File map and execution order

| Location                        | Responsibility                                                                             |
| ------------------------------- | ------------------------------------------------------------------------------------------ |
| `packages/contracts`            | Browser-safe HttpApi groups, data schemas, tagged failures and typed clients               |
| `apps/api`                      | Worker entrypoint, Better Auth, policy, D1 schema, migrations, mail and scheduled recovery |
| `packages/site-api`             | Shared forwarding and private response headers for site Workers                            |
| `packages/portal-ui`            | Shared portal login, activation, recovery and settings components                          |
| `apps/members` and `apps/admin` | Separate Solid sites and route trees. Reuse `packages/ui`.                                 |
| `apps/web/src/server`           | Existing public Worker middleware, with a binding before page handling                     |
| `infra` and `.github/workflows` | Alchemy resources, deployment order, test environments and CI                              |
| `tests/identity`                | Browser verification with synthetic identities, plus the staging checklist                 |

Execute in order. Tasks 1–4 establish the server boundary, 5–10 deliver identity operations, 11–12 expose them in the portals, and 13–14 prove deployment readiness. All paths are relative to the repository root. Brace lists expand to individual paths. For each new workspace create `package.json` and `tsconfig.json` extending `tsconfig.base.json`, ESM, a `@bubblychinese/<directory>` name, a typecheck script and a test script wherever tests live. Include tests and build configs in typechecking. Expose shared packages from source, as in `packages/ui`. Use `workspace:*` internally. Resolve new dependencies against Node 24 and the pinned stack, commit exact resolutions and run a frozen install. Reuse Vitest 5 with [Miniflare D1](https://developers.cloudflare.com/workers/testing/miniflare/storage/d1/) for Worker tests.

For each task, add the named test and minimal test setup first. Assertions below are the core of each Vitest case, with fixture names local to the test. Run the stated command twice. A valid red run reaches the missing behavior or missing target module. Fix discovery or tool failures first. After green, stage only listed paths and required workspace metadata, inspect `git diff --cached --check` and commit with the suggested message.

### Task 1 — Prove a typed request reaches the private API

**Files:** Create `packages/contracts/src/{index,identity,errors,client}.ts`, `apps/api/src/{index,http}.ts`, `apps/api/vite.config.ts` and `apps/api/tests/contract.test.ts`. Add both workspace manifests and TS configs.

**Interfaces:** Export `Site = "public" | "members" | "admin"`, `Portal = Exclude<Site, "public">`, `Role = "member" | "teacher" | "admin"` and `Me = { userId: string; portal: Portal; roles: Role[]; studentId: string | null; teacherId: string | null }`. Export `AcademyApi`, `makeClient(baseUrl: string)` returning the effect from `HttpApiClient.make(AcademyApi, { baseUrl })` and `handle(request: Request, env: ApiEnv): Promise<Response>`. Define `ApiEnv` in `apps/api/src/index.ts` with `STAGE: string`. Extend it as bindings arrive. Use type-only imports for Worker types.

- [x] Write `me requires a portal session` and `errors are safe to display`.

```ts
expect(response.status).toBe(401);
expect(await response.json()).toMatchObject({
  _tag: "Unauthenticated",
  requestId: expect.any(String),
});
expect(clientModuleNames.some((name) => /drizzle|better-auth|apps\/api/u.test(name))).toBe(false);
```

- [x] Run `pnpm --filter @bubblychinese/api exec vitest run tests/contract.test.ts`. Expect missing `AcademyApi`.
- [x] Define `GET /api/v1/me` and shared tagged errors in `effect/http-api`. Map validation, unauthenticated, forbidden, hidden/missing, conflict, throttled and temporary failures to 400, 401, 403, 404, 409, 429 and 503. Include a request ID. Reject extra ownership fields. Keep provider exceptions private.
- [x] Compose `HttpApiBuilder.group` and `HttpApiBuilder.layer` with `HttpRouter.toWebHandler` from `effect/http`. Default to denied access until Task 4 supplies sessions. Update the test request with valid internal site context when Task 3 adds the boundary. Export a Worker fetch handler. Configure a Vite SSR build for `src/index.ts`, externalize runtime built-ins and inspect the client-only module graph in the test.
- [x] Repeat the focused command. Expect both tests green and `pnpm --filter @bubblychinese/api build` to emit the Worker module.
- [x] Commit `Define the typed academy API and deny anonymous profile reads`.

### Task 2 — Establish D1 identity constraints and atomic operations

**Files:** Create `apps/api/src/{db,schema/auth,schema/academy,operations}.ts`, `apps/api/drizzle.config.ts`, `apps/api/migrations/0000_identity.sql`, generated migration metadata and `apps/api/tests/{database.test,fixture}.ts`. Modify `apps/api/package.json`.

**Interfaces:** `openDb(binding: D1Database)` returns the Drizzle D1 client with both schema modules. `Operation = { actor: string; action: string; target: string; key: string; fingerprint: string }`. `commitOnce(db: D1Database, op: Operation, writes: D1PreparedStatement[], result: string): Promise<string>` stores a nonsecret result reference. `fixture(nowMs?: number): Promise<Fixture>` supplies isolated migrated D1, a controllable clock, test environment, seeds, a request helper and disposal.

- [x] Write `one user cannot own two students`, `a failed precondition rolls back the batch` and `repeat operations return the first result`.

```ts
await expect(linkSecondStudent()).rejects.toThrow();
expect(await countClaimedContacts()).toBe(0);
expect(await Promise.all([submit(), submit()])).toEqual([firstId, firstId]);
expect(await countAuditEvents()).toBe(1);
await expect(submit(changedPayload)).rejects.toMatchObject({ _tag: "Conflict" });
```

- [x] Run `pnpm --filter @bubblychinese/api exec vitest run tests/database.test.ts`. Expect missing migration or constraints.
- [x] Pin compatible Better Auth, its Drizzle adapter, Drizzle ORM, Drizzle Kit, Workers types and Miniflare. Generate the pinned auth schema including a server-supplied session audience, immutable creation time and pending enrollment reference. Review normalized login email uniqueness and provider/subject uniqueness. Regenerate and diff against the real configuration in Task 4.
- [x] Define roles, teachers, dated assignments, students with unique nullable user ID, status and credit enforcement, nonunique contact emails, typed invitation contacts, invitation versions, attempts, operations, audit, rate limits and mail outbox. Use opaque IDs, foreign keys, UTC milliseconds for domain times, indexed ownership and expiry, one open invitation per student/purpose or staff identity and one live assignment per pair. Keep original contact address and a trimmed lowercase search key.
- [x] Generate and inspect SQL, including write guards. In [one D1 batch](https://developers.cloudflare.com/d1/worker-api/d1-database/) insert a unique scoped operation and run dependent writes, SQL assertions and audit. Fail the batch on a missing precondition even if an update matched zero rows. On duplicate, reread the committed result and compare a canonical payload fingerprint. Return conflict for a changed request. Keep credentials and raw tokens outside operation records.
- [x] Repeat the command with a fresh database and a populated fixture. Expect green, no duplicate rows and no schema drift.
- [x] Commit `Enforce identity ownership and replay safety in D1`.

### Task 3 — Forward same-origin requests and isolate the portals

**Files:** Create `packages/site-api/src/{index,forward,headers}.ts`, its workspace metadata, `packages/site-api/tests/forward.test.ts` and `apps/api/src/boundary.ts` and `apps/api/tests/boundary.test.ts`. Modify `apps/api/src/{index,http}.ts`, `apps/web/package.json`, `apps/web/src/server/middleware.ts` and `apps/web/tests/http.test.ts`.

**Interfaces:** `forward(request: Request, site: Site, origin: string, api: Fetcher): Promise<Response>`, `privateResponse(response: Response): Response` and `caller(request: Request, origins: Record<Site, string>): Site`. `Fetcher` requires `fetch(request: Request): Promise<Response>`. Consume Task 1's `handle`. Add the configured origins to `ApiEnv`.

- [x] Write `rejects forged callers and sibling origins` and `preserves an OAuth redirect and both cookies`.

```ts
expect([unknownHost.status, crossOriginPost.status, publicStaffRead.status]).toEqual([
  403, 403, 403,
]);
expect(forwarded.headers.get("x-academy-site")).toBe("members");
expect(redirect.headers.getSetCookie()).toHaveLength(2);
expect(redirect.headers.get("location")).toBe(callback);
expect(redirect.headers.get("cache-control")).toBe("private, no-store");
```

- [x] Run `pnpm --filter @bubblychinese/site-api test`. Expect missing forwarder. Run `pnpm --filter @bubblychinese/api exec vitest run tests/boundary.test.ts` for API-side caller checks.
- [x] Validate the configured host, replace spoofable forwarding and identity headers, set the site marker and forward via the private binding with manual redirects. Preserve body, method, query, Origin and only relevant cookies. Check site, route group and exact mutation origin again in the API. Only provider callbacks use OAuth state validation instead. Restrict redirects to configured destinations.
- [x] Intercept `/api/*` before redirects and SSR. Keep public routes limited to guest operations, with no identity access. Preserve existing non-API behavior. Missing bindings must fail closed with 503. Set no-store on every API response and private HTML, including redirects and errors. Keep independent cookie fields and security headers.
- [x] Repeat the command and run `pnpm --filter @bubblychinese/api test` and `pnpm --filter @bubblychinese/web test`. Expect green, including the 308 to `/pricing`.
- [x] Commit `Route site API requests over private bindings with strict origin checks`.

### Task 4 — Verify Better Auth on workerd and enforce session audiences

**Files:** Create `apps/api/src/{auth,session,limits}.ts` and `apps/api/tests/{auth.test,worker}.ts`. Modify `apps/api/src/{index,http,schema/auth}.ts` and `apps/api/tests/fixture.ts`. Commit additive SQL if configuration changes the schema.

**Interfaces:** `authFor(env: ApiEnv, portal: Portal)` returns the configured Better Auth instance. `principal(request: Request, env: ApiEnv, portal: Portal): Promise<Me>` feeds the request-scoped HttpApi middleware. `revokeAll(db: D1Database, userId: string): Promise<void>` and `limit(db: D1Database, scope: string, key: string, nowMs: number): Promise<void>`. The Worker harness runs the built fetch module under Miniflare with real D1 and simulated provider responses.

- [x] Write `no signup through native routes`, `sessions cannot cross hosts` and `absolute expiry survives activity`. Seed valid test users through the fixture only.

```ts
expect([passwordSignup.status, explicitSocialSignup.status]).toEqual([403, 403]);
expect([copiedMe.status, copiedAuthManagement.status]).toEqual([401, 401]);
expect(await memberStatusAt(7 * 86400)).toBe(401);
expect(await staffStatusAt(8 * 3600)).toBe(401);
expect(await memberStatusAt(7 * 86400 - 1)).toBe(200);
```

- [x] Run `pnpm --filter @bubblychinese/api exec vitest run tests/auth.test.ts`. Expect missing auth integration. The harness must rebuild before loading the Worker.
- [x] Mount an allowlist under `/api/auth/*` for email sign-in, Google sign-in and callback, session and sign-out. Use per-portal base URLs, secrets, cookie names and exact origins. Disable [public signup](https://better-auth.com/docs/reference/options), [implicit linking](https://better-auth.com/docs/concepts/users-accounts), social account creation outside enrollment, cookie caching and sliding refresh. Reject caller-supplied signup overrides. Use the [Better Auth Google callback](https://better-auth.com/docs/authentication/google) on the initiating portal. Keep the enrollment entrypoint internal until Task 7.
- [x] Store the audience server-side. Require Secure, HttpOnly, SameSite=Lax, host-only cookies at `/`. Check stored audience, absolute age, active roles and status on every protected request, including auth management. Resolve `Me` per request. Never retain principals in shared Layers. Rate-limit sign-in, exchange, recovery and future guest writes per source and separately per normalized target, initially ten attempts per ten minutes per scope. Return 429 on the eleventh. Redact credentials and contact data.
- [ ] Repeat the command. Assert fresh sessions work, simultaneous principals stay separate, forged audience fields fail, and throttling resets after the window. Run a real password hash and verification in workerd. Record CPU and bundle cost for comparison with staging. Resolve adapter failures before building on them. Never weaken the password policy to fit a runtime limit.
- [x] Commit `Enforce portal-specific Better Auth sessions in the API Worker`.

**The platform must stay on the Workers Free plan**, which allows 10 ms of CPU per request. The library's default scrypt hash took about 58 ms on local workerd on 22 December 2026 and cannot ship there. Approved on the same day: store PBKDF2-SHA-256 with 20,000 rounds and a random salt per password, then apply HMAC-SHA-256 with a secret pepper kept only in the API Worker's secrets. A stolen database alone allows no guessing. A stolen database together with the pepper leaves weak passwords exposed, because 20,000 rounds is below the 600,000 that OWASP recommends. Require at least 12 characters and throttle sign-in per source and address. Never run more than one hash in a request.

Signed-in reads used about 6 ms of process CPU per request on the built Worker, including the simulated database, so they fit with little headroom. Measure again on staging and keep each request small. `apps/api/tests/worker.test.ts` starts the built Worker behind a private binding. Still open in Task 4: run the session tests against it too. The native session route stays closed because `/api/v1/me` replaces it.

### Task 5 — Scope contacts, student profiles and teacher assignments

**Files:** Create `packages/contracts/src/directory.ts`, `apps/api/src/{directory,assignments}.ts` and `apps/api/tests/directory.test.ts`. Extend `packages/contracts/src/index.ts` and `apps/api/src/http.ts` with the directory group.

**Interfaces:** `Contact = { id: string; name: string; email: string }`, `Student = Contact & { status: "pending" | "active" | "suspended"; enforceCredits: boolean }` and `Page<T> = { items: T[]; total: number; next: string | null }`. Use separate schemas for teaching fields (`id` and `name`) and staff administration. `listStudents(db: D1Database, actor: Me, cursor: string | null): Promise<Page<Pick<Student, "id" | "name">>>`. Use `principal`, `commitOnce` and `revokeAll` from Tasks 2 and 4.

- [x] Write `assignment removed between pages` and `member cannot select another student`.

```ts
expect(afterRemoval.items.map((s) => s.id)).not.toContain(removedId);
expect(afterRemoval.total).toBe(before.total - 1);
expect([teacherDetail.status, teacherWrite.status, memberOverride.status]).toEqual([404, 403, 400]);
expect((await myProfile()).id).toBe(myStudentId);
expect(await oldSessionAfterSuspension()).toBe(401);
```

- [x] Run `pnpm --filter @bubblychinese/api exec vitest run tests/directory.test.ts`. Expect unregistered directory routes.
- [x] Under `/api/v1` implement `GET /member/profile` from session ownership. Implement staff `GET/POST /staff/contacts` for unclaimed search and creation, `GET/POST /staff/students`, `GET/PATCH /staff/students/:id` and `PUT/DELETE /staff/students/:id/teachers/:teacherId`. A staff detail includes active teacher IDs for admins. Reject client role and user ID changes. Allow admins to update name, enforcement and suspension. Restore a suspended profile to its prior state only through an audited admin action. A suspension blocks fresh sign-in to that profile and cancels open enrollment attempts. Only invitation acceptance activates a pending student.
- [x] Scope before paging, counting or returning detail. Require current roles and assignments at the write, end dated assignments without deleting history, and invalidate sessions on suspension or role changes. Audit admin writes with actor, target and reason. Require `Idempotency-Key` on domain writes that create or change durable records. Check authorization before returning a replay.
- [x] Repeat the command with two teachers, two students and duplicate contact emails. Expect green, no profile inference by email and no teacher access to contacts or invitations.
- [x] Commit `Scope student records and assignments to the current principal`.

### Task 6 — Issue, replace and exchange invitations

**Files:** Create `packages/contracts/src/invitations.ts`, `apps/api/src/{invitations,attempts,outbox}.ts` and `apps/api/tests/invitations.test.ts`. Extend `packages/contracts/src/index.ts` and `apps/api/src/http.ts` from Task 5.

**Interfaces:** `Invite = { studentId: string; email: string; contactIds: string[]; reason: string }`. `InvitationStatus = { id: string; version: number; expiresAt: number; state: "open" | "accepted" | "expired" | "revoked"; delivery: "queued" | "sent" | "failed" | "cancelled"; contactIds: string[] }`. `issue(env: ApiEnv, admin: Me, input: Invite, key: string): Promise<InvitationStatus>`. `requireAttempt(env: ApiEnv, request: Request, portal: Portal): Promise<Attempt>` returns server-only `Attempt = { id: string; invitationId: string; version: number; email: string; portal: Portal; expiresAt: number }`.

- [x] Write `opening a mail link has no effect` and `replacement cancels pending proof`.

```ts
expect(invite.expiresAt - now).toBe(604800000);
expect(await stateAfterGet()).toBe("open");
expect(await exchangeAt(invite.expiresAt)).toEqual(invalidLink);
expect(await exchangeOldVersion()).toEqual(invalidLink);
expect(await validateOldAttempt()).toEqual(invalidLink);
expect(JSON.stringify(staffHistory)).not.toContain(rawToken);
```

- [x] Run `pnpm --filter @bubblychinese/api exec vitest run tests/invitations.test.ts`. Expect missing invitation handlers.
- [x] Add admin `GET/POST /api/v1/staff/students/:id/invitations` and `POST /api/v1/staff/invitations/:id/revoke`. Validate explicit unclaimed contact IDs. Use a distinct random token per version. Store its digest, seven-day expiry, version, audit and encrypted outbox payload together. Store only digests of attempt cookies. Scope exchange and acceptance to the intended portal. Use a Worker secret and authenticated encryption for retry material. Return only reviewed metadata. Keep resends to the same student and recipient, carrying forward approved items. A different address requires revocation and explicit reselection.
- [x] Accept the fragment token only via `POST /api/v1/invitations/exchange`. Create a ten-minute server-side attempt capped at invitation expiry. Set an opaque browser-bound HttpOnly cookie. Return only the intended email and expiry. Reject wrong portal, invalid, expired or superseded proof uniformly. Invalidate previous attempts and pending deliveries on replacement or revocation. Keep link exchange independent of final acceptance.
- [x] Repeat the command. Expect green, one open version and one delivery for a retried issuance. Verify token absence in plaintext storage, URLs sent to the server and logs.
- [x] Commit `Bind single-use invitations to selected contacts and a browser attempt`.

### Task 7 — Authenticate an invitation holder without granting membership

**Files:** Create `apps/api/src/{enrollment,google}.ts`, `apps/api/tests/{enrollment.test,google-fixture}.ts` and extend `apps/api/src/{auth,session,index}.ts`.

**Interfaces:** Consume `requireAttempt` and `authFor`. `verifiedCandidate(env: ApiEnv, request: Request, attempt: Attempt): Promise<{ userId: string; email: string }>` verifies recent authentication tied to the same attempt. An enrollment session authorizes only the enrollment flow until activation.

- [x] Write `wrong Google account leaves the invitation usable` and `identity creation alone grants no role`.

```ts
expect([wrongEmail.status, unverified.status, changedSubject.status]).toEqual([403, 403, 403]);
expect(await invitationState()).toBe("open");
expect(await pendingProfileStatus()).toBe(403);
expect(await roleCount(pendingUserId)).toBe(0);
```

- [x] Run `pnpm --filter @bubblychinese/api exec vitest run tests/enrollment.test.ts`. Expect missing enrollment context.
- [x] Add portal-only POST handlers `/api/auth/enroll/password` and `/api/auth/enroll/google`. Choosing a method on the activation page is the explicit acceptance, so there is no separate accept endpoint. Password enrollment writes the user, credential and membership in one batch, then the portal signs in with a second request. Resolve the email from the verified attempt. Only the server invokes registration in that context. Password verification of mailbox ownership derives from the invitation proof. Bind Google state, callback, portal and attempt together. Check verified matching email and stable provider subject before any creation or link. Reject mismatches without consuming the invitation.
- [x] For an existing account require sign-in to that account and a matching attempt. Never silently link by email. Store pending creation provenance before issuing a restricted session. Allow a fresh verified attempt for the same recipient to resume safely after interruption. Never adopt another person's credentials. Test the pinned Better Auth hooks with real database writes and a simulated OAuth provider.
- [x] Repeat the command with both methods, invalid callback state, a duplicate subject and interruption after library writes. Expect green, no orphan access, no second account and no calendar scopes.
- [x] Commit `Verify invited identities through password or matching Google sign-in`.

### Task 8 — Claim all selected contacts together and bootstrap Ines

**Files:** Create `apps/api/src/{acceptance,bootstrap}.ts` and `apps/api/tests/acceptance.test.ts`. Extend `packages/contracts/src/invitations.ts` and `apps/api/src/http.ts`.

**Interfaces:** `accept(env: ApiEnv, request: Request, key: string): Promise<{ userId: string; studentId: string | null }>` consumes Task 7's candidate. `ensureBootstrap(env: ApiEnv): Promise<"issued" | "already-issued" | "closed">` uses only the configured staff identity and Task 6's versioned delivery path.

- [x] Write `two tabs and a resend`, `one conflicting contact aborts every claim` and `bootstrap runs once`.

```ts
expect(racingClaims.filter((r) => r.status === 200)).toHaveLength(1);
expect(await replayByWinner()).toEqual(winner);
expect(await staleAttemptAfterReplacement()).toEqual(invalidLink);
expect(await contactsAfterConflict()).toEqual(originalOwners);
expect(await bootstrapAgain()).toBe("closed");
expect(await staffRoles()).toEqual(["admin", "teacher"]);
```

- [x] Run `pnpm --filter @bubblychinese/api exec vitest run tests/acceptance.test.ts`. Expect missing acceptance.
- [x] Serve `POST /api/v1/invitations/accept`. For a fresh claim, validate the attempt and candidate. Inside Task 2's batch assert current version, deadline, recipient, student status, account uniqueness and ownership of every selected item. Bind user and student, grant member access, claim those contacts only, consume proof, invalidate competing attempts and audit together. Preserve unrelated same-email contacts. Rotate the session after success. Authenticate any replay and return the original result only to the same winner and key, even after the response was lost.
- [x] Implement a distinct staff invitation with no student target. The configured one-time operator action creates it. Acceptance creates Ines's teacher profile and both roles once and permanently closes bootstrap. No HTTP bootstrap endpoint. Make post-commit sign-in recoverable if cookie delivery fails. Clean up expired pending identities only after checking no active role, link or attempt references them.
- [x] Repeat the command. Exercise different keys, identical retries, interrupted activation, a member claiming additional contacts, cross-student conflict and simultaneous bootstrap. Expect one owner, one success audit and no partial writes.
- [x] Commit `Activate membership and the initial staff identity atomically`.

### Task 9 — Deliver identity mail reliably

**Files:** Extend `apps/api/src/{outbox,index}.ts`. Create `apps/api/src/{mail,scheduled}.ts` and `apps/api/tests/mail.test.ts`.

**Interfaces:** `deliverDue(env: ApiEnv, nowMs: number): Promise<number>` returns accepted deliveries. `sendMail(message: { to: string; subject: string; text: string }, deliveryId: string): Promise<void>` is supplied by an environment-specific transport. Consume Task 6's encrypted payload and Task 8's pending cleanup.

- [x] Write `an expired lease cannot finalize another send` and `staging never addresses the student`.

```ts
expect(staleWorkerUpdatedRows).toBe(0);
expect(transportRecipients).toEqual([testInbox]);
expect(sentForRevokedVersion).toBe(0);
expect(sentWithoutTestInbox).toBe(0);
expect(exhausted.delivery).toBe("failed");
```

- [x] Run `pnpm --filter @bubblychinese/api exec vitest run tests/mail.test.ts`. Expect missing scheduled handler.
- [x] Use a local fake and a server-only [Resend adapter](https://resend.com/docs/api-reference/emails/send-email) with the logical delivery ID as idempotency key. Redirect staging envelopes to a required test inbox before dispatch. Fail closed without it. Keep the existing inquiry binding separate. Resend is a proposed implementation choice. No provider account or domain changes are required to run local tests. Send invitation URLs with token fragments on the intended portal.
- [x] Every minute lease due rows for two minutes, recheck lease ownership, version and expiry before sending and conditionally complete only the current lease. Retry after 1, 5, 15 and 60 minutes, then expose failure to Ines. Purge payload secrets on delivery, terminal failure, revocation or expiry. Run cleanup in the same scheduled handler. Never reissue access on delivery retry.
- [x] Repeat the command. Expect green with a simulated timeout after provider acceptance, stale leases, revoked links in transit, redacted logs and explicit admin resend.
- [x] Commit `Deliver invitation and recovery mail through a leased outbox`.

### Task 10 — Link methods and recover credentials

**Files:** Create `apps/api/src/{passwords,methods,recovery}.ts` and `apps/api/tests/{passwords,enrollment,recovery}.test.ts`. Extend `apps/api/src/{auth,index,outbox}.ts`.

**Interfaces:** `requireRecent(request: Request, env: ApiEnv, portal: Portal): Promise<Me>` requires a sign-in within five minutes. `requestRecovery(env: ApiEnv, portal: Portal, email: string): Promise<void>` uses Task 9's outbox. Use Better Auth's supported server APIs for password changes and linking.

- [x] Write `reset cannot add a first password`, `link requires recent authentication` and `reset invalidates both audiences`.

```ts
expect(unknownResponse).toEqual(googleOnlyResponse);
expect(googleOnlyResetTokens).toBe(0);
expect([staleLink.status, wrongGoogle.status, removeLast.status]).toEqual([403, 403, 409]);
expect([oldMember.status, oldStaff.status]).toEqual([401, 401]);
```

- [x] Run `pnpm --filter @bubblychinese/api exec vitest run tests/recovery.test.ts`. Expect missing recovery policy.
- [x] Expose portal POST actions `/api/auth/methods/password`, `/api/auth/methods/google` and `/api/auth/methods/unlink` with recent authentication. Use `GET /api/auth/methods` to expose only enabled method names. Validate same verified address and unused subject on return. Serialize removal so concurrent changes preserve a working method. Disable self-service email changes. Prevent native endpoints bypassing these rules.
- [x] Use `POST /api/auth/recovery/request` and `POST /api/auth/recovery/complete`. The request only records the address, and the schedule decides what to send, so timing reveals nothing about accounts. Give identical public recovery responses. Send Google recovery guidance to verified Google-only users and a 30-minute single-use reset to password holders. Bind it to the originating portal. Invalidate an undispatched token if enqueue fails. Revoke every session on success, including across hosts. Keep staff lockout recovery operator-only, audited, limited to the configured existing identity and separate from bootstrap.
- [x] Repeat the command. Test expired and reused tokens, fresh sign-in to add either method, failed enqueue and successful recovery without changing student ID. Expect green.
- [x] Commit `Protect sign-in method changes and cross-portal account recovery`.

Still open in Task 10: the operator recovery for a total staff lockout belongs to Task 13. On 22 December 2026 a password sign-in on the built Worker used 11.3 ms of process CPU locally. About 6 ms of that is the simulated database and the stand-in site Worker, which do not count towards the API Worker's limit. Measure it on staging before inviting anyone.

### Task 11 — Give members a private, accessible profile

**Files:** Create `packages/portal-ui/src/{AuthForms,Activation,Settings,SessionGate}.tsx`, `packages/portal-ui/src/{client,seo}.ts` and `packages/portal-ui/src/portal.css`. Create `apps/members/{vite.config,vitest.config}.ts`, `apps/members/src/{app,document,router}.tsx`, `apps/members/src/server/{middleware.ts,render-setup.tsx}`, `apps/members/src/routes/{__root,index,login,activate,recover,reset,settings}.tsx`, `apps/members/tests/{portal.dom,ssr}.test.tsx` and `apps/members/tests/setup-dom.ts`. Add both workspace manifests and TS configs.

**Interfaces:** `createPortalClient(portal: Portal)` uses Task 1's client with same-origin fetch and a separate Better Auth client. Export `SessionGate(props: { portal: Portal; children: (me: Me) => JSX.Element }): JSX.Element`, `AuthForms`, `Activation` and `Settings` with `{ portal: Portal }` and `usePageSeo(title: string): void`. Use Task 3 headers and forwarding.

- [x] Write `private SSR reveals no student`, `activation waits for confirmation` and `logout clears profile`.

```ts
expect(html).toContain('content="noindex, nofollow"');
expect(html).not.toContain(student.email);
expect(exchange).not.toHaveBeenCalled();
expect(location.hash).toBe("");
expect(screen.queryByText(student.name)).toBeNull();
```

- [x] Run `pnpm --filter @bubblychinese/members test`. Expect missing portal modules.
- [x] Follow the web Vite, SSR memory history, nonce, route generation and Vitest patterns. Include portal packages in Solid test transforms. Share the login, password/Google enrollment, recovery and settings UI. Use the existing UI tokens, proper labels, focus management and live feedback. Strip the fragment synchronously into memory. Require a deliberate exchange and explicit acceptance. Handle an expired link without exposing identity details.
- [x] Render a neutral SSR shell. Load `/me` and the scoped profile only on the correct host. Clear sensitive state on logout, lost access or a failed fetch. Discard stale requests and revalidate on history restoration. No account switcher, storage fallback, sample appointments or balances.
- [x] Run `pnpm --filter @bubblychinese/members build` then repeat the tests. Expect green for keyboard navigation, axe, hydration, sign-out during a delayed response, Google mismatch and a successful activation. Include generated `src/routeTree.gen.ts`.
- [x] Commit `Add the private student portal and shared account screens`.

### Task 12 — Give Ines the staff workflow

**Files:** Create the corresponding Task 11 site files under `apps/admin` including its workspace metadata, routes, generated tree and test setup. Add `apps/admin/src/routes/{contacts,students.index,students.$id}.tsx`, `apps/admin/src/components/{InvitationPanel,Assignments}.tsx` and `apps/admin/tests/directory.dom.test.tsx`.

**Interfaces:** Use Task 11's shared components with `portal="admin"` and Task 5–6 clients. `InvitationPanel(props: { studentId: string }): JSX.Element` and `Assignments(props: { studentId: string; teacherIds: string[] }): JSX.Element`. Use the authenticated teacher ID to assign Ines. Other teachers are test fixtures only.

- [ ] Write `two contacts share an address` and `teacher never gets admin actions`.

```ts
expect(issueBody.contactIds).toEqual([selectedId]);
expect(screen.getByText("Delivery failed")).toBeVisible();
expect(screen.queryByRole("button", { name: "Send invitation" })).toBeNull();
expect(staffHtml).not.toContain(student.email);
```

- [ ] Run `pnpm --filter @bubblychinese/admin test`. Expect missing staff pages.
- [ ] Implement admin contact creation and search, student list, detail, edit, suspension, teacher assignment and removal. Render assigned student summaries for teacher-only sessions. Show both capabilities for Ines. Re-fetch after a change. Clear a selection on access denial.
- [ ] Require explicit contact selection and recipient review before issuance. Show approved records, delivery state, versions, expiry, acceptance, resend and revocation without displaying secrets. Reset selection after changing recipient. Provide keyboard-operable confirmation and failure recovery. Reuse shared staff activation and settings.
- [ ] Build with `pnpm --filter @bubblychinese/admin build` and repeat the tests including SSR, axe and DOM cases for each role. Expect green without member data in the initial response.
- [ ] Commit `Add staff contact selection, assignment and invitation management`.

### Task 13 — Provision the private topology and stage boundaries

**Files:** Modify `infra/src/alchemy.run.ts`, `infra/package.json`, `infra/README.md` and `.github/workflows/deploy.yml`. Create `infra/src/{identity,stage}.ts`, `infra/tests/identity.test.ts` and `apps/api/src/operator.ts`. Modify `apps/api/src/{index,scheduled}.ts` and `infra/tsconfig.json` to include infrastructure tests.

**Interfaces:** `SiteConfig = { public: string; members: string; admin: string }`. `stageOrigins(stage: string, config: SiteConfig): Record<Site, string>` validates explicit origins after resolving custom-domain defaults. Bind `API` to each site and `DB` only to the API. Expose Task 8 bootstrap and Task 10 staff recovery only to an authenticated, operator-controlled deployment operation. No browser path or site binding can invoke those operations.

- [ ] Write `staging and production share no identity resources` and `site cannot invoke bootstrap`.

```ts
expect(resources.api.workersDev).toBe(false);
expect(resources.api.domains).toEqual([]);
expect(resources.sites.every((site) => !("DB" in site.bindings))).toBe(true);
expect(staging.databaseName).not.toBe(production.databaseName);
expect(await siteCanBootstrap()).toBe(false);
```

- [ ] Add Vitest discovery under `infra/tests`. Run `pnpm --filter @bubblychinese/infra test`. Expect missing stage configuration.
- [ ] Define Alchemy D1 with `../apps/api/migrations` and the private module Worker with `workersDev: false`, no domain or public route, Node compatibility and the minute schedule. Deploy in dependency order, D1 migrations, API, then portals. Use [HTTP service bindings](https://developers.cloudflare.com/workers/runtime-apis/bindings/service-bindings/http/) to bind only the ordinary fetch entrypoint to sites. Include contracts, UI, forwarding packages, migrations and lockfile in relevant build inputs. Keep local dev isolated.
- [ ] Configure exact origins for public, members and admin. Production uses `bubblychinese.academy`, `members.bubblychinese.academy` and `admin.bubblychinese.academy`. Use configured staging workers.dev URLs or `staging`, `staging-members` and `staging-admin` custom hosts. Register `/api/auth/callback/google` on both portals in each stage. Reject stage mismatch and missing origins. Do not construct trust from suffixes.
- [ ] Document per-stage OAuth clients, portal secrets, staff identity, mail sender, encryption key, Resend key and required staging inbox. Use secret bindings. Keep the existing deploy checks, tested SHA and production restrictions. Use a restricted deployment secret for a one-time operator instruction with unique ID, stage, configured staff email, action, actor and reason. The scheduled Worker reads it, rejects a mismatched stage or identity, records it once and invokes bootstrap or recovery. Document how to clear the instruction, replace an expired bootstrap invitation before activation and recover a locked account without creating another admin. Routine deploys supply no instruction. Make resource creation opt-in until configured so the current website workflow cannot silently migrate production.
- [ ] Repeat tests and run `pnpm --filter @bubblychinese/infra typecheck`. Expect green. Exercise local bindings, unknown hosts, ordinary-site access denial and a second bootstrap using synthetic data. Do not run remote deployment commands.
- [ ] Commit `Bind isolated D1 and private identity Workers to the three sites`.

Started early on 22 December 2026: D1, the private API, the student portal and stage address checks exist behind `ACADEMY_PLATFORM` and ran together in `alchemy dev`. Still open: the staff portal binding, the operator instruction for bootstrap and staff recovery, and the checks that depend on them.

### Task 14 — Prove the complete journey and release gates

**Files:** Modify `package.json`, `packages/contracts/package.json`, `.github/workflows/{ci,deploy}.yml` and `infra/README.md`. Create `packages/contracts/vite.config.ts`, `tests/identity/tsconfig.json`, `tests/identity/{playwright.config,fixtures,activation.spec,access.spec}.ts` and `docs/superpowers/identity-staging-checklist.md`. Update lockfile for Playwright and local test dependencies.

**Interfaces:** Add `pnpm test:identity` for a local three-origin browser run with ephemeral D1, intercepted test delivery and a simulated OAuth provider. Exercise built Workers and real cookies. Keep test controls outside deployed entrypoints. Use the recorded test commit and stage configuration in the release checklist.

- [ ] Write `activate on phone and return on desktop` and `staff and students remain isolated`. Assert in separate browser contexts after password and Google activation.

```ts
expect(returningStudentId).toBe(invitedStudentId);
expect(claimedContactIds).toEqual([selectedContactId]);
expect((await staffRequestWithMemberCookie()).status()).toBe(401);
expect(privateHeaders["cache-control"]).toBe("private, no-store");
expect(externalDeliveries).toEqual([]);
```

- [ ] Run `pnpm test:identity` after wiring the runner. First run `pnpm build` on a clean checkout. Expect the browser suite to fail because the root build currently produces only the public site.
- [ ] Use `pnpm -r --if-present build` at the root for contracts and all deployables. Include `tsc -p tests/identity/tsconfig.json --noEmit` in the root typecheck. Build the client-safe contracts as an ESM library with Effect externalized. Extend both workflows to install Chromium and run the local suite after build. Keep all existing formatting, lint, workspace typecheck, unit, accessibility and build gates. Exercise fresh and upgraded D1 fixtures and the prior compatible Worker against the migrated schema.
- [ ] Use `playwright test --config tests/identity/playwright.config.ts`, with local HTTPS origins for the three sites. Run phone and desktop cases for both methods, linking, recovery, staff bootstrap, selected claims, failed mail and resend, assignment withdrawal, logout and denied cross-student reads. Check no private HTML is cached or indexed, no direct API hostname or secret appears in client assets, no secrets enter logs, and production-origin SSR still uses Calendly.
- [ ] Write the staging checklist. After separate deployment authorization, record tested SHA, migration state, binding and hostname isolation, approved test inbox, real test Google callbacks, role-specific browser journeys and rollback to compatible Workers without dropping data. Record Worker bundle size and password operation CPU against [the configured plan](https://developers.cloudflare.com/workers/platform/limits/). Block launch on any failed gate. Keep production and real students untouched.
- [ ] Run `pnpm install --frozen-lockfile`, `pnpm check` and `pnpm test:identity`. Expect all checks green from a clean checkout. Rehearse local rollback, inspect `git diff --check` and record staging-only checks as pending until actually run.
- [ ] Commit `Verify identity journeys across portals and build every deployable in CI`.

## Completion evidence

The milestone is ready for an authorized staging rehearsal when every local task is green, identity data survives a new browser session and authorization is enforced independently of the UI. Attach test reports and the migration rehearsal result to the reviewed revision. Completion of a staging rehearsal requires separate evidence from the deployed revision. Orders, credits and calendar work remain separate plans.
