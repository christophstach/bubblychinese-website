# Bubbly Chinese Platform Roadmap & Design Decisions

This document preserves the product brainstorming decisions, visual identity direction, photography guidance, and multi-subdomain monorepo roadmap for evolving `bubblychinese-website` into a full Mandarin learning platform.

## 1. Visual Identity & Design Principles

- **Warm Boba Palette (Zero Teal UI Chrome):** Keep the sunlit warm cream (`#fffbf3`), honey cream (`#fff1db`), warm espresso (`#351f14`), juicy coral (`#d8392b`), sunny mango (`#ffc940` / `#ffd86b`), blush peach (`#ff9c8f`), and fresh matcha (`#3ba368`) tokens defined in `packages/ui/src/tokens.css`. Only Ines's wardrobe introduces blue/teal hues.
- **Typography & Mascot:** Pair `Fraunces Variable` (`SOFT 100`, `WONK 1`, including italic weights) and `Plus Jakarta Sans Variable` with the `BobaMascot` SVG sprite and subtle floating pastel bubbles.
- **Ultra-Minimal Homepage (`/`):**
  - Keep the homepage focused above the fold: sticky header, twin-Ines desk hero, scannable 5-item feature strip (`Chinese Courses`, `Reading Web App`, `Beginner Package`, `Resources`, `Student Login`), and a soft honey-wave transition directly into `SiteFooter` — **no redundant bottom `BookingCta` banner on `/`** (while `BookingCta` remains on `/courses`, `/pricing`, and `/about`).
  - On mobile/tablet (`< 1024px`), render the 5 feature items as a warm, tactile **2-column bubbly bento card grid** (with the 5th item spanning cleanly across both columns) rather than a plain flat vertical list, and place hero copy + stacked CTAs above the side-by-side twin-Ines desk visual so text never overlaps portraits.
  - Student testimonials (`TESTIMONIALS`) live on `/about` so social proof stays live and indexable without overloading `/`.

## 2. Photography & Future Studio Shoot Checklist

Current hero cutouts in `apps/web/src/assets/images/hero/` use temporary clean composites derived from Ines's existing photos (`ines-portrait.jpg` and her custom-tailored Hoi An teal blazer photo). When shooting final high-resolution studio portraits:

1. **Lighting & color:** Use soft warm indoor lighting so the teal blazer stays rich rather than fluorescent/electric cyan and pairs naturally with warm cream backgrounds.
2. **Locked tripod framing:** Shoot both outfits (traditional qipao on left, teal blazer + terracotta top on right) from the exact same camera position, height, and white balance.
3. **Gaze & negative space:** Have Ines turn naturally ~35° toward the opposite side in each frame so both personas face each other across the headline, leaving unobstructed elbows and generous negative space in the center.

## 3. Terminology & Pre-Launch Routing

- Primary offerings use **Courses** (`/courses`) rather than **Classes** (`/classes`).
- Because the site has not officially launched yet, pre-launch legacy 308 route redirects (`LEGACY_ROUTE_REDIRECTS` / `buildLegacyRouteRedirect`) were removed completely; trailing-slash normalization remains active.
- Unbuilt features (`Resources`, `Student Login`, and future `Blog`) use accessible non-interactive `"Soon"` status cards rather than dead `#` links until their backing implementations ship.

## 4. Multi-App Monorepo & Subdomain Architecture

The pnpm workspace (`apps/*`, `packages/*`, `infra`) and Alchemy Cloudflare Workers stack (`infra/src/alchemy.run.ts`) are organized to host dedicated apps on single-level subdomains (compatible with Cloudflare Free Tier Universal SSL):

| Surface             | Production Host               | Staging Host                          | Responsibility                                                                                              |
| ------------------- | ----------------------------- | ------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Marketing & Booking | `bubblychinese.academy`       | `staging.bubblychinese.academy`       | `apps/web`: Landing page, `/courses`, `/pricing`, `/about`, native 1-on-1 booking, `/blog`, `/resources`    |
| Learning App        | `app.bubblychinese.academy`   | `staging-app.bubblychinese.academy`   | `apps/app`: Existing graded reading & interactive exercise web app + student portal                         |
| Tutor Studio        | `admin.bubblychinese.academy` | `staging-admin.bubblychinese.academy` | `apps/admin`: Ines admin area (availability, bookings, student roster, package credits, notes, content CMS) |

Shared packages to introduce across phases:

- `packages/ui`: `@bubblychinese/ui` shared design tokens, components, and `BobaMascot` across `web`, `app`, and `admin`.
- `packages/db`: Cloudflare D1 schema + Drizzle ORM migrations (users, sessions, availability slots, bookings, package credits, exercises, blog posts).
- `packages/auth`: Cross-subdomain HttpOnly cookie sessions scoped to `.bubblychinese.academy` (and staging domain equivalents).
- `packages/domain`: Shared TypeScript/Effect validation schemas for bookings, packages, and exercises.

## 5. Phased Implementation Plan

1. **Phase 1 — Marketing Redesign & `/courses` Migration (`apps/web`):**
   - Implement the ultra-minimal twin-Ines desk hero, 5-item bubbly feature strip (desktop 5-column strip + mobile 2-column bento grid), omit bottom `BookingCta` on `/`, move student testimonials to `/about`, migrate `/classes` → `/courses`, and remove legacy redirects.
2. **Phase 2 — Learning App Merge & Stateful Cloudflare Infra (`apps/app`, `packages/db`, `infra`):**
   - **Completed prerequisite:** Migrated `infra/src/alchemy.run.ts` from `Alchemy.localState()` to `Cloudflare.state()` so D1/R2 IDs and domain bindings persist across CI runs (`CLOUDFLARE_API_TOKEN` must include **Account → Workers Secrets Store → Edit**).
   - Merge the existing Learning App codebase into `apps/app`, align UI via `@bubblychinese/ui`, provision Cloudflare D1 and R2 (audio, worksheets, video assets), and deploy `app.bubblychinese.academy` / `staging-app.bubblychinese.academy`.
3. **Phase 3 — Shared Auth, Student Login & Exercise Tracking (`packages/auth`, `apps/app`, `apps/web`):**
   - Add cross-subdomain authentication (`Student Login`), connect student accounts to reading/listening exercises and shared lesson materials, and launch `/resources` for worksheets and vocabulary packs.
4. **Phase 4 — Native Direct Booking & Ines Admin Area — Drop Calendly (`apps/admin`, `apps/web`, `packages/domain`):**
   - Build `apps/admin` (`admin.bubblychinese.academy`) for Ines to configure weekly availability, blackout dates, student accounts, lesson package credits (6 / 10 / 24 classes), and shared notes.
   - Build first-party slot selection & booking directly on `apps/web` backed by D1, Cloudflare Email Service (`INQUIRY_EMAIL`) confirmations/reminders, and optional calendar/Zoom sync.
   - Remove `VITE_CALENDLY_*` environment variables and external Calendly links completely.
5. **Phase 5 — Blog & Self-Paced Video Courses (`apps/web`, `apps/app`, `apps/admin`):**
   - Launch `/blog` managed via `apps/admin` (or MDX) and deliver the `Beginner Package (From 0 to 1)` self-paced video curriculum paired with interactive exercises in `apps/app`.
