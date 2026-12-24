# Lesson Booking Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Members and visitors book, move and cancel lessons on the academy's own sites against Ines's Google Calendar, and Calendly disappears.

**Architecture:** The private API Worker owns bookings in D1. A booking first holds its time and lessons in one database step together with a calendar job. The same request then runs that job against Google, and the one-minute schedule retries it. Google sends the invitations.

**Tech Stack:** Node 24, pnpm 12, SolidJS 2, TanStack Solid Router 2, Vite 8, Effect 4, D1, Drizzle, Miniflare, Vitest 5, Playwright, Google Calendar API v3 through `fetch` (no new dependency).

**Spec:** [Lesson booking design](../specs/2026-12-23-lesson-booking-design.md), which extends the [platform design](../specs/2026-12-22-bubbly-chinese-platform-design.md)

## Global Constraints

- The rules in `AGENTS.md` apply: no feature toggles, one administrator, zero lint warnings, English copy, `.bc-*` classes, stable control IDs, no hand-edited `routeTree.gen.ts`.
- Work on `feat/lesson-booking`. Merge only after Task 12. Every deployment needs the user's yes.
- Workers Free per run: 10 ms CPU, 50 outgoing requests, 50 D1 queries. One `db.batch()` counts as one query. A statement takes at most 100 bound values.
- Migrations `0000` and `0001` are live. All new tables go into `0002_lessons.sql`, which is frozen once staging has it.
- Lesson lengths: call 30 minutes, trial and lesson 50 minutes. Gap 15 minutes. Start times every 5 minutes. At most 24 lessons per booking.
- Defaults Ines can change: 24 hours' notice, 16 weeks ahead, 24-hour cancellation window.
- Outside production the only event guest is `MAIL_REDIRECT`. Without it, events have no guest.
- Times are UTC milliseconds in the API and database, with an IANA timezone beside them.
- API answers never show whether an email address is known.
- Each task runs `pnpm check` before its commit. Commits carry no attribution lines.

## Review Focus

- An email scanner opens the visitor's private link: opening it must change nothing. Only a pressed button does. (Task 8)
- A student's Monday evening in New York is Ines's Tuesday morning: the weekday belongs to the student and the hours to Ines. (Task 9)
- Ines teaches past midnight: hours ending at 24:00 followed by hours from 00:00 must allow a lesson across midnight. (Task 3)
- A page stays open for an hour and the chosen time is gone: the form keeps what was typed and loads fresh times. (Task 8)
- A name or goal contains HTML: Google shows event descriptions as HTML, so it must appear as plain text. (Task 5)

## Decisions

- **A calendar job is a row, not a retry loop.** Every Google write has a job with a fixed event ID and a deadline. The request runs it at once. The schedule picks up what is left.
- **A held slot is its own row.** During a move a lesson holds two slots. A database trigger rejects overlaps, so no code path can skip the check.
- **Free times travel as ranges of possible starts.** The browser cuts them into five-minute steps, which keeps the API within its CPU limit.
- **The visitor's link is computed, not stored.** It is the lesson ID plus an HMAC made with `CALENDAR_SECRET`. A retry can therefore write the same link again. The lesson's state ends its use.
- **Series dates are recomputed by the server.** The browser sends the weekly rule and the chosen starts. Starts on the rule belong to the repeating event. Other starts are replacements with their own event. Dates on the rule without a start are skipped.
- **Trial payments, later payments, waivers and later packages share one table,** `settlements`, with one row per lesson. `payments` stays for orders.

## Files

| Path                                                                   | Responsibility                                                |
| ---------------------------------------------------------------------- | ------------------------------------------------------------- |
| `packages/contracts/src/booking.ts`                                    | Constants and plain types, free of Effect                     |
| `packages/contracts/src/lessons.ts`                                    | Schemas and API groups for lessons, rules and calendar        |
| `apps/api/src/schema/lessons.ts`, `migrations/0002_lessons.sql`        | Tables and triggers                                           |
| `apps/api/src/rules.ts`                                                | Read and save booking rules                                   |
| `apps/api/src/availability.ts`                                         | Pure calculation of possible starts                           |
| `apps/api/src/weekly.ts`                                               | Pure expansion of a weekly rule                               |
| `apps/api/src/calendar/{google,connection,events,jobs,watch}.ts`       | HTTP client, OAuth, event bodies, job runner, reconciliation  |
| `apps/api/src/{lessons,lessonChanges,attendance,guests,attention}.ts`  | Book, move and cancel, mark and settle, visitors, Ines's list |
| `packages/ui/src/components/TimePicker.tsx`, `packages/ui/src/time.ts` | Day and time choice, timezone texts, for all three sites      |
| `packages/portal-ui/src/{LessonList,SeriesPlanner}.tsx`                | Shared by students and Ines                                   |

---

### Task 1: Try the repeating event on a real calendar

