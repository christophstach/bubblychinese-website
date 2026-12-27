---
phase: 03-trial-run-on-staging
status: gaps_found
accepted_by_user: 2026-12-27
verified_at: 2026-12-27
---

# Phase 3: Trial Run on Staging - Verification

The user decided on 2026-12-27 to do no manual tests and to fix errors when they show up in use (D-07, D-08). This file says what was checked and what was not.

| Requirement | Result                          | Evidence                                                                                                                                |
| ----------- | ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| TRIAL-01    | Checked                         | On staging, phone size: booked, moved and cancelled a free call, ordered a package. Browser tests also cover the trial lesson           |
| TRIAL-02    | Accepted, not walked on staging | Browser tests on the built Workers, with a simulated Google                                                                             |
| TRIAL-03    | Accepted, not walked on staging | Same                                                                                                                                    |
| TRIAL-04    | Open                            | Nobody looked at the calendar emails in the test inbox                                                                                  |
| TRIAL-05    | Partly checked                  | No request aborted on staging in 24 hours (1,481 API requests, P99 28.5 ms on Workers Free). Planning 24 lessons was not measured there |
| TRIAL-06    | Checked for what was found      | Findings 1 and 2 of `03-WALKTHROUGH.md` are fixed. 3 and 4 are part of the launch                                                       |

**Carried over to Phase 4:** a look at the first real calendar email, and CPU time after Workers Paid is booked, both without work for the user.
