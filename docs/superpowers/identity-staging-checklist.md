# Accounts: staging checklist

Work through this after deploying the accounts milestone to staging, and again before the first
production deployment. An empty box means "not checked yet". Any failed item blocks production.

## Before deploying

- [ ] CI is green for the commit, including the browser tests.
- [ ] The deployment was approved.
- [ ] A changed schema has a new migration file. Migrations that staging already has are never edited.

## Checked by command

- [ ] After the deployment, `pnpm test:deployed` passes (`infra/README.md` section 4). It covers the
      public pages with their headers and redirects, the private pages and requests of both portals,
      and that Google accepts both return addresses.
- [ ] `pnpm test:deployed:booking` passes: a visitor books a free call and cancels it. On staging,
      run it after each deployment. In production, plan 04-06 runs it once.

## Checked once, commit `771bda5` (2026-12-22)

- [x] The deployment succeeded and applied `0000_identity.sql`.
- [x] The API has no public address.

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

## Lesson booking and Google Calendar (staging)

- [ ] Set up a separate Google Cloud project for Google Calendar in publishing status **In production**
      (not "Testing", where refresh tokens expire after 7 days), and set `CALENDAR_CLIENT_ID`,
      `CALENDAR_CLIENT_SECRET`, and `CALENDAR_SECRET` in the staging GitHub environment.
- [ ] Set `MAIL_REDIRECT` on staging to an address different from the connected Google account
      (ideally Ines's address with her consent, or an address outside Google). Google sends no
      invitation mail when the guest is the connected account itself.
- [ ] Confirm `0002_lessons.sql` applied on staging.
- [ ] Open **Hours** in the admin portal, enter hours and a Zoom link, connect a test Google
      Calendar, verify the OAuth return finishes in the browser, and choose the lessons calendar.
- [ ] As a visitor, book a trial on `/book/trial`, open the private `/booking#<token>` link (verify
      reloading changes nothing), move it to another time, and cancel it.
- [ ] As a member, book a single lesson and a weekly series. Verify a series sends **one**
      invitation (plus separate invitations only for replacement times), move one lesson, and cancel
      one.
- [ ] Verify all invitation, update, and cancellation emails arrive at `MAIL_REDIRECT`. Check the
      number and appearance of the emails, delivery outside Google, and that event titles and
      descriptions show as plain text (no HTML rendering of names or goals).
- [ ] Change the Zoom link under **Hours** and verify the new link reaches upcoming lessons,
      including individually moved series dates.
- [ ] Add an all-day event on a Google Calendar whose timezone differs from the teaching timezone
      and verify it blocks the right local day.
- [ ] In the Cloudflare dashboard, open the API Worker's metrics and verify CPU time for planning 24
      dates (and initial free-times requests) stays under the 10 ms limit of Workers Free with no
      "exceeded CPU" errors.
- [ ] Before release, inspect stored email addresses in D1 for invisible characters.

## Going back

Deploy the previous commit with the Deploy workflow and `staging_branch`. Keep the database as it is:
migrations only add, so the earlier Workers keep working. Never delete D1 to go back.

## Switching from Calendly to the academy's own booking

In this order, so that nobody books twice or loses a lesson. Ines can only enter anything after the
production deployment. The steps are those of plans 04-05 and 04-06 in `.planning/phases/04-launch/`.

- [ ] The user approves the production deployment, and `pnpm test:deployed` passes against production.
      Nobody can book yet, because no hours are entered.
- [ ] Ines signs in to the admin portal with her Google address.
- [ ] Ines enters her payment details and connects her calendar.
- [ ] Ines closes new bookings in Calendly. Appointments that exist there stay in her Google Calendar,
      so nobody can book over them.
- [ ] Ines enters her hours and her Zoom link.
- [ ] `pnpm test:deployed:booking` passes against production.
- [ ] Ines adds each student and enters lessons that aren't booked yet as an opening balance with
      **Add lessons without an order**.
- [ ] Ines marks free calls and trial lessons that people already had as used, under **Students**.

## Before production

- [ ] The `production` GitHub environment has its own secrets, not copies from staging. The password
      pepper is backed up outside GitHub. Losing it makes every password unusable.
- [ ] Ines's own Google address is `ADMIN_EMAIL`, and she signs in first.
- [ ] Ines has entered her real payment details and timezone in the admin portal.
- [ ] Ines has settled her terms for refunds and withdrawal, and the website shows them.
- [ ] A separate Google client has the production return addresses.
- [ ] If the student sign-in Google project is `bubblychinese` (seen in status "Test" on
      2026-12-23), publish it with branding before production.
- [ ] The production Google Calendar project is in status **In production**, with its own
      `CALENDAR_CLIENT_ID`, `CALENDAR_CLIENT_SECRET`, and `CALENDAR_SECRET` in the `production`
      GitHub environment.
