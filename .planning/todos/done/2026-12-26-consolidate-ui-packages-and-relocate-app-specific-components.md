---
created: 2026-12-26T07:37:12Z
promoted_to: Phase 1.1
title: Consolidate UI packages and move app-specific components into their apps
area: ui
files:
  - packages/ui/src/index.ts
  - packages/portal-ui/src/index.ts
  - packages/portal-ui/src/ProfileView.tsx
  - packages/portal-ui/src/DayLeaf.tsx
  - packages/portal-ui/src/SeriesPlanner.tsx
  - apps/admin/src/components
  - apps/members/src/components
  - apps/web/src/components
---

## Problem

UI code is currently split across two workspace packages — `packages/ui` (`@bubblychinese/ui`) and `packages/portal-ui` (`@bubblychinese/portal-ui`) — blurring the boundary between reusable design-system components, shared portal runtime utilities, and app-specific components:

- `packages/portal-ui` contains components that are only used by a single app:
  - `ProfileView.tsx` — used only in `apps/members`
  - `DayLeaf.tsx` (`DayLeaf`, `LessonTime`) — used only in `apps/admin`
  - `SeriesPlanner.tsx` — `SeriesPlanner` is used only in `apps/admin`, `WeekdayChoice` only in `apps/members` (while `createSeriesPlanner` is shared)
- `packages/portal-ui` also re-exports primitives from `@bubblychinese/ui` (`ChoiceField`, `Notice`, `SubmitButton`, `TextField`, etc.) alongside shared portal screens (`AuthForms`, `Activation`, `Settings`, `SignedInPage`, `SignedOutPage`, `LessonList`, `PackageList`, `FocusNotice`, `ChangeNotice`, `LessonsPaused`, `GoogleButton`, `PortalDocument`) and non-UI runtime/client utilities (`client.ts`, `server.ts`, `navigation.ts`, `cached.ts`, `private.ts`, `session.ts`, `lessons.ts`, `messages.ts`, `expiry.ts`, `seo.ts`).
- `packages/ui` should be the single UI package and contain only genuinely reusable components; app-specific components belong directly under their respective `apps/<app>/src/components/` folders.

## Solution

1. Audit every export in `packages/portal-ui` and `packages/ui` by usage across `apps/web`, `apps/members`, and `apps/admin`:
   - Move single-app UI components directly into their owning app (`ProfileView` and `WeekdayChoice` to `apps/members/src/components/`, `DayLeaf`/`LessonTime` and `SeriesPlanner` to `apps/admin/src/components/`, and review single-app components in `packages/ui` such as `TimezoneField`, `Card`, `SectionHeader`, `Accordion` to decide whether they are reusable design-system primitives or app-specific).
   - Move genuinely reusable multi-app UI components and styles into `packages/ui` so there is only one UI package.
   - Separate non-UI shared client/server/session/navigation utilities out of UI folders (either into a dedicated non-UI shared package or per-app where only one app needs them) and remove redundant re-exports of `@bubblychinese/ui`.
2. Remove `packages/portal-ui` once emptied (or rename/narrow it if non-UI portal runtime code remains shared), update `package.json` dependencies, imports, tests, and `AGENTS.md`.
3. Verify with `pnpm check` and `pnpm test:identity`.