A throwaway check. Nothing from it is committed except the findings. Tasks 2 to 5 may start while it waits for accounts. Task 9 may not.

**Needs from the user:** a Google test account, a Google Cloud project for the calendar set to **In production** with the Calendar API enabled, and an email address outside Google.

- [ ] **Step 1:** In the scratch directory, write a script that signs in through a local callback with the scopes `calendar.events.owned`, `calendar.freebusy` and `calendar.calendarlist.readonly`. Read the client ID and secret from environment variables. Print no tokens.
- [ ] **Step 2:** Create a weekly event with a chosen ID, `RRULE:FREQ=WEEKLY;BYDAY=TU;UNTIL=…`, one `EXDATE`, timezone `Europe/Berlin`, one guest outside Google and `sendUpdates=all`. Let it cross the clock change on 28 March 2027. Expected: one invitation, the skipped date missing, 10:00 local time on both sides.
- [ ] **Step 3:** Move one date, then cancel another. Expected: one notice each, other dates unchanged, instance ID equal to `<eventId>_<original start as YYYYMMDDTHHMMSSZ>`.
- [ ] **Step 4:** Move one later date, then end the old event before it by changing `UNTIL`, and create a new event from there. Record whether the individually moved date survives, and how many notices the guest gets.
- [ ] **Step 5:** Create the same event ID twice. Expected: the second answer is 409. Query free/busy over 112 days and record whether Google accepts the range.
- [ ] **Step 6:** Add a "Calendar findings" section to this plan and commit `Record how Google handles repeating events`. If steps 2 or 3 differ from the expectation, stop and return to the design with the user.

### Task 2: Tables and overlap rule

**Files:** Create `packages/contracts/src/booking.ts`, `apps/api/src/schema/lessons.ts`, `apps/api/migrations/0002_lessons.sql`. Modify `apps/api/src/schema/orders.ts`, `apps/api/src/packages.ts`, `packages/contracts/{package.json,src/index.ts}`. Test `apps/api/tests/lessons.schema.test.ts`, `apps/api/tests/payments.test.ts`.

**Produces:**

```ts
export const LESSON_MINUTES = { call: 30, trial: 50, lesson: 50 } as const;
export type LessonKind = keyof typeof LESSON_MINUTES;
export const GAP_MS = 15 * 60_000;
export const STEP_MS = 5 * 60_000;
export const MAX_SERIES = 24;
// packages.ts: Entry gains `lessonId?: string` and the kinds "reserve" | "release" | "consume"
```

| Table                 | Holds                                                                                                                                                                                                                                                                                                    |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `lessons`             | kind, `student_id` or `contact_id` (exactly one), start, end, timezone, `cutoff_hours`, goals, `payment_method`, `series_id`, `package_id`, `event_id`, `occurrence_at` (original start in a repeating event), state `holding`/`booked`/`cancelled`/`failed`, outcome `attended`/`missed`/`late` or null |
| `slots`               | lesson, series, start, end                                                                                                                                                                                                                                                                               |
| `calendar_jobs`       | kind, lesson or series, payload, state `queued`/`done`/`failed`/`unclear`, retries, next attempt, lease, deadline                                                                                                                                                                                        |
| `calendar_connection` | at most one row: Google account, calendar ID and name, sealed refresh token, state, last check                                                                                                                                                                                                           |
| `settlements`         | one per lesson: `payment`, `package` or `waiver`, amount, currency, method, day, reason                                                                                                                                                                                                                  |
| `introductions`       | email key and kind (unique together), optional lesson                                                                                                                                                                                                                                                    |
| `attention`           | kind, lesson, details, seen, resolved. One open row per kind and lesson                                                                                                                                                                                                                                  |

- [ ] **Step 1:** Write failing tests: a slot starting 14 minutes after another ends is rejected and one at 15 minutes is accepted, in both directions and for 30 and 50 minutes; a lesson may overlap its own second slot; two slots of one series may overlap; a lesson with both or neither of student and contact is rejected; a second `consume` for one lesson is rejected; applying `0002` keeps the packages and entries from `0001`.
- [ ] **Step 2:** Run `pnpm --filter @bubblychinese/api test lessons.schema`. Expected: FAIL, no such table.
- [ ] **Step 3:** Add the schema, generate the migration with `drizzle-kit generate --name lessons` and add the trigger by hand. Its message starts with `constraint failed`, so `commitOnce` already turns it into `Conflict`:

```sql
CREATE TRIGGER slots_apart BEFORE INSERT ON slots
WHEN EXISTS (SELECT 1 FROM slots s WHERE s.lesson_id<>NEW.lesson_id
  AND (s.series_id IS NULL OR NEW.series_id IS NULL OR s.series_id<>NEW.series_id)
  AND s.starts_at<NEW.ends_at+900000 AND s.ends_at+900000>NEW.starts_at)
BEGIN SELECT RAISE(ABORT, 'constraint failed: slot taken'); END;
```

