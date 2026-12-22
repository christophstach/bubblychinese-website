# Identity, database and API design

Approved for implementation · 22 December 2026 · [Platform specification](2026-12-22-bubbly-chinese-platform-design.md) · [Milestones](../plans/2026-12-22-learning-platform.md)

## Outcome and scope

A student who accepts an invitation can sign in from another device and see exactly the lessons and packages assigned to them. Ines can use one staff account to teach and administer the academy. A guest can still book an intro or trial and buy a package without creating an account.

The identity and storage milestone delivers working invitations, sign-in, recovery, member and staff portals, student profiles, teacher assignments, authorization and durable storage. It includes the mail needed for identity. The later payment and calendar milestones use the same identities and contracts. They own payment confirmation, the credit ledger, live scheduling and notifications about lessons. The existing learning app keeps its own accounts and data.

For this milestone, Ines can create a guest contact, search unclaimed contacts, and explicitly select contact records for invitation. The member sees the resulting student profile. The staff portal shows students, assignments and invitation status. Neither portal displays sample lessons or balances. Add claimable booking and order references, their selection controls and their tests with the modules that own them.

### Decisions made in brainstorming

- Each student has at most one academy account. Each member account represents one student. A guest or an existing student can have a record before activation. Family accounts and delegated access are out of scope.
- Offer email and password plus Google. Google must return a verified address matching the invitation at activation and the account email when linking. No second factor at launch, including for staff. Hash passwords with a random salt, 20,000 rounds of PBKDF2 and a secret pepper held outside the database, because the platform stays on the Workers Free plan. This accepts weaker protection if both the database and the Worker secrets are stolen.
- Use Effect v4 HttpApi for application operations. Keep the approved private API Worker, one D1 per environment, Drizzle, Better Auth, SolidJS portals and Alchemy v2 infrastructure.

The remaining choices in this document are design proposals. The platform specification governs business rules.

## Approaches

| API approach              | Trade-off                                                                                                                                                                                                       |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Effect HttpApi, selected  | Share validated request, response and error schemas and derive clients. Ordinary HTTP fits the site Workers and a future learning application. Requires explicit decisions about HTTP status and compatibility. |
| Effect RPC                | Convenient between Effect consumers. Other clients would need to understand the RPC protocol.                                                                                                                   |
| Hono with Effect services | Familiar routing. Adds another framework and a second place to maintain endpoint contracts.                                                                                                                     |

Keep identity, students, invitations, bookings, credits and messaging as modules in one API Worker. Their shared database can enforce ownership and uniqueness together. Independently deployed services would introduce coordination across those writes.

## Runtime boundaries

| Site                             | Production host                 | Allowed requests                                                                                                            |
| -------------------------------- | ------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Public site in `apps/web`        | `bubblychinese.academy`         | Guest operations and booking-specific management links. Send members to the member host to sign in or book regular lessons. |
| Student portal in `apps/members` | `members.bubblychinese.academy` | Invitation activation, member authentication and the signed-in student's resources                                          |
| Staff portal in `apps/admin`     | `admin.bubblychinese.academy`   | Staff authentication and staff operations according to current roles and assignments                                        |
| Backend in `apps/api`            | Private service binding only    | All persistence, access decisions, credentials and scheduled work                                                           |

