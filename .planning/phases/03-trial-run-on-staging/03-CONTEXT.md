# Phase 3: Trial Run on Staging - Context

**Gathered:** 2026-12-27
**Status:** Visitor part walked through by Claude. The rest is left out by the user's decision (D-07)

<domain>

## Phase Boundary

Every journey of a visitor, a student and Ines is walked through on staging. Confusing places are fixed or deliberately accepted. No new features.

</domain>

<decisions>

## Implementation Decisions

### Changed on 2026-12-27

- **D-08:** The user wants no manual tests at all. The phase ends with what was checked automatically, and the gaps below are accepted.

- **D-07 (replaces D-01):** The user doesn't want to walk through the journeys now and fixes errors when they show up in use. Claude continues with what needs no sign-in on staging. What nobody has walked through stays marked as open.

### Who walks through

- **D-01:** The user walks through every journey on staging themselves, following `03-WALKTHROUGH.md`. Neither Ines nor an automatic run replaces this.
- **D-02:** The user reports findings in the chat. They are written into `03-WALKTHROUGH.md` and fixed from there.

### Findings

- **D-03:** Small findings (wording, missing links, layout) are fixed without asking. For a change to a flow or a rule, the user sees the options first.

### State of staging

- **D-04:** The user says a Google Calendar is connected on staging. The walkthrough checks it before relying on it.
- **D-05:** No email from Phase 2 has been tested on staging yet. The walkthrough begins with this, so it also covers the first human check of plan 02-04.
- **D-06:** Staging stays on Workers Free for now (decided 2026-12-27). CPU time is measured under its 10 ms limit, and again after the switch.

### Claude's Discretion

- Claude reads CPU time and errors from Cloudflare after the walkthrough, so the user doesn't have to.
- Planning waits for the findings, because there is nothing to plan before them.

</decisions>

<canonical_refs>

## Canonical References

- `03-WALKTHROUGH.md`: the steps and, later, the findings
- `docs/superpowers/identity-staging-checklist.md`: the full checklist, ticked only for what was confirmed
- `.planning/REQUIREMENTS.md`: `TRIAL-01..06`
- `.planning/phases/02-email-to-students/02-04-PLAN.md`: the open checks for email and CPU limit
- `DESIGN.md`, `AGENTS.md`

</canonical_refs>

<deferred>

## Deferred Ideas

None.

</deferred>