- [ ] **Step 4:** Add `credit_entries.lesson_id`. `reserve` counts -1, `release` +1 and `consume` 0, so the existing sum stays the number that can be booked. Test: reserve then consume lowers `available` by exactly one.
- [ ] **Step 5:** Run the API tests. Expected: PASS. Commit `Add lesson tables that reject overlapping times`.

### Task 3: Hours, rules and possible starts

**Files:** Create `packages/contracts/src/lessons.ts`, `apps/api/src/{rules,availability}.ts`, `apps/admin/src/routes/hours.tsx`, `apps/admin/src/components/HoursForm.tsx`. Modify `apps/api/src/{academyTime,http}.ts`, `packages/contracts/src/api.ts`, `packages/portal-ui/src/SignedInPage.tsx` (add **Hours** to the admin navigation). Test `apps/api/tests/{availability,academyTime,rules}.test.ts`, `apps/admin/tests/hours.dom.test.tsx`.

**Produces:**

```ts
export interface Hours { from: string; to: string } // "18:00", "24:00"
export interface BookingRules {
  weekly: readonly (readonly Hours[])[]; // seven days, Monday first, in the teaching timezone
  exceptions: readonly { day: string; hours: readonly Hours[] }[]; // no hours = day off
  noticeHours: number; weeksAhead: number; cutoffHours: number; zoomUrl: string;
}
export interface Range { from: number; to: number }
readRules(env: ApiEnv): Promise<BookingRules>
saveRules(env: ApiEnv, actor: Me, input: BookingRules): Promise<BookingRules>
instantsOf(day: string, time: string, timezone: string): number[] // none, one or two
openHours(rules: BookingRules, timezone: string, range: Range): Range[]
possibleStarts(open: readonly Range[], busy: readonly Range[], minutes: number): Range[]
```

Endpoints: `GET` and `PATCH /api/v1/admin/hours`. The rules are one JSON value in `settings` under `booking`.

- [ ] **Step 1:** Write failing tests for `possibleStarts` with hours 10:00–12:00 and 50 minutes: nothing busy gives starts 10:00–11:10; busy 10:00–10:50 gives a first start at 11:05; busy from 12:00 gives a last start at 10:55; two busy ranges that touch never double the gap.
- [ ] **Step 2:** Write failing tests for `openHours`: `22:00–24:00` followed by `00:00–02:00` join into one range, so 23:30 is a possible start; a day off removes that day only; exceptional hours replace the weekly ones; both Berlin clock changes in 2027 (28 March, 31 October).
- [ ] **Step 3:** Write failing tests for `instantsOf` in Berlin: `2027-03-28 02:30` gives none, `2027-10-31 02:30` gives two, `2027-06-01 10:00` gives `08:00Z`.
- [ ] **Step 4:** Implement. Keep one `Intl.DateTimeFormat` per timezone in a module-level map, because creating them uses most of the CPU time.
- [ ] **Step 5:** Write failing tests for the rules: overlapping or reversed hours, a Zoom link without `https:`, notice outside 0–336, weeks outside 1–52 and a cutoff outside 0–168 are refused; members get 403.
- [ ] **Step 6:** Implement the endpoints and the form. DOM test: Ines adds two ranges to one day, adds a day off, saves, and a failed save keeps her entries.
- [ ] **Step 7:** Run the tests and commit `Let Ines set her teaching hours and booking rules`.

### Task 4: Connect Google Calendar

**Files:** Create `apps/api/src/calendar/{google,connection}.ts`, `apps/admin/src/components/CalendarPanel.tsx`, `apps/api/tests/calendarGoogle.ts` (a simulated Google Calendar for tests). Modify `apps/api/src/{index,http}.ts`, `apps/api/tests/{google,fixture}.ts`, `infra/src/identity.ts`, `infra/README.md`, `.github/workflows/deploy.yml`. Test `apps/api/tests/connection.test.ts`, infra tests.

**Produces:**

```ts
// ApiBindings gains CALENDAR_CLIENT_ID, CALENDAR_CLIENT_SECRET, CALENDAR_SECRET
// The fields of Google's event resource that the platform reads or writes.
export interface GoogleEvent {
  id: string; status?: string; summary?: string; description?: string; location?: string;
  start?: { dateTime?: string; date?: string; timeZone?: string }; end?: GoogleEvent["start"];
  recurrence?: string[]; recurringEventId?: string; originalStartTime?: GoogleEvent["start"];
  attendees?: { email: string; responseStatus?: string }[]; transparency?: string;
  visibility?: string; guestsCanModify?: boolean; guestsCanInviteOthers?: boolean;
}
export class CalendarError extends Error { kind: "refused" | "unclear" | "disconnected" }
export interface Calendar {
  busy(range: Range): Promise<Range[]>;
  get(eventId: string): Promise<GoogleEvent | null>;
  create(event: GoogleEvent): Promise<void>; // 409 with the same ID counts as done
  change(eventId: string, patch: Partial<GoogleEvent>): Promise<void>;
  cancel(eventId: string): Promise<void>; // 404 and 410 count as done
  changedSince(since: number, range: Range): Promise<GoogleEvent[]>;
}
openCalendar(env: ApiEnv): Promise<Calendar | null> // null when nothing is connected
```

