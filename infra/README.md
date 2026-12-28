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
   - _(Only for the student platform, section 6)_ **Account → D1 → Edit**
3. Create each token and copy it once (Cloudflare will not display it again).

### 3. Configure GitHub Actions Environments, Secrets & Variables

In the GitHub repository, open **Settings → Environments** and allow all repository branches for `staging` using branch rules `*` and `**/*`. Keep `production` limited to the `main` branch. Only deploy trusted branches because their code runs with staging credentials. In **each** environment's secrets, add:

| Secret                  | Required | Description                                                                              |
| ----------------------- | -------- | ---------------------------------------------------------------------------------------- |
| `CLOUDFLARE_API_TOKEN`  | Yes      | Separate least-privilege Account API Token created in step 2 (`staging` or `production`) |
| `CLOUDFLARE_ACCOUNT_ID` | Yes      | Cloudflare Account ID from step 1                                                        |
| `CUSTOM_DOMAIN`         | No       | Custom hostname (e.g. `bubblychinese.academy`) once the zone is active on Cloudflare     |

Avoid repository-level copies of `CLOUDFLARE_API_TOKEN` or `CLOUDFLARE_ACCOUNT_ID` so GitHub Actions never falls back across environments.

Optionally, under **Repository variables**, you can override these addresses:

- `SITE_URL` and `STAGING_SITE_URL`: the website. Without them it uses `CUSTOM_DOMAIN`, or else `https://bubblychinese.academy` in production and the `workers.dev` address on staging.
- `VITE_APP_URL`: the learning app that the website links to, on every stage. Without it the links lead to `https://bubblychinese.academy`, where the app still runs, also with a `CUSTOM_DOMAIN`. Set it before the website takes over that address.

### 4. Continuous & Manual Deployments

Pushes to `main` automatically deploy `staging` after checks, except changes confined to the deploy workflow, `AGENTS.md`, `DESIGN.md` and this README. Other branches deploy only on request.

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

After each deployment, check the stage from the repository root with `pnpm test:deployed`. It only reads: pages, headers, redirects, both portals and the return addresses at Google. Install its browser once with `pnpm --filter @bubblychinese/identity-tests exec playwright install --only-shell chromium`. For staging:

```bash
STAGE=staging \
SITE_URL=https://bubblychinese-website-staging.bubblychinese.workers.dev \
MEMBERS_URL=https://bubblychinese-members-staging.bubblychinese.workers.dev \
ADMIN_URL=https://bubblychinese-admin-staging.bubblychinese.workers.dev \
pnpm test:deployed
```

`pnpm test:deployed:booking` also needs `VISITOR_EMAIL`. It books a free call like a visitor and cancels it, which writes to the stage's calendar and sends two emails. Outside production, any address at `example.com` will do. Allow it ten minutes. If it is killed, cancel the call "Automatic test" in the admin portal under **Lessons**.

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

### 5. Remote Alchemy State Store

Remote stages (`plan`, `deploy`, `destroy`) use `Cloudflare.state()` so resource diffs and custom domains persist across CI runs. Local development (`alchemy dev`) automatically uses `Alchemy.localState()` inside `.alchemy/`.

### 6. Student Platform

Every deployment creates the public website, the student and admin portals, their private API Worker and the D1 database. All values below are required unless noted. If one is missing, the deployment stops before it changes anything.