Each site forwards same-origin `/api/*` through a [Cloudflare HTTP service binding](https://developers.cloudflare.com/workers/runtime-apis/bindings/service-bindings/http/). Use fixed site-specific binding entrypoints or a site identifier set exclusively by the forwarding Worker. Discard client-supplied forwarding, role and identity headers. Validate the incoming host against the stage configuration. The API derives the allowed origin and route group from that configuration and the trusted caller. Reject unknown hosts and disallowed routes. No public API domain, workers.dev endpoint or version previews for the API.

Forward before HTML rendering, legacy redirects and trailing-slash handling. Preserve the request method, path, query, body, original Origin and relevant cookies. Preserve redirects and each Set-Cookie separately. Check the exact site origin for browser mutations. OAuth callbacks use Better Auth's state and callback validation. Allow only configured return destinations. Keep browser connections same-origin, use top-level redirects for Google, and retain the existing CSP.

Private HTML and API responses, including redirects and errors, use `Cache-Control: private, no-store`. Keep private pages and all staging sites out of search indexes. Render a neutral shell until the API verifies the session. A denied or failed request must never reveal another user's content. Leave public SEO, asset headers and the legacy `/book` redirect intact.

## Identity lifecycle

### From guest to member

1. Give each guest transaction its own contact reference. Normalize email consistently with the current trim and lowercase rule. Preserve the entered address for display. Do not infer identity from aliases or matching addresses. Enforce the approved guest allowance per normalized email separately from member access.
2. Ines selects or creates a student, confirms the recipient address and chooses exactly which unclaimed guest records belong to that student. A future paid order can initiate this for its own package. For a repeat purchase Ines confirms the existing student when verifying payment. Ambiguous matches wait for review. Public checkout always gives a neutral response.
3. Issue a single-use invitation naming the student, recipient and selected records. Proposed lifetime is seven days. Deliver the link to the purchase or invitation address. Keep raw tokens out of logs, query strings and plaintext storage. A fragment can deliver the token to the portal, which removes it from browser history and submits it in a same-origin POST after a deliberate action. Opening an email link alone consumes nothing.
4. Exchange a valid token for a short-lived activation attempt bound to the browser and invitation version. The user chooses a password or Google. The API fixes the email from the invitation. For Google, bind the attempt to the OAuth round trip and recheck the verified email on return. A mismatch leaves the invitation usable with the correct Google account or a password.
5. On explicit acceptance, recheck expiry, version, recipient and ownership. Atomically claim the invitation, bind the verified user to the student, assign the member role, transfer only selected records and audit the action. Any record already owned by another student aborts the whole operation. Only then allow member access. A retry of a successful acceptance returns the original outcome to the same verified user.
6. Resend invalidates prior versions and in-flight attempts. It preserves the student, order, package and balance. An expired invitation needs a new link. An existing account must authenticate before claiming additional records for its own student. Route conflicting links to Ines for review.

A contact claim records the association without implicitly claiming any transactions. When bookings are introduced, revoke outstanding guest management links for each claimed booking in the same acceptance batch. Recheck that a booking is still guest-owned on every guest mutation. Unselected bookings and their links are unchanged.

When purchases are introduced, attach each paid package to its intended student at payment confirmation. If Alex pays for six lessons and then ten more before accepting, issue one replacement invitation with both approved packages and any previously selected records for that same student and recipient. Invalidate the old version. Acceptance unlocks access to the existing sixteen credits. It never grants credits again. A different recipient requires explicit review and a fresh selection. Existing members receive a receipt for a verified repeat purchase without a new invitation.

### Authentication and sessions

Better Auth owns credentials, Google OAuth, verification, password reset and database sessions under an allowlist of `/api/auth/*` routes. Effect HttpApi owns enrollment policy and authorization. Keep public password signup, implicit social signup and automatic account linking closed. Accept account creation only in a server-validated invitation or bootstrap context. Reject direct signup attempts even if a browser requests explicit signup. Test this against the pinned Better Auth release before settling the adapter wiring.

A valid invitation proves access to the recipient mailbox for first activation. Bind verification to that specific attempt. For a password, validate the credential and record verified email only after the invitation proof succeeds. For Google, also require the provider's verified address and a matching subject if already linked.

The first method chosen activates the account. A signed-in student can add the other method after recent authentication. Require an explicit action, the same verified email for Google, and a provider identity that is free to link. Once linked, identify Google by its stable provider subject. Keep a working method when unlinking. An address mismatch grants no access through Google. Leave self-service email changes out of this milestone. Ines can correct an unaccepted invitation by revoking and reissuing it.

Proposed recovery rule for review. Password reset is available only to accounts that already have a password. For a Google-only account, send guidance to the verified mailbox to recover Google access or sign in with Google and add a password in settings. Show the same public response either way. Require recent sign-in to add a first password. Recommend that Ines configure both methods before launch. A total staff lockout requires an audited operator recovery through the configured admin identity, with prior sessions revoked and no public bootstrap endpoint.

Better Auth may create an identity before the application finishes activation. Treat that identity as pending with no role or student access. Bind it to the attempt, allow a verified retry and reject unrelated claims. Avoid assuming that library writes and a D1 batch share a transaction. An interrupted or revoked attempt must leave no usable orphan membership. Clean up abandoned unlinked identities after attempts expire, preserving active accounts.

Use separate Better Auth configurations per portal and stage against the stage's shared identity tables. Set exact base URLs, trusted origins, OAuth callbacks and distinct cookie names and secrets. Issue Secure, HttpOnly, SameSite=Lax, host-only cookies with path `/`. Store the portal audience on each database session and check it on every request, including authentication management. A copied member session must fail on admin. Disable session cookie caching. Proposed absolute lifetimes are seven days for members and eight hours for staff. Require fresh authentication for sign-in method changes. Revoke sessions across both portals on password reset, suspension or privilege changes. Return generic recovery responses, rate-limit requests and send expiring one-time recovery links to verified addresses.

Bootstrap Ines through an explicitly configured verified identity per stage and a single-use staff invitation. Use a separate staff purpose without a student reference. A one-time deployment operation creates the pending invitation. Bind the first admin and teacher roles and teacher profile once, then close bootstrap. Apply the same sign-in and matching rules to staff. Additional teacher accounts stay out of scope. Use a second seeded teacher in isolated tests. Never derive privileges from an email suffix, Google profile or client input. The first release has no public teacher signup or role editor. Google sign-in requests basic identity only. Calendar consent and encrypted calendar credentials are independent.

## Database ownership

Use one D1 database per stage. Drizzle owns the schema and reviewed, committed SQL migrations, including the generated tables required by the pinned Better Auth configuration. Use stable opaque IDs, UTC timestamps, foreign keys, explicit states and uniqueness constraints. Index ownership and time-range queries. Keep IANA timezones alongside appointment instants. Never use an email address as a foreign key.

| Records for this milestone                            | Required relationships and constraints                                                                                                                                                                                                                             |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Auth users, accounts, sessions, verifications         | One normalized login email per user. Unique provider and provider subject. Database session points to one user and portal. Keep credentials inside Better Auth.                                                                                                    |
| Roles, teachers, assignments                          | Unique user and role pair. One teacher profile per staff user. Record active and historical teacher-to-student assignments with start and end times.                                                                                                               |
| Contacts and students                                 | Contact captures guest details without login authority. Student has a nullable, unique user reference, profile, membership status and credit enforcement preference. Keep historical ownership when access is suspended.                                           |
| Invitations, invitation items and activation attempts | Unique token digest, version, purpose, recipient, expiry, revocation and acceptance metadata. At most one active invitation per student and purpose, or per configured staff bootstrap identity. Use typed references for each kind of record that can be claimed. |
| Operations and audit events                           | Scope idempotency keys to actor, action and target. Record payload fingerprint, outcome and timestamps. Audit staff actions and access changes with actor, target and reason. Omit tokens, passwords and sensitive payloads.                                       |
| Mail outbox                                           | Unique logical delivery, recipient reference, purpose, version, retry count, next attempt, lease and delivery state. Encrypt any secret needed for retry and purge it after delivery or expiry.                                                                    |

### Contracts reserved for later milestones

- Orders reference a buyer contact, terms snapshot and intended student. One confirmed order yields one payment record, one student package and one initial credit grant. A unique order constraint prevents double grants. Ledger entries record grants, holds, releases, consumption and corrections per package and operation. Never derive entitlement from matching emails.
- Bookings reference a teacher and either a guest contact or assigned student, with session type, UTC interval, timezone, cancellation policy snapshot, optional series, calendar event and sync state. A guest management token permits only its specified booking. Assignment changes do not rewrite lesson history.
- The API owns availability, credit checks and conflict detection. Reserve all occurrences and eligible credits in one conditional operation before calendar work. Preserve the single 15-minute gap for mixed durations. Follow the platform specification for late cancellation, rescheduling, retries and calendar reconciliation.

### Consistency and delivery

Use [D1 batch semantics](https://developers.cloudflare.com/d1/worker-api/d1-database/) for related application writes. Enforce preconditions inside SQL with constraints or aborting triggers. A conditional update affecting zero rows must never let a dependent write succeed. For example, acceptance must fail the batch if the active invitation version was already consumed. Concurrent submissions with the same key and payload return the recorded result. Reusing the key with a different payload yields a conflict.

Write retryable mail intent with the application change. Use a scheduled handler in the same API Worker to claim due work, recheck version and expiry, send through a transactional provider and retry with bounded backoff. Surface exhausted attempts to Ines. A delivery retry cannot create an invitation or grant. Use a single sender path for each message type, including Better Auth recovery. If enqueueing recovery mail fails after a library write, invalidate the undispatched link and allow a fresh request. The existing fixed-recipient inquiry binding cannot deliver arbitrary student invitations. Staging redirects all mail to an approved test inbox and fails closed if it is missing.

## Effect HttpApi contract

Use the installed Effect 4.2.1 exports from `effect/http-api` and `effect/http`. Put shared groups, request and response schemas, tagged errors and typed client factories in `packages/contracts`. Keep database models, provider secrets and service implementations in `apps/api`. Compose HttpApiBuilder groups with Effect services and Layers. Adapt the HTTP router to the Worker fetch handler. Resolve request identity per request. Never retain a user's session in a shared Layer. Use local Solid state for loading and error feedback.

| Initial HTTP surface                                                                          | Authorization and behavior                                                                                                                                       |
| --------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /api/v1/invitations/exchange` and `POST /api/v1/invitations/accept`                     | Correct portal, valid invitation proof and a verified matching identity for final acceptance. Return a generic invalid-link result for expired or revoked links. |
| `GET /api/v1/me`                                                                              | Current portal session. Return minimal identity, active roles and linked profile for that audience.                                                              |
| `GET /api/v1/member/profile`                                                                  | Derive the student ID from the active member session. Never accept a student selector from a member.                                                             |
| `GET /api/v1/staff/contacts` and `POST /api/v1/staff/contacts`                                | Admin creates and searches unclaimed contacts. A search result never grants access by itself.                                                                    |
| `GET /api/v1/staff/students/:id/invitations`                                                  | Admin reviews versions, approved records, delivery status and acceptance without retrieving tokens.                                                              |
| `GET /api/v1/staff/students` and `GET /api/v1/staff/students/:id`                             | Admin sees all students. Teachers see only active assignments and the fields needed for teaching. Scope before pagination and counts.                            |
| `POST /api/v1/staff/students`, `PATCH /api/v1/staff/students/:id`                             | Admin creates or updates a profile, including suspension. Reject ownership and role changes through profile updates.                                             |
| `POST /api/v1/staff/students/:id/invitations` and `POST /api/v1/staff/invitations/:id/revoke` | Admin selects records, issues or replaces a link, or revokes it. Return delivery status without the secret.                                                      |
| `PUT /api/v1/staff/students/:id/teachers/:teacherId` and corresponding `DELETE`               | Admin assigns or ends an assignment. A teacher loses access on the next request.                                                                                 |

Authenticate, check portal and active role, then scope each query and write to the authorized records. Admin privileges operate only on the staff host. Future teachers manage only their own calendar and assigned students. A teacher role alone grants no payment, invitation or role-management rights.

Use schema-checked input and output and a request ID. Return validation errors as 400, unauthenticated as 401, forbidden operations as 403, missing or inaccessible records as 404, state conflicts as 409, throttling as 429 and temporary failures as 503. Keep provider details out of responses. Rate-limit sign-in, invitation, recovery and guest operations by source and target. Keep Better Auth's native protocol separate from the versioned domain endpoints.

## Rollout and acceptance

Provision through `infra/src/alchemy.run.ts`. Use separate staging and production bindings, data, secrets, OAuth clients, email configuration and staff bootstrap identities. Register each portal's exact callback URL. The current staging site uses workers.dev. Use configured staging Worker URLs until single-level custom hosts such as `staging-members` and `staging-admin` are available. Never infer a trusted caller from a hostname suffix. Use local bindings and test credentials for development.

Staging runs the complete working implementation with its own data and credentials, and the same revision is later promoted to production. Use synthetic fixtures only in automated tests. Never fall back to sample data on an API failure. Keep the existing public production links on Calendly. No production migration or deployment is authorized by this design.

Extend root build and CI to cover all deployables and contracts. Apply additive migrations first, then the compatible API, then portals. Rehearse on empty and populated staging D1 databases. Verify rollback to the prior compatible Workers without dropping data. Measure password hashing, bundle size and request CPU against the deployed Worker limits before launch. Preserve approved authentication strength if the current plan proves insufficient.

Acceptance requires evidence from contract tests, local Worker integration and staging browser journeys.

- Accept an invitation with each sign-in method, link the second explicitly, sign in on another device and retain one student ID. Reject a mismatched or unverified Google email, direct signup, reused links, revoked attempts and unintended historical records.
- Race two acceptances and interrupt the process between identity creation and membership activation. Verify one owner, one grant of access, no partial claims and successful recovery. Skip superseded jobs before dispatch. A superseded link already in transit must fail at redemption.
- Verify Google-only recovery cannot create a password and a password reset expires existing sessions. Check student-to-student denial, unassigned teacher denial, immediate assignment removal, admin-only operations, host isolation, session expiry, suspension and password reset. Verify private responses are never cached and portal pages remain accessible by keyboard.
- Verify staging cannot access production data or send student mail. Check no public API route exists, no secret enters client bundles or logs and the public site retains its SEO and booking links. Run `pnpm check` before release.

## Implementation discretion and references

The builder chooses module names, concrete indexes, adapter versions, migration tooling, mail provider, retry intervals and rate limits after compatibility testing. Validate invitation-only creation, explicit linking, session audience enforcement and password hashing on workerd before relying on them. Keep the selected account policy intact if an adapter requires additional server-side checks.

Sources include Better Auth's [provider options](https://better-auth.com/docs/reference/options), [account linking](https://better-auth.com/docs/concepts/users-accounts), [database sessions](https://better-auth.com/docs/concepts/session-management), [Google setup](https://better-auth.com/docs/authentication/google) and Cloudflare's [Worker limits](https://developers.cloudflare.com/workers/platform/limits/).
