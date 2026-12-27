---
phase: "2"
slug: "email-to-students"
status: draft
nyquist_compliant: false
wave_0_complete: false
created: "2026-12-27"
---

# Phase 2 — Validation Strategy

## Test Infrastructure

| Property           | Value                                                                     |
| ------------------ | ------------------------------------------------------------------------- |
| Framework          | Vitest 5 and Playwright                                                   |
| Quick run command  | `pnpm --filter @bubblychinese/api exec vitest run tests/schedule.test.ts` |
| Full suite command | `pnpm check && pnpm test:identity`                                        |

## Sampling Rate

- **After every task commit:** the affected test files
- **After every plan wave:** `pnpm typecheck && pnpm lint` and the changed workspaces' tests
- **Before verification:** the full suite

## Verification Map

The map from requirements to tests is in `02-RESEARCH.md` under "Validation Architecture".

## Wave 0 Requirements

- [ ] `apps/api/tests/mailLimit.test.ts` — COST-04, written together with the limit

## Manual-Only Verifications

| Behavior                              | Requirement               | Why Manual                          |
| ------------------------------------- | ------------------------- | ----------------------------------- |
| Spending limit and budget alert exist | COST-01, COST-02          | Only the account owner can set them |
| Real mail arrives in the test inbox   | MAIL-01, MAIL-02, MAIL-03 | Needs the deployed staging platform |