Endpoints: `GET /api/v1/admin/calendar`, `POST …/calendar/connect` (answers `{ url }`), `GET …/calendar/callback`, `PATCH …/calendar` with `{ calendarId }`.

- [ ] **Step 1:** Write failing tests for connecting: the address asks for the three scopes from Task 1, `access_type=offline` and `prompt=consent`; the callback needs Ines's session and the matching state, works once and returns to `/hours`; the refresh token is sealed in the database and in no answer; missing scopes are refused with a clear message.
- [ ] **Step 2:** Write failing tests for the client: timeouts and 5xx on a write are `unclear`; 400 and 403 are `refused`, but a rate limit is `unclear`; `invalid_grant` is `disconnected` and marks the connection; an entry in the free/busy `errors` field throws and never means "free"; every write sends `sendUpdates=all`.
- [ ] **Step 3:** Write a failing test: another calendar or Google account is refused with 409 while lessons are upcoming, and reconnecting the same account works.
- [ ] **Step 4:** Implement. Store the state as a digest with a ten-minute life. Handle the callback beside the sign-in routes in `handle()`, because it answers with a redirect. Give each request to Google an eight-second limit. Split free/busy queries into 60-day parts unless Task 1 showed that 112 days work.
- [ ] **Step 5:** Add the three settings to infra as required values, `CALENDAR_SECRET` through `strongSecret`, and to the deploy workflow. Document the separate Google project, **In production**, and its callback address in `infra/README.md`.
- [ ] **Step 6:** Build the panel: connect, choose a calendar, show the state and **Reconnect**. Run the tests and commit `Connect Ines's Google Calendar`.

### Task 5: Calendar jobs

**Files:** Create `apps/api/src/calendar/{events,jobs}.ts`, `apps/api/src/attention.ts`. Modify `apps/api/src/{index,mail}.ts` (export `recipient`). Test `apps/api/tests/{events,jobs}.test.ts`.

**Consumes:** `Calendar`, `CalendarError` from Task 4, tables from Task 2.

**Produces:**

```ts
export type AttentionKind =
  | "failed-booking" | "failed-move" | "unclear-event" | "paid-cancellation" | "overlap"
  | "moved-in-google" | "deleted-in-google" | "declined" | "calendar-unreachable";
export type Job =
  | { kind: "create"; seriesId: string | null; lessonIds: string[]; events: GoogleEvent[] }
  | { kind: "move"; lessonId: string; from: Range; to: Range }
  | { kind: "cancel"; lessonId: string }
  | { kind: "rest"; seriesId: string; from: number; events: GoogleEvent[] }
  | { kind: "zoom"; eventId: string };
queueJob(env: ApiEnv, id: string, job: Job): D1PreparedStatement
runJob(env: ApiEnv, id: string): Promise<"done" | "failed" | "waiting">
runDueJobs(env: ApiEnv): Promise<void> // at most 3 jobs per run
newEventId(): string // a UUID without dashes, which Google accepts
instanceId(eventId: string, occurrenceAt: number): string
lessonLink(env: ApiEnv, lessonId: string, visitor: boolean): Promise<string>
readLink(env: ApiEnv, token: string): Promise<string | null> // the lesson ID
raise(env: ApiEnv, kind: AttentionKind, lessonId: string | null, details: string): D1PreparedStatement
```

- [ ] **Step 1:** Write failing tests for event bodies: private, guests can't edit or invite, Zoom link as location, management link in the description, `<b>` in a name or goal arrives as `&lt;b&gt;`; on `STAGE=staging` the only guest is `MAIL_REDIRECT`, and none without it.
- [ ] **Step 2:** Write failing tests for running a create job: success makes lessons `booked`; an unclear answer checks the event by ID before writing again; a refused second event removes the first one, releases slots and lessons, ends in `failed` and raises `failed-booking`; two runs at once write one event.
- [ ] **Step 3:** Write failing tests for the end of retries: after 15 minutes, or at the lesson's start if sooner, a write known to be missing in Google is released; one that can't be checked keeps its slot, becomes `unclear` and raises `unclear-event`.
- [ ] **Step 4:** Write failing tests for move and cancel: the old slot stays until Google has the new time; a failed move keeps the old time and raises `failed-move`; a cancelled lesson frees its slot only after Google confirms.
- [ ] **Step 5:** Implement, with leases as in `deliverDue`. Retry after 1, 2, 4 and 7 minutes. Call `runDueJobs` from `runSchedule`. A failure there must not stop mail or cleanup.
- [ ] **Step 6:** Run the tests and commit `Write lessons to Google with safe retries`.

