# Phase 4: Launch - Context

**Gathered:** 2026-12-27, from what the user said during Phases 2 and 3. No separate discussion was held
**Status:** Ready for planning. Carrying it out waits for the domain, Workers Paid and answers from Ines

<domain>

## Phase Boundary

The platform runs in production with Ines's real details, and Calendly takes no new bookings. No new features beyond the page with the terms.

</domain>

<decisions>

## Implementation Decisions

### Decided by the user

- **D-01:** The user does no manual tests. Checks run automatically or are done by Claude. Steps for the user are only those that need their accounts, their money or their approval, and they are as short as possible.
- **D-02:** The user moves the domain `bubblychinese.academy` from Namecheap's DNS to Cloudflare later. Until then no email can be sent and the launch waits.
- **D-03:** The existing learning app (Firebase project `bubbly-malsam`) keeps running at `bubblychinese.academy` and `admin.bubblychinese.academy`. The user brings it into this monorepo later and doesn't have its source code yet. Nothing may take over these addresses before the user agrees.
- **D-04:** Workers Paid is booked shortly before the launch, together with the cost protection (plan 02-04). No commit may contain a CPU limit before that.
- **D-05:** Every production deployment needs the user's explicit approval at that moment.

### Suggested, not confirmed by the user

- **D-06:** Until the app moves: website at `www.bubblychinese.academy`, student portal at `members.`, admin portal at `manage.`. Set only by variables of the GitHub environment `production` (`CUSTOM_DOMAIN`, `MEMBERS_URL`, `ADMIN_URL`), no code. The plan asks for confirmation before the first step that depends on it.

### Needed from Ines

- Her terms for refunds and withdrawal. Never invent them. Laws on withdrawal for online services may apply, so the plan says that she should have the text checked.
- Her Google address for production. It goes only into the secret `ADMIN_EMAIL`.
- Her payment details, hours and Zoom link. She enters them herself in the admin portal.
- Students with lessons left, entered by her as an opening balance.

### Claude's Discretion

- What can be prepared without these answers comes first, so that little is left to do on the day of the launch.
- A script may create the random production secrets and store them in GitHub without showing them. The password pepper must also reach the user's password manager, without passing through the chat or a log.

</decisions>

<canonical_refs>

## Canonical References

- `docs/superpowers/identity-staging-checklist.md`: "Before production" and "Switching from Calendly"
- `infra/README.md` section 6, `infra/src/stage.ts`, `infra/src/identity.ts`, `infra/src/alchemy.run.ts`, `.github/workflows/deploy.yml`
- `.planning/phases/02-email-to-students/02-04-PLAN.md`: runs before the first production deployment
- `.planning/phases/03-trial-run-on-staging/03-VERIFICATION.md`: gaps carried over
- `.planning/REQUIREMENTS.md`: `LIVE-01..06`
- `apps/web/src/routes/privacy.tsx`, `apps/web/src/lib/public-pages.ts`: pattern for the page with the terms

</canonical_refs>

<code_context>

## Facts checked on 2026-12-27

- The GitHub environment `production` has only `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN`, and no variables.
- The production Worker `bubblychinese-website` still serves the old website with Calendly on its `workers.dev` address.
- DNS of the domain: A `199.36.158.100`, CNAME `admin` to `bubbly-malsam.web.app`, MX to Namecheap's forwarding (`eforward1` to `5`), TXT for Firebase, Google and SPF, `_dmarc`. `www`, `members`, `manage` and `app` don't exist.
- The learning app links default to `https://bubblychinese.academy` on every stage.

</code_context>

<deferred>

## Deferred Ideas

- Moving the learning app into the monorepo, and the website onto the main address after that.

</deferred>
