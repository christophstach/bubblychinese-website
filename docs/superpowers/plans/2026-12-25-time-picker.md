# Time Picker Implementation Plan

**Goal:** Replace the day, hour and start steps with common times and a timeline.

**Architecture:** Pure time logic in `packages/ui/src/time.ts`, the state in `createTimeChoice`, the timeline in its own component around a native range input. The forms only pass the lesson's length.

**Spec:** `docs/superpowers/specs/2026-12-25-time-picker-design.md`

## Review focus

- The hidden present time of a moving lesson must not split a free stretch in two.
- A start that is repeated when the clocks change keeps its own label.
- A day that opens by itself must not clear a message about the present choice.
- Dragging must not move the timeline by changing the list above it.
- Nothing free within the search keeps the first month and offers the next one.

## Tasks

- [x] **1. Time logic.** `runsOf(starts): Range[]` and `commonStarts(starts, runs, timezone): number[]` replace `hoursOn`. Tests in `apps/members/tests/time.test.ts`.
- [x] **2. State.** `createTimeChoice({ minutes, ... })` without `hour`, opening the first free day and month. Tests in `apps/members/tests/lessons.dom.test.tsx`.
- [x] **3. Screen.** `TimePicker`, new `Timeline`, styles, and `minutes` from each form. DOM tests for the short list, slider keys, buttons and timezone.
- [x] **4. Journeys and docs.** Update `tests/identity/lessons.spec.ts` and `DESIGN.md`. Check desktop and phone in a browser. Run `pnpm check` and `pnpm test:identity`.
