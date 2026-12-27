# Walkthrough on Staging

Use invented people and addresses such as `anna@example.com`. All mail goes to the test inbox. Do at least one part on a phone. For each step, note what didn't work and where you hesitated.

- Website: https://bubblychinese-website-staging.bubblychinese.workers.dev
- Student portal: https://bubblychinese-members-staging.bubblychinese.workers.dev
- Admin portal: https://bubblychinese-admin-staging.bubblychinese.workers.dev

## 1. Ready to start (admin portal)

- [ ] Sign in with Google. Under **Hours**, the calendar shows as connected, and weekly hours and a Zoom link are entered.
- [ ] Under **Orders**, "Payment details" has test details.

## 2. Emails (`MAIL-01..03`)

- [ ] **Students > Add student**, then **Send invitation**. The status changes to "The email was sent." without a reload.
- [ ] The email is in the test inbox, not in spam. Its link opens in a private window and sets up the account with a password.
- [ ] Sign out, then **Forgot your password?**. The email arrives, and the new password works.

## 3. Visitor (`TRIAL-01`, `TRIAL-04`)

- [ ] Book a free call on the website. Google's invitation arrives.
- [ ] Open the private link, move the call, then cancel it. An email arrives for each change.
- [ ] Book a trial lesson the same way and leave it.
- [ ] Order 6 classes on the pricing page under a new name.

## 4. Payment to first lesson (`TRIAL-02`, `TRIAL-03`)

- [ ] Admin: open the order, **Copy payment message**, then confirm the payment.
- [ ] Open the student and send the invitation. Activate it on a phone.
- [ ] Student: the start page shows 6 lessons and the last valid day.
- [ ] Book one lesson. Book weekly lessons with the rest.
- [ ] Move one lesson and cancel another. The number of lessons left is right.
- [ ] Emails: one invitation for the series, one for each change. They read well.
- [ ] Buy a further package in the portal. It appears under "Waiting for your payment" and in the admin portal.

## 5. Ines's day (`TRIAL-03`)

- [ ] **Today** shows what is due.
- [ ] Book, move and cancel a lesson for a student.
- [ ] Add 24 lessons to a student without an order, then plan 24 weekly lessons at once (`TRIAL-05`).
- [ ] Enter a day off under **Hours**. Students can't book that day.
- [ ] Change the Zoom link. Upcoming lessons get the new one.
- [ ] Suspend a student. The student's open page returns to sign-in. Restore the access.

## Walked through on 2026-12-27

Claude, on staging, phone size, invented details: booked a free call, moved it, cancelled it and ordered 6 classes. All of it worked. Google confirmed the booking within a second or two. Whether the emails arrived was not checked. Two test entries remain: one free call on 29 December 2026 at 05:00 Berlin time and one order. The student and admin parts were only covered by the browser tests on a local copy.

## Findings

| #   | Where                | What happened                                                                                                                                                      | Decision             |
| --- | -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------- |
| 1   | Order on a phone     | The header hid the first line of the confirmation                                                                                                                  | Fixed                |
| 2   | Choosing a time      | 01:00 stood under "Morning"                                                                                                                                        | Fixed, now "Night"   |
| 3   | Sending email        | `MAIL_FROM` uses `bubblychinese.academy`, whose DNS is at Namecheap and has no records for Cloudflare Email Service. Emails very likely can't be sent on any stage | Open, needs the user |
| 4   | Production addresses | `bubblychinese.academy` and `admin.bubblychinese.academy` show another app on Firebase                                                                             | Open, needs the user |
