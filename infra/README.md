# Infrastructure (`@bubblychinese/infra`)

Cloudflare Workers Free Tier deployment stack managed with **Alchemy v2** (Effect v4).

The stack uses `Cloudflare.Website.Vite` to build and deploy `apps/web` directly via the Vite 8 Environment API (client static assets + SSR Worker bundle, with no Nitro adapter). Remote stages persist state via `Cloudflare.state()`, while `alchemy dev` uses `Alchemy.localState()`.

## First-Time Deployment Checklist

### 1. Create a Separate Cloudflare Account (Free Tier)

1. Sign up for a dedicated Cloudflare account for Bubbly Chinese Academy at https://dash.cloudflare.com/sign-up.
2. Stay on the **Free plan** — no credit card is required:
   - **Workers**: 100,000 requests/day
   - **Workers Static Assets**: unlimited static asset requests
   - **D1**: 5 GB storage, 5M rows read/day, 100k rows written/day
3. Open **Workers & Pages** once in the dashboard so your `*.workers.dev` subdomain is initialized.
4. Copy your **Account ID** from the right sidebar of the Cloudflare dashboard (or the URL `https://dash.cloudflare.com/<ACCOUNT_ID>`).

### 2. Create Least-Privilege Cloudflare Account API Tokens

1. In the Bubbly Chinese Academy Cloudflare account, go to **Manage Account → Account API Tokens → Create Token → Create Custom Token**.
2. Create **separate** tokens for `staging` (`bubblychinese-github-staging`) and `production` (`bubblychinese-github-production`), granting only these permissions scoped to the `bubblychinese` account:
   - **Account → Account Settings → Read**
   - **Account → Workers Scripts → Edit**
   - **Account → Secrets Store → Edit** (for remote Alchemy state via `Cloudflare.state()`)
   - _(Optional, only if binding `CUSTOM_DOMAIN`)_ **Zone → Zone → Read** and **Zone → Workers Routes → Edit** (scoped to the `bubblychinese.academy` zone)
   - _(Only for the student platform, section 7)_ **Account → D1 → Edit**
3. Create each token and copy it once (Cloudflare will not display it again).

### 3. Configure GitHub Actions Environments, Secrets & Variables

In the GitHub repository, open **Settings → Environments** and allow all repository branches for `staging` using branch rules `*` and `**/*`. Keep `production` limited to the `main` branch. Only deploy trusted branches because their code runs with staging credentials. In **each** environment's secrets, add:

| Secret                  | Required | Description                                                                                      |
| ----------------------- | -------- | ------------------------------------------------------------------------------------------------ |
| `CLOUDFLARE_API_TOKEN`  | Yes      | Separate least-privilege Account API Token created in step 2 (`staging` or `production`)         |
| `CLOUDFLARE_ACCOUNT_ID` | Yes      | Cloudflare Account ID from step 1                                                                |
| `CUSTOM_DOMAIN`         | No       | Custom hostname (e.g. `bubblychinese.academy`) once the zone is active on Cloudflare             |
| `INQUIRY_TO_EMAIL`      | No       | Verified Cloudflare destination email address; attaches a `send_email` binding (`INQUIRY_EMAIL`) |
| `INQUIRY_WEBHOOK_URL`   | No       | Optional webhook URL (e.g. Discord/Slack/n8n) notified on `/api/inquiry` submissions             |
| `TURNSTILE_SECRET_KEY`  | No       | Optional Cloudflare Turnstile secret for server-side inquiry verification                        |

Avoid repository-level copies of `CLOUDFLARE_API_TOKEN` or `CLOUDFLARE_ACCOUNT_ID` so GitHub Actions never falls back across environments.

Optionally, under **Repository variables**, you can override `SITE_URL`, `STAGING_SITE_URL`, `VITE_APP_URL`, `INQUIRY_FROM_EMAIL` (sender address on your Cloudflare Email Service domain, e.g. `Bubbly Chinese <hello@bubblychinese.academy>`; defaults to `noreply@bubblychinese.academy`), `VITE_CALENDLY_INTRO_URL`, or `VITE_CALENDLY_CLASS_URL` (defaults to `https://bubblychinese.academy` and `https://app.bubblychinese.academy`).

### 4. Enabling Inquiry Emails with Cloudflare Email Service

Cloudflare Workers Free Tier supports sending inquiry emails for free when sending to a verified destination address in your Cloudflare account:

1. Onboard your custom domain (e.g. `bubblychinese.academy`) onto Cloudflare and enable **Email Service / Email Sending** (Cloudflare configures SPF/DKIM/DMARC records automatically).
2. In the Cloudflare dashboard under **Email → Email Routing → Destination addresses**, add Ines's inbox address and confirm the verification email.
3. Add `INQUIRY_TO_EMAIL` (that verified destination address) and optionally `INQUIRY_FROM_EMAIL` (on your Cloudflare domain, e.g. `Bubbly Chinese <hello@bubblychinese.academy>`) in GitHub Actions **Settings → Secrets and variables → Actions**.
4. Re-run the **Deploy** workflow. `alchemy.run.ts` automatically attaches the `INQUIRY_EMAIL` (`send_email`) binding restricted to that verified destination address.

### 5. Continuous & Manual Deployments

Pushes to `main` automatically deploy `staging` after checks, except changes confined to the deploy workflow, `AGENTS.md` and this README. Other branches deploy only on request.

To deploy any repository branch, open **Actions → Deploy → Run workflow**, select that branch and choose `staging`. If the branch predates this workflow, select `main` as the workflow source and enter the branch name in `staging_branch`. Both jobs use the same tested commit. All branches share one staging Worker, so a later deployment replaces the previous one.

Production deployments (`bubblychinese-website`) must be triggered manually:

**Option A — GitHub Actions:**

1. Open the **Actions** tab in GitHub.
2. Select the **Deploy** workflow.
3. Click **Run workflow**, select `main`, choose `production`, leave `staging_branch` empty and confirm.

**Option B — Local CLI:**

```bash
CLOUDFLARE_API_TOKEN=... CLOUDFLARE_ACCOUNT_ID=... pnpm --filter @bubblychinese/infra deploy
```

To run locally inside `workerd` with Vite HMR:

```bash
pnpm dev
```

To preview changes without deploying:

```bash
pnpm --filter @bubblychinese/infra plan
```

To tear down deployed resources:

```bash
pnpm --filter @bubblychinese/infra destroy
```

### 6. Remote Alchemy State Store

Remote stages (`plan`, `deploy`, `destroy`) use `Cloudflare.state()` so resource diffs and custom domains persist across CI runs. Local development (`alchemy dev`) automatically uses `Alchemy.localState()` inside `.alchemy/`.

### 7. Student Platform (off by default)

The student portal, its private API Worker and the D1 database are created only when the variable `ACADEMY_PLATFORM` is `on` in a GitHub environment. Without it, deployments contain the public website alone. The staff portal is not built yet, so leave this off until it is.

| Name                                                                         | Kind     | Description                                                                                                     |
| ---------------------------------------------------------------------------- | -------- | --------------------------------------------------------------------------------------------------------------- |
| `ACADEMY_PLATFORM`                                                           | Variable | `on` creates the platform                                                                                       |
| `MEMBERS_URL`, `ADMIN_URL`                                                   | Variable | Exact portal addresses. Needed only without `CUSTOM_DOMAIN`, which gives `members.` or `staging-members.` hosts |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`                                   | Both     | One OAuth client per stage. Register `/api/auth/callback/google` on both portal addresses                       |
| `MAIL_FROM`, `RESEND_API_KEY`                                                | Both     | Verified sender and its Resend key                                                                              |
| `STAFF_EMAIL`                                                                | Secret   | The administrator to invite while none exists                                                                   |
| `MAIL_REDIRECT`                                                              | Secret   | Staging only and required there. Receives all mail instead of students                                          |
| `MEMBERS_AUTH_SECRET`, `ADMIN_AUTH_SECRET`, `MAIL_SECRET`, `PASSWORD_PEPPER` | Secret   | At least 32 characters each, different per stage. Create each with `openssl rand -base64 32`                    |
| `PASSWORD_PEPPER_PREVIOUS`                                                   | Secret   | The old pepper after a change, until everyone has signed in again                                               |

- Back up each `PASSWORD_PEPPER` in a password manager. If it is lost, no password works any more.
- The API has no public address. Only the sites reach it, through a private binding.
- Addresses are checked before anything is created. A staging address in production, or the reverse, stops the deployment.
- Alchemy refuses to delete the production database, so `destroy` fails for production while the platform is on.
- Alchemy applies new files from `apps/api/migrations` before it updates the API. Never edit an applied file.

To run the platform locally, export the same names with test values, set `SITE_URL`, `MEMBERS_URL` and `ADMIN_URL` to three `http://localhost:<port>` addresses, then run `pnpm dev`.