### Task 6: Members book, move and cancel one lesson

**Files:** Create `apps/api/src/{lessons,lessonChanges}.ts`, `packages/ui/src/components/TimePicker.tsx`, `packages/ui/src/time.ts`, `packages/portal-ui/src/LessonList.tsx`, `apps/members/src/routes/{lessons,book}.tsx`. Modify `apps/members/src/routes/index.tsx`, `SignedInPage.tsx` (add **Lessons**), `apps/api/src/packages.ts`, `packages/portal-ui/src/PackageList.tsx`. Test `apps/api/tests/{booking,lessonChanges}.test.ts`, `apps/members/tests/time.test.ts`, `apps/members/tests/lessons.dom.test.tsx`.

**Produces:**

```ts
export interface Weekly {
  weekdays: readonly number[]; // 1 = Monday
  time: string; firstDay: string;
  end: { count: number } | { lastDay: string };
}
export interface Booking { timezone: string; weekly: Weekly | null; starts: readonly number[] }
export interface Lesson {
  id: string; kind: LessonKind; startsAt: number; endsAt: number; timezone: string;
  state: "holding" | "booked" | "cancelled" | "failed";
  outcome: "attended" | "missed" | "late" | null;
  seriesId: string | null; outstanding: boolean; freeUntil: number; zoomUrl: string | null;
}
freeTimes(env: ApiEnv, kind: LessonKind, range: Range, moving?: string): Promise<Range[]>
bookLessons(env: ApiEnv, actor: Me, studentId: string, input: Booking, key: string): Promise<Lesson[]>
moveLesson(env: ApiEnv, by: Changer, id: string, startsAt: number, key: string): Promise<Lesson>
cancelLesson(env: ApiEnv, by: Changer, id: string, acceptLate: boolean, key: string): Promise<Lesson>
type Changer = { kind: "member"; me: Me } | { kind: "visitor" } | { kind: "admin"; me: Me; reason: string; useLesson: boolean }
```

Endpoints under `/api/v1/member/`: `GET lessons`, `GET times?kind&from&to&moving`, `POST lessons`, `POST lessons/:id/move`, `POST lessons/:id/cancel`. A `times` range covers at most 31 days.

- [ ] **Step 1:** Write failing tests for booking: the lesson comes from the package that expires first and is valid on that date; two bookings at once for one time leave one lesson and one 409; two at once with one lesson left leave one; a repeated key returns the first result; a time off the five-minute step, inside the notice, beyond 16 weeks, outside the hours or in the past is refused; without a calendar, hours or Zoom link nothing can be booked.
- [ ] **Step 2:** Write failing tests for people: suspended students and other portals get 403; another student's lesson answers 404; with `enforce_credits=0` and no lessons left the booking succeeds with `outstanding: true`.
- [ ] **Step 3:** Write failing tests for changes: exactly 24 hours before the start a cancellation is free and one millisecond later it is late; a late one without `acceptLate` answers 409, and with it uses the lesson; a late move by a member is refused; a move past the package's expiry uses another valid package or is refused; changing the cancellation window leaves booked lessons as they were; a moved lesson may overlap its own old time.
- [ ] **Step 4:** Implement: read rules, slots and Google's busy times, then commit slot, lesson, `reserve` and job in one `commitChange`, then `runJob`. When moving, read events instead of free/busy, so that only the lesson's own event is left out. Ignore cancelled and "free" events there.
- [ ] **Step 5:** Let `changePackage` answer 409 when a new last day would leave out a reserved lesson. The admin form then lists the lessons in the way. Test both.
- [ ] **Step 6:** Write failing tests for the time picker: starts are grouped by hour on the student's local day; changing the timezone after choosing keeps the chosen instant; everything works by keyboard; the detected timezone is offered even if the browser's list lacks it.
- [ ] **Step 7:** Build the pages. **Lessons** shows upcoming lessons with Zoom link, **Move** and **Cancel**, then history. `holding` reads "Being confirmed" and reloads every ten seconds. After a 409 the page keeps the chosen day and loads fresh times. Replace the "book on the academy website" text on the profile.
- [ ] **Step 8:** Run the tests and commit `Let students book, move and cancel a lesson`.

### Task 7: Ines's side

**Files:** Create `apps/api/src/attendance.ts`, `apps/admin/src/routes/{students.index,lessons.index,lessons.$id,lessons.new}.tsx`, `apps/admin/src/components/{Today,LessonDetail,AttentionList,SettleForm}.tsx`. Modify `apps/admin/src/routes/index.tsx` (becomes **Today**; the student list moves to `/students`), `StudentDetail.tsx`, `SignedInPage.tsx`. Test `apps/api/tests/{attendance,adminLessons}.test.ts`, `apps/admin/tests/lessons.dom.test.tsx`.

