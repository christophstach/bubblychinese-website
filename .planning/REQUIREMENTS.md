# Requirements: Bubbly Chinese Academy

**Defined:** 2026-12-26
**Core Value:** A student does everything in the portal, never enters what we already know, and arrives exactly where they wanted to go after signing in.

## v1 Requirements

### Packages

Built in pull request #20.

- [x] **PACK-01**: A signed-in student orders the next package in the portal without typing their name or email
- [x] **PACK-02**: A student sees each unpaid order in the portal with the amount and how to pay

### Navigation

- [x] **NAV-01**: A student can open the portal's sign-in from every page of the website, on phone and desktop
- [x] **NAV-02**: A student who opens a portal page while signed out arrives at that page after signing in with a password
- [x] **NAV-03**: The same works when they sign in with Google
- [x] **NAV-04**: A student whose session has ended returns to the page they were on after signing in again

### Start Page

- [x] **HOME-01**: A student sees their next lesson, with its time and Zoom link, on the first page after signing in
- [x] **HOME-02**: A student sees there how many lessons are left and until when they are valid
- [x] **HOME-03**: A student sees there which payments are open
- [x] **HOME-04**: A student can go from there directly to booking a lesson or buying a package

### Email

- [ ] **MAIL-01**: A student receives their invitation by email and can activate their account with it
- [ ] **MAIL-02**: A student receives a password link by email after asking for one
- [ ] **MAIL-03**: Staging sends mail only to the test inbox, never to real people
- [x] **MAIL-04**: A visitor can read in the privacy policy that Cloudflare sends the emails and which data it receives

### Cost Protection

- [ ] **COST-01**: Cloudflare stops the account's Workers when their usage charges reach the agreed limit, and sends a warning email before
- [ ] **COST-02**: The account owner gets an email when usage charges of all products together pass a small amount
- [ ] **COST-03**: A single request that runs away is stopped at a small CPU limit set in the code
- [x] **COST-04**: The platform sends no more than a fixed number of emails a day, and Ines sees when that number is reached

### Trial Run

On staging, following `docs/superpowers/identity-staging-checklist.md`.

- [ ] **TRIAL-01**: A visitor can order a package and book, move and cancel a call or trial lesson without getting stuck
- [ ] **TRIAL-02**: A student can go from the invitation to a booked, moved and cancelled lesson without getting stuck
- [ ] **TRIAL-03**: Ines can do her daily work in the admin portal: invite, confirm payments, manage lessons and hours
- [ ] **TRIAL-04**: Calendar invitations, changes and cancellations reach the test inbox and read well
- [ ] **TRIAL-05**: No request is aborted for using too much CPU time, including sign-in and planning 24 lessons
- [ ] **TRIAL-06**: Every confusing place found in these runs is fixed or deliberately accepted

### Launch

- [ ] **LIVE-01**: Production has its own secrets and Google projects, and the password pepper is backed up outside GitHub
- [ ] **LIVE-02**: Ines signs in to production with her own Google address and has entered her payment details, hours and Zoom link
- [ ] **LIVE-03**: A visitor can read the terms for refunds and withdrawal on the website
- [ ] **LIVE-04**: Existing students find their remaining lessons in the portal, and Calendly takes no new bookings
- [ ] **LIVE-05**: A visitor can book a free call on the production website and cancel it again
- [ ] **LIVE-06**: A student receives an invitation from production at their own email address, outside the spam folder

## v2 Requirements

### Performance

- **PERF-01**: The website reaches at least 95 for performance in Lighthouse (last measured 77–84 on a slow server)

## Out of Scope

| Feature                                              | Reason                                                       |
| ---------------------------------------------------- | ------------------------------------------------------------ |
| Online payment                                       | Ines confirms each payment by hand                           |
| Other teachers, staff or further roles               | Ines works alone                                             |
| Feature flags or toggles                             | Unfinished work stays on its branch                          |
| Resend or another separate mail provider             | Cloudflare already sends the mail                            |
| Recognising signed-in students on the public website | Its pages are finished files that look the same for everyone |
| Linking website bookings to students automatically   | Anyone can type any address, so Ines only gets a hint        |

## Traceability

| Requirement | Phase   | Status   |
| ----------- | ------- | -------- |
| PACK-01     | Phase 1 | Complete |
| PACK-02     | Phase 1 | Complete |
| NAV-01      | Phase 1 | Complete |
| NAV-02      | Phase 1 | Complete |
| NAV-03      | Phase 1 | Complete |
| NAV-04      | Phase 1 | Complete |
| HOME-01     | Phase 1 | Complete |
| HOME-02     | Phase 1 | Complete |
| HOME-03     | Phase 1 | Complete |
| HOME-04     | Phase 1 | Complete |
| MAIL-01     | Phase 2 | Pending  |
| MAIL-02     | Phase 2 | Pending  |
| MAIL-03     | Phase 2 | Pending  |
| MAIL-04     | Phase 2 | Complete |
| COST-01     | Phase 2 | Pending  |
| COST-02     | Phase 2 | Pending  |
| COST-03     | Phase 2 | Pending  |
| COST-04     | Phase 2 | Complete |
| TRIAL-01    | Phase 3 | Pending  |
| TRIAL-02    | Phase 3 | Pending  |
| TRIAL-03    | Phase 3 | Pending  |
| TRIAL-04    | Phase 3 | Pending  |
| TRIAL-05    | Phase 3 | Pending  |
| TRIAL-06    | Phase 3 | Pending  |
| LIVE-01     | Phase 4 | Pending  |
| LIVE-02     | Phase 4 | Pending  |
| LIVE-03     | Phase 4 | Pending  |
| LIVE-04     | Phase 4 | Pending  |
| LIVE-05     | Phase 4 | Pending  |
| LIVE-06     | Phase 4 | Pending  |

**Coverage:**

- v1 requirements: 30 total
- Mapped to phases: 30
- Unmapped: 0 ✓

---

_Requirements defined: 2026-12-26_
_Last updated: 2026-12-26 after choosing Workers Paid instead of Resend_
