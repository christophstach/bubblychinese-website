# Requirements: Bubbly Chinese Academy

**Defined:** 2026-12-26
**Core Value:** A student does everything in the portal, never enters what we already know, and arrives exactly where they wanted to go after signing in.

## v1 Requirements

### Packages

Built in pull request #20.

- [ ] **PACK-01**: A signed-in student orders the next package in the portal without typing their name or email
- [ ] **PACK-02**: A student sees each unpaid order in the portal with the amount and how to pay

### Navigation

- [ ] **NAV-01**: A student can open the portal's sign-in from every page of the website, on phone and desktop
- [ ] **NAV-02**: A student who opens a portal page while signed out arrives at that page after signing in with a password
- [ ] **NAV-03**: The same works when they sign in with Google
- [ ] **NAV-04**: A student whose session has ended returns to the page they were on after signing in again

### Start Page

- [ ] **HOME-01**: A student sees their next lesson, with its time and Zoom link, on the first page after signing in
- [ ] **HOME-02**: A student sees there how many lessons are left and until when they are valid
- [ ] **HOME-03**: A student sees there which payments are open
- [ ] **HOME-04**: A student can go from there directly to booking a lesson or buying a package

### Email

- [ ] **MAIL-01**: A student receives their invitation by email and can activate their account with it
- [ ] **MAIL-02**: A student receives a password link by email after asking for one
- [ ] **MAIL-03**: Staging sends mail only to the test inbox, never to real people
- [ ] **MAIL-04**: A visitor can read in the privacy policy that Resend sends the emails and which data it receives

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

## v2 Requirements

### Performance

- **PERF-01**: The website reaches at least 95 for performance in Lighthouse (last measured 77–84 on a slow server)

## Out of Scope

| Feature                                              | Reason                                                       |
| ---------------------------------------------------- | ------------------------------------------------------------ |
| Online payment                                       | Ines confirms each payment by hand                           |
| Other teachers, staff or further roles               | Ines works alone                                             |
| Feature flags or toggles                             | Unfinished work stays on its branch                          |
| Paid Cloudflare Workers plan                         | The cost was refused                                         |
| Recognising signed-in students on the public website | Its pages are finished files that look the same for everyone |
| Linking website bookings to students automatically   | Anyone can type any address, so Ines only gets a hint        |

## Traceability

| Requirement | Phase | Status |
| ----------- | ----- | ------ |

**Coverage:**

- v1 requirements: 25 total
- Mapped to phases: 0
- Unmapped: 25 ⚠️

---

_Requirements defined: 2026-12-26_
_Last updated: 2026-12-26 after initial definition_