**Produces:**

```ts
markLesson(env: ApiEnv, actor: Me, id: string, outcome: "attended" | "missed", key: string): Promise<Lesson>
settleLesson(env: ApiEnv, actor: Me, id: string, input: Settlement, key: string): Promise<Lesson>
type Settlement =
  | { kind: "payment"; amountCents: number; currency: string; method: PaymentMethod; receivedOn: string }
  | { kind: "package"; packageId: string }
  | { kind: "waiver"; reason: string }
today(env: ApiEnv, actor: Me): Promise<{ lessons; toMark; unpaidTrials; outstanding; suspended; attention }> // lists
```

Endpoints under `/api/v1/admin/`: `GET today`, `GET lessons?from&to`, `GET lessons/:id`, `POST students/:id/lessons` with `Booking & { acceptedWarnings: Warning[] }`, `POST lessons/:id/{move,cancel,mark,settle}`, `POST attention/:id/resolve`.

- [ ] **Step 1:** Write failing tests for booking for a student: outside hours, notice or horizon, over a personal appointment, or without a lesson left answers 409 with every warning that applies until `acceptedWarnings` names them all; within 15 minutes of another lesson is refused even then; suspended students are refused.
- [ ] **Step 2:** Write failing tests for attendance: a future lesson can't be marked; attended and missed both use the reserved lesson once; changing one into the other changes no balance; unmarked lessons stay reserved after the package expires.
- [ ] **Step 3:** Write failing tests for cancelling and settling: Ines's cancellation gives the lesson back unless she chooses to use it, always with a reason; each outstanding lesson and trial can be settled once; a package must be valid on the lesson's date; a paid lesson that is cancelled raises `paid-cancellation`.
- [ ] **Step 4:** Implement the API and the pages. **Today** lists today's lessons, lessons to mark, unpaid trials, outstanding lessons, upcoming lessons of suspended students, items needing attention and waiting orders. Empty groups are hidden.
- [ ] **Step 5:** Failed bookings show the person's address and a **Copy message** button. Unpaid trials reuse the payment message from orders with USD 20 and the chosen method.
- [ ] **Step 6:** Run the tests and commit `Let Ines manage lessons and attendance`.

### Task 8: Visitors book a call or trial

**Files:** Create `apps/api/src/guests.ts`, `apps/web/src/routes/{book.$kind,booking}.tsx`, `apps/web/src/components/{BookingForm,ManageBooking}.tsx`. Modify `packages/contracts/src/{lessons,offers}.ts`, `apps/web/src/data/content.ts`, `apps/admin/src/components/StudentDetail.tsx`. Test `apps/api/tests/guests.test.ts`, `apps/web/tests/{book,book.dom,book.hydrate,a11y,http}.test.*`.

**Produces:** `TRIAL_CENTS = 2000` in `offers.ts`, used by website and API. Endpoints under `/api/v1/guest/`: `GET times`, `POST bookings` (answers `{ link, startsAt, state }`), `POST booking`, `POST booking/move`, `POST booking/cancel`, each of the last three with `{ token }`. Admin: `PATCH /api/v1/admin/introductions` with `{ email, kind, used: boolean }`.

- [ ] **Step 1:** Write failing API tests: a booking creates one contact and no student or account; the second call for one address in any capitalization is refused, a trial is still possible; cancelling in time allows another and cancelling late doesn't; Ines can allow or mark one as used; a refusal has the same status and body as any other time that can't be booked online; `kind=lesson` is refused; the eleventh booking in ten minutes from one source answers 429.
- [ ] **Step 2:** Write failing tests for the link: a changed token answers 404; it reaches only its own lesson; it stops working after cancelling and after the lesson ends; `POST booking` changes nothing in the database.
- [ ] **Step 3:** Implement. The link is `/booking#<token>`. The part after `#` never reaches server logs. Read it with the same approach as `takeArrival`, but keep it in the address so that a reload works.
- [ ] **Step 4:** Write failing page tests: `/book/call` and `/book/trial` work and `/book/other` answers 404; `/book` still redirects to `/pricing`; both pages are `noindex` and outside the sitemap; timezone, price and cancellation terms are visible before sending; a trial needs a payment method; after a 409 name, email and goals are still there and times are fresh; a retry sends the same key.
- [ ] **Step 5:** Build the pages. The confirmation shows time, state and private link, and says Google sends an invitation. Don't change existing Calendly buttons yet.
- [ ] **Step 6:** Run the tests and commit `Let visitors book a call or trial on the website`.

### Task 9: Weekly series