| Name                                                                                            | Kind     | Description                                                                                                     |
| ----------------------------------------------------------------------------------------------- | -------- | --------------------------------------------------------------------------------------------------------------- |
| `MEMBERS_URL`, `ADMIN_URL`                                                                      | Variable | Exact portal addresses. Needed only without `CUSTOM_DOMAIN`, which gives `members.` or `staging-members.` hosts |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`                                                      | Both     | One OAuth client per stage. Register `/api/auth/callback/google` on both portal addresses                       |
| `CALENDAR_CLIENT_ID`, `CALENDAR_CLIENT_SECRET`                                                  | Both     | OAuth client of the separate calendar project, see below                                                        |
| `MAIL_FROM`                                                                                     | Variable | Sender on a Cloudflare Email domain                                                                             |
| `ADMIN_EMAIL`                                                                                   | Secret   | The address that becomes administrator with its first Google sign-in                                            |
| `MAIL_REDIRECT`                                                                                 | Secret   | Staging only and required there. Receives all mail instead of students                                          |
| `MEMBERS_AUTH_SECRET`, `ADMIN_AUTH_SECRET`, `MAIL_SECRET`, `CALENDAR_SECRET`, `PASSWORD_PEPPER` | Secret   | At least 32 characters each, different per stage. Create each with `openssl rand -base64 32`                    |
| `PASSWORD_PEPPER_PREVIOUS`                                                                      | Optional | The old pepper after a change, until everyone has signed in again                                               |

- `CALENDAR_SECRET` protects the access to Ines's calendar and to her Zoom account. It also signs the private links of visitors. After a change she has to reconnect both on the **Hours** page, and links sent before stop working.
- Back up each `PASSWORD_PEPPER` in a password manager. If it is lost, no password works any more.
- Mail goes through Cloudflare Email Service. The sender's domain must use Cloudflare DNS and be added under **Email Sending**. On Workers Free it only reaches verified destination addresses of the account, so `MAIL_REDIRECT` must be one. Writing to students needs Workers Paid.
- The API has no public address. Only the sites reach it, through a private binding.
- Addresses are checked before anything is created. A staging address in production, or the reverse, stops the deployment.
- Alchemy refuses to delete the production database, so `destroy` fails for production.
- Alchemy applies new files from `apps/api/migrations` before it updates the API. Never edit an applied file.
- Before a production migration that drops or rewrites data, record a restore point. Run `pnpm dlx wrangler d1 time-travel info bubblychinese-db` against the academy's account and keep the bookmark it prints with the release notes. `wrangler d1 time-travel restore bubblychinese-db --bookmark=<bookmark>` brings that state back. It overwrites everything written since. The free plan keeps restore points for seven days.

`pnpm dev` needs none of these values. It runs the public site on port 1337, the student portal on 1338, the admin portal on 1339 and a local database, with throwaway secrets. Google sign-in, Google Calendar and email do not work locally.

#### Google Calendar

Lessons go into a Google Calendar that Ines connects on the **Hours** page of the admin portal. It needs a Google Cloud project separate from the one for sign-in, so its warning and user limit never affect students.

1. Create the project and enable the **Google Calendar API** in it.
2. Under **Google Auth Platform**, choose the audience **External** and set the publishing status to **In production**. In **Testing**, Google ends the connection after seven days.
3. Under **Data access**, add the scopes `calendar.events.owned`, `calendar.freebusy` and `calendar.calendarlist.readonly`.
4. Create one OAuth client of type **Web application** per stage. Its only redirect address is `/api/v1/admin/calendar/callback` on the admin portal, for example `https://admin.bubblychinese.academy/api/v1/admin/calendar/callback`.
5. Save the client as `CALENDAR_CLIENT_ID` (variable) and `CALENDAR_CLIENT_SECRET` (secret) in that stage's GitHub environment.
6. After deploying, open **Hours** as Ines, press **Connect Google Calendar**, tick every box and choose a calendar. Without verification by Google she sees an "unverified app" warning once. Connect staging to a test calendar only.

#### Zoom

By default every booking uses the one Zoom link that Ines enters on the **Hours** page. To give each booking a room of its own, she links her Zoom account there. That needs a private app in her account, which she creates once. It needs no deployment setting. She has to be the owner or an administrator of the Zoom account.

1. In the [Zoom web portal](https://zoom.us/profile/setting), open **Settings**, then **Meeting**. Under **Security**, turn on **Embed passcode in invite link for one-click join**. Otherwise students would be asked for a passcode that they don't have.
2. Sign in to the [Zoom App Marketplace](https://marketplace.zoom.us/) with the same account. Select **Developers** in the lower left corner, which opens **Created Apps**. If it is missing, the account's administrator has to allow **View** and **Edit** for **Server-to-Server OAuth app** under **User Management** > **Roles** > **Role Settings** > **Advanced features**.
3. Select the plus sign next to **Developer**, then **Build an app**. Choose **Server-to-Server OAuth app**, press **Create** and give it a name such as "Bubbly Chinese lessons".
4. Under **Information**, enter a short description, a company name, and a contact name and email address. Zoom needs them to activate the app.
5. Under **Scopes**, press **Add Scopes** and add exactly these two: `meeting:write:meeting:admin` and `meeting:delete:meeting:admin`.
6. Under **Activation**, activate the app. Zoom refuses the access while it isn't active.
7. Under **App credentials**, copy the **Account ID**, **Client ID** and **Client secret**. The account number on the Zoom profile page is something else and doesn't work.
8. On the **Hours** page of the admin portal, paste the three values and press **Link Zoom**. The platform creates a test room and deletes it again, and says what is wrong if that fails.
9. Choose **Own room for each booking**. Students with a booking ahead then get an updated invitation from Google.

Students wait until Ines admits them, so she opens the room from the lesson's Zoom link before it begins. Link staging to the same account only for a short test.
