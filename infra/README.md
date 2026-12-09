# Infrastructure (`@bubbly/infra`)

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
   - _(Optional, for future D1 database)_ **Account → D1 → Edit**
3. Under **Account Resources**, scope the token strictly to the Bubbly Chinese Academy account.
4. Create the token and copy it once (Cloudflare will not display it again).

### 3. Configure GitHub Actions Secrets

In the GitHub repository, open **Settings → Secrets and variables → Actions → Repository secrets** and add:

| Secret                  | Required | Description                                                                          |
| ----------------------- | -------- | ------------------------------------------------------------------------------------ |
| `CLOUDFLARE_API_TOKEN`  | Yes      | Least-privilege API token created in step 2                                          |
| `CLOUDFLARE_ACCOUNT_ID` | Yes      | Cloudflare Account ID from step 1                                                    |
| `CUSTOM_DOMAIN`         | No       | Custom hostname (e.g. `bubblychinese.academy`) once the zone is active on Cloudflare |

Optionally, under **Repository variables**, you can override `SITE_URL` or `VITE_APP_URL` (defaults to `https://bubblychinese.academy` and `https://app.bubblychinese.academy`).

### 4. Trigger the First Manual Deployment

Deployments are **manual-only** by default — pushes to `main` run CI checks only and never deploy automatically.

**Option A — GitHub Actions (recommended):**

1. Open the **Actions** tab in GitHub.
2. Select the **Deploy** workflow.
3. Click **Run workflow**, choose the target `stage` (`production` or `staging`), and confirm.

**Option B — Local CLI:**

```bash
pnpm --filter @bubbly/web build
CLOUDFLARE_API_TOKEN=... CLOUDFLARE_ACCOUNT_ID=... pnpm --filter @bubbly/infra deploy
```

To preview changes without deploying:

```bash
pnpm --filter @bubbly/infra plan
```

To tear down deployed resources:

```bash
pnpm --filter @bubbly/infra destroy
```
