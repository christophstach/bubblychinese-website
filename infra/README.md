# Infrastructure (`@bubblychinese/infra`)

Cloudflare Workers Free Tier deployment stack managed with **Alchemy v2** (Effect v4).

The stack deploys the Nitro v3 `cloudflare-module` build from `apps/web/.output/server/index.mjs` together with static assets from `apps/web/.output/public`.

## First-Time Deployment Checklist

### 1. Create a Separate Cloudflare Account (Free Tier)

1. Sign up for a dedicated Cloudflare account for Bubbly Chinese Academy at https://dash.cloudflare.com/sign-up.
2. Stay on the **Free plan** — no credit card is required:
   - **Workers**: 100,000 requests/day
   - **Workers Static Assets**: unlimited static asset requests
   - **D1 (future)**: 5 GB storage, 5M rows read/day, 100k rows written/day
3. Open **Workers & Pages** once in the dashboard so your `*.workers.dev` subdomain is initialized.
4. Copy your **Account ID** from the right sidebar of the Cloudflare dashboard (or the URL `https://dash.cloudflare.com/<ACCOUNT_ID>`).

### 2. Create a Least-Privilege Cloudflare API Token

1. Go to **My Profile → API Tokens → Create Token → Create Custom Token**.
2. Name the token (e.g. `bubblychinese-website-deploy`) and grant only these permissions:
   - **Account → Workers Scripts → Edit**
   - **Account → Account Settings → Read**
   - _(Optional, only if binding `CUSTOM_DOMAIN`)_ **Zone → Workers Routes → Edit** and **Zone → DNS → Edit** (scoped to the `bubblychinese.academy` zone)
   - _(Optional, for remote Alchemy state via `Cloudflare.StateStore`)_ **Account → Workers Secrets Store → Edit** (or switch to `Cloudflare.state()` once bootstrapped)
   - _(Optional, for future D1 database)_ **Account → D1 → Edit**
3. Under **Account Resources**, scope the token strictly to the Bubbly Chinese Academy account.
4. Create the token and copy it once (Cloudflare will not display it again).

### 3. Configure GitHub Actions Secrets & Variables

In the GitHub repository, open **Settings → Secrets and variables → Actions → Repository secrets** and add:

| Secret                  | Required | Description                                                                                      |
| ----------------------- | -------- | ------------------------------------------------------------------------------------------------ |
| `CLOUDFLARE_API_TOKEN`  | Yes      | Least-privilege API token created in step 2                                                      |
| `CLOUDFLARE_ACCOUNT_ID` | Yes      | Cloudflare Account ID from step 1                                                                |
| `CUSTOM_DOMAIN`         | No       | Custom hostname (e.g. `bubblychinese.academy`) once the zone is active on Cloudflare             |
| `INQUIRY_TO_EMAIL`      | No       | Verified Cloudflare destination email address; attaches a `send_email` binding (`INQUIRY_EMAIL`) |
| `INQUIRY_WEBHOOK_URL`   | No       | Optional webhook URL (e.g. Discord/Slack/n8n) notified on `/api/inquiry` submissions             |
| `TURNSTILE_SECRET_KEY`  | No       | Optional Cloudflare Turnstile secret for server-side inquiry verification                        |

Optionally, under **Repository variables**, you can override `SITE_URL`, `STAGING_SITE_URL`, `VITE_APP_URL`, `INQUIRY_FROM_EMAIL` (sender address on your Cloudflare Email Service domain, e.g. `Bubbly Chinese <hello@bubblychinese.academy>`; defaults to `noreply@bubblychinese.academy`), `VITE_CALENDLY_INTRO_URL`, or `VITE_CALENDLY_CLASS_URL` (defaults to `https://bubblychinese.academy` and `https://app.bubblychinese.academy`).

### 4. Enabling Inquiry Emails with Cloudflare Email Service

Cloudflare Workers Free Tier supports sending inquiry emails for free when sending to a verified destination address in your Cloudflare account:

1. Onboard your custom domain (e.g. `bubblychinese.academy`) onto Cloudflare and enable **Email Service / Email Sending** (Cloudflare configures SPF/DKIM/DMARC records automatically).
2. In the Cloudflare dashboard under **Email → Email Routing → Destination addresses**, add Ines's inbox address and confirm the verification email.
3. Add `INQUIRY_TO_EMAIL` (that verified destination address) and optionally `INQUIRY_FROM_EMAIL` (on your Cloudflare domain, e.g. `Bubbly Chinese <hello@bubblychinese.academy>`) in GitHub Actions **Settings → Secrets and variables → Actions**.
4. Re-run the **Deploy** workflow. `alchemy.run.ts` automatically attaches the `INQUIRY_EMAIL` (`send_email`) binding restricted to that verified destination address.

### 5. Continuous & Manual Deployments

Pushes to `main` automatically run format, lint, typecheck, and Vitest checks before deploying both `staging` (`bubblychinese-website-staging`) and `production` (`bubblychinese-website`).

You can also trigger a single-stage deployment manually:

**Option A — GitHub Actions:**

1. Open the **Actions** tab in GitHub.
2. Select the **Deploy** workflow.
3. Click **Run workflow**, choose the target `stage` (`production` or `staging`), and confirm.

**Option B — Local CLI:**

```bash
pnpm --filter @bubblychinese/web build
CLOUDFLARE_API_TOKEN=... CLOUDFLARE_ACCOUNT_ID=... pnpm --filter @bubblychinese/infra deploy
```

To preview changes without deploying:

```bash
pnpm --filter @bubblychinese/infra plan
```

To tear down deployed resources:

```bash
pnpm --filter @bubblychinese/infra destroy
```

### 6. Optional: Remote Alchemy State Store

By default, `alchemy.run.ts` uses `Alchemy.localState()`, which is stateless across ephemeral CI runners. Before adding custom domains, D1 databases, or KV bindings that require cross-run resource diffing/cleanup, switch `state: Alchemy.localState()` to `Cloudflare.StateStore.state()` and grant the deploy API token permission for Cloudflare Secrets Store.
