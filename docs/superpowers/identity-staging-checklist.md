# Accounts: staging checklist

Work through this after deploying the accounts milestone to staging, and again before the first
production deployment. An empty box means "not checked yet". Any failed item blocks production.

## Before deploying

- [ ] CI is green for the commit, including the browser tests.
- [ ] The deployment was approved.
- [ ] A changed schema has a new migration file. Migrations that staging already has are never edited.

## Checked automatically or by request, commit `771bda5` (2026-12-22)

- [x] The deployment succeeded and applied `0000_identity.sql`.
- [x] The website, student portal and admin portal answer. The API has no public address.
- [x] A private API request without a session returns 401.
- [x] Portal pages send `private, no-store` and `noindex`.
- [x] The Google button on both portals reaches Google, and Google accepts both return addresses.

## By hand, on staging

- [ ] Sign in to the admin portal with Google, using the `ADMIN_EMAIL` address. The student list opens.
- [ ] Sign in there with a different Google account. It is refused.
- [ ] Add a test student, create an invitation link and copy it.
- [ ] Open the link on a phone and activate with a password. The profile shows the right name.
- [ ] Sign in on a computer with the same password.
- [ ] Activate a second test student with Google.
- [ ] Create a reset link. It works once, and the old password and old sessions stop working.
- [ ] Suspend a student. Their open page goes back to sign-in. Restore them afterwards.
- [ ] Open an admin address while signed in as a student. It is refused.
- [ ] Order a package on the website's pricing page. The admin portal shows that one order is waiting.
- [ ] Enter test payment details there and copy the payment message. It has the amount, the order number
      and those details.
- [ ] Confirm the payment for a new student and send the invitation link. After activating, the student
      sees the right number of lessons and the last valid day.
- [ ] Correct the lessons once. Both portals show the new number.
- [ ] In the Cloudflare dashboard, open the API Worker's metrics. CPU time for sign-in stays under the
      10 ms limit of Workers Free and there are no "exceeded CPU" errors.
- [ ] Mail: decide how it is sent, then receive one real invitation and one real reset email.

## Going back

Deploy the previous commit with the Deploy workflow and `staging_branch`. Keep the database as it is:
migrations only add, so the earlier Workers keep working. Never delete D1 to go back.

## Before production

- [ ] The `production` GitHub environment has its own secrets, not copies from staging. The password
      pepper is backed up outside GitHub. Losing it makes every password unusable.
- [ ] Ines's own Google address is `ADMIN_EMAIL`, and she signs in first.
- [ ] Ines has entered her real payment details and timezone in the admin portal.
- [ ] Ines has settled her terms for refunds and withdrawal, and the website shows them.
- [ ] A separate Google client has the production return addresses.