**Files:** Create `apps/api/src/weekly.ts`, `packages/portal-ui/src/SeriesPlanner.tsx`. Modify `apps/api/src/{lessons,http}.ts`, `apps/api/src/calendar/{events,jobs}.ts`, `apps/members/src/routes/book.tsx`, `apps/admin/src/routes/{lessons.new,lessons.$id}.tsx`. Test `apps/api/tests/{weekly,series}.test.ts`, `apps/members/tests/series.dom.test.tsx`.

**Consumes:** `Weekly`, `Booking`, `bookLessons` (Task 6), `Job` (Task 5), the findings from Task 1.

**Produces:**

```ts
// packages/contracts: Weekly, SeriesDraft, PlannedDate, DateStatus, RestPlan, RestChange
expandWeekly(weekly: Weekly, timezone: string): RuleDate[] // { day, instants }
planLessons(env: ApiEnv, actor: Me, draft: SeriesDraft): Promise<PlannedDate[]>
planForStudent(env: ApiEnv, actor: Me, studentId: string, draft: SeriesDraft): Promise<PlannedDate[]>
planRest(env: ApiEnv, actor: Me, lessonId: string, draft: SeriesDraft): Promise<RestPlan>
changeRest(env: ApiEnv, actor: Me, lessonId: string, input: RestChange, key: string): Promise<AdminLesson[]>
```

Endpoints: `POST member/lessons/plan`, `POST admin/students/:id/lessons/plan`, `POST admin/lessons/:id/rest/plan`, `POST admin/lessons/:id/rest`. The existing booking endpoints take `weekly`.

`RestChange` is `{ timezone, weekly, starts, lessons, acceptedWarnings, reason }`. `lessons` sends back `{ id, startsAt, becomes }` for each lesson of the preview. If the pairing is different by now, the answer is a 409 without `warnings` and nothing changes.

- [ ] **Step 1:** Write failing tests for `expandWeekly`: Tuesday 10:00 Berlin across 28 March 2027 stays 10:00 local; Tuesday 07:00 in New York is matched against Ines's Tuesday evening in Taipei, and Monday 20:00 in New York against her Tuesday morning; a missing local time gives no instant and a doubled one gives two, both with status `clock-change`; two weekdays with a count of 5 stop at the fifth date.
- [ ] **Step 2:** Write failing tests for the plan: one busy date is `taken`; dates beyond the lessons left or after expiry are `no-lesson`; planning writes nothing.
- [ ] **Step 3:** Write failing tests for booking: four Tuesdays with one skipped make one repeating event with one `EXDATE`; a skipped first date makes the event start on the next one; a replaced date gets its own event; if one time is taken meanwhile nothing is booked; 25 starts are refused; a refused replacement removes the repeating event too.
- [ ] **Step 4:** Write failing tests for single changes: moving or cancelling one date uses its instance ID and leaves the others.
- [ ] **Step 5:** Write failing tests for changing the rest: past lessons keep their event; the new event exists before the old one ends; if creating fails, nothing changed; dates moved individually before are part of the preview; lessons and slots change only once Google has both writes. Follow Task 1's finding on moved dates.
- [ ] **Step 6:** Implement. The server compares the submitted starts with `expandWeekly`, as described under Decisions.
- [ ] **Step 7:** Build the planner as sketched in the design: **Once** or **Every week**, the list of dates, **Other time**, **Skip**, **Add a week**, and a button that says how many lessons it books. DOM tests: the button is disabled while a clash is open; its number follows skips; a 409 marks the date and keeps the other choices.
- [ ] **Step 8:** Run the tests and commit `Let students book weekly lessons`.

### Task 10: Watch the calendar and update links

**Files:** Create `apps/api/src/calendar/watch.ts`. Modify `apps/api/src/{index,rules}.ts`, `apps/admin/src/components/AttentionList.tsx`. Test `apps/api/tests/watch.test.ts`.

**Produces:** `watchCalendar(env: ApiEnv): Promise<void>`, run by the schedule every 15 minutes with `updatedMin` set to the last successful check, `singleEvents=true` and `showDeleted=true`.

- [ ] **Step 1:** Write failing tests: a lesson moved, deleted or declined in Google raises `moved-in-google`, `deleted-in-google` or `declined` once and changes no lesson or balance; a new personal event within 15 minutes of a lesson raises `overlap`; the platform's own writes raise nothing; restoring the event resolves the entry; an unreachable Google raises `calendar-unreachable` once and the next success resolves it.
- [ ] **Step 2:** Write a failing test: saving a new Zoom link queues one job per upcoming event and lessons in one repeating event share it; saving the same link queues none.
- [ ] **Step 3:** Implement, reading at most two pages of 100 events per run and continuing on the next. Each entry in the list says what happened and what Ines can do.
- [ ] **Step 4:** Run the tests and commit `Tell Ines when Google and the platform differ`.

### Task 11: Browser journeys and staging

**Files:** Create `tests/identity/lessons.spec.ts`. Modify `tests/identity/{academy,fixtures}.ts`, `docs/superpowers/identity-staging-checklist.md`.

- [ ] **Step 1:** Let the test academy use the simulated calendar from Task 4 and set the three new values.
- [ ] **Step 2:** Add journeys for phone and desktop: a visitor books a trial, opens the private link, moves and cancels; Ines sets hours and connects the calendar, a member books a series of four with one skipped date, moves one lesson and cancels one, and Ines marks one attended; Google fails during a booking, the page says "Being confirmed" and later shows the result. Each page passes the accessibility check.
- [ ] **Step 3:** Run `pnpm check && pnpm test:identity`. Expected: PASS. Review the whole branch.
- [ ] **Step 4:** Extend the staging checklist: set up the Google project and secrets, connect a test calendar, a visitor and a member each book, move and cancel, a series sends one invitation, all mail arrives at `MAIL_REDIRECT`, and CPU time of planning 24 dates stays under 10 ms.
- [ ] **Step 5:** Commit `Verify booking from website to calendar`. Ask the user before deploying this branch to staging, then work through the checklist together.

### Task 12: Remove Calendly

Only after the staging checklist passed.

**Files:** Modify `apps/web/src/components/{BookingCta,PricingGrid,SiteHeader}.tsx`, `apps/web/src/routes/{__root,index,classes,pricing,imprint,privacy}.tsx`, `apps/web/src/lib/env.ts`, `apps/web/src/{data/content,vite-env.d}.ts`, `infra/src/alchemy.run.ts`, `infra/README.md`, `.github/workflows/deploy.yml`, `AGENTS.md`, and the web tests.

- [ ] **Step 1:** Change the tests first: every booking button leads to `/book/call` or `/book/trial` in the same tab without the "↗" sign; structured offers use those addresses; "Already had an intro call?" leads to the student portal; `/courses` and `/book` still redirect.
- [ ] **Step 2:** Replace links and texts. The privacy page says that bookings are stored at Cloudflare and that name, email and lesson times go to Google Calendar, which sends the invitations.
- [ ] **Step 3:** Remove the Calendly functions, constants and the three `VITE_CALENDLY_*` settings. Rename the IDs `imprint-calendly-link`, `privacy-calendly-link` and `pricing-calendly-*` to `…-book-…`.
- [ ] **Step 4:** Run `git grep -il calendly -- ':!docs/superpowers'`. Expected: no output.
- [ ] **Step 5:** Update `AGENTS.md` for the new modules, routes, settings and booking rules. Add the launch order to the checklist: Ines closes Calendly bookings, enters lessons not yet booked as opening balances, marks used calls and trials, then the production deployment follows with the user's yes.
- [ ] **Step 6:** Run `pnpm check && pnpm test:identity`. Commit `Replace Calendly with the academy's own booking`.

## Calendar findings

Checked on 23 December 2026 against a real Google calendar.

- A weekly event with its own ID, one `EXDATE` and a guest works. The skipped date is missing, and 10:00 stays 10:00 across 28 March 2027.
- An instance ID is `<eventId>_<original start as YYYYMMDDTHHMMSSZ>`. It works for changing and deleting without reading first, and stays the same after a move.
- Creating the same ID again answers 409, also after the event was deleted. Cancelling twice answers 410. Reading a cancelled date answers 200 with the status `cancelled`.
- Ending the old event with `UNTIL` also removes later dates that were moved individually before. Replacement dates with their own event stay and must be cancelled separately.
- Checked on 24 December 2026, without guests. A date that `UNTIL` or `EXDATE` took away reads as 200 with the status `cancelled` and its `start`. Deleting or changing it answers **400** `badRequest`, so only reading it tells that it is gone.
- Deleting a date that was moved individually before `UNTIL` cut it off answers 410. Deleting a date that was never in the rule answers 404.
- Deleting the whole event takes its individually moved dates along. They read as `cancelled`. Deleting any of its dates afterwards answers 410.
- Free/busy works for 60 and 90 days. 112 days answer 400, "The requested time range is too long". Queries stay split into 60-day parts.
- `updatedMin` works together with `singleEvents`, `showDeleted`, `timeMin` and `timeMax`, and also returns cancelled dates.
- While the Google project is in **Testing**, the connection ends after seven days.
- Google sends no mail when the guest is the account that made the change. The event only appears in the calendar. On staging, `MAIL_REDIRECT` must therefore belong to someone other than the connected Google account.
- Still open: how many mails a guest gets, and whether they arrive outside Google. The first test used the teacher's own address as guest.

## Needed before the end

- From the user, for Task 1: Google test account, Google Cloud project and an address outside Google.
- From the user, for Task 11: a yes to the staging deployment and the three new staging secrets.
- From Ines, for launch only: weekly hours, days off, Zoom link, calendar, minimum notice and her Google address.
