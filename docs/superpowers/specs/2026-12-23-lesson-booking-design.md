# Lesson booking design

Approved · 23 December 2026

Extends the [platform design](2026-12-22-bubbly-chinese-platform-design.md). Its rules for availability, booking, credits and calendar failures apply unless this document changes them. "Changes to the platform design" lists every difference.

## Why

Students leave the academy site to book on Calendly, and a Calendly booking does not use up a lesson, so Ines corrects balances by hand. Calendly also sends the emails. The platform can't replace those itself, because it can't yet email students.

**Done means:** members and visitors book, move and cancel on the academy's own sites, against Ines's Google Calendar. Balances stay right without corrections. No Calendly link, setting or text remains.

## Goals

- Members book single lessons and weekly series in the student portal.
- Visitors book one free call (30 minutes) and one trial (50 minutes, USD 20) on the public website, without an account.
- Ines sets hours and rules, books for students, records attendance and sees problems in the admin portal.
- Google Calendar invitations tell students about each booking, move and cancellation.

## Non-goals

- Platform emails and platform reminders. Reminders depend on the student's own calendar.
- Online payment, group lessons, other teachers, generated Zoom meetings.
- Changing lessons from Google Calendar. Ines makes changes in the admin portal.

## It fails if

- Two people hold the same slot, or a lesson is used twice or lost.
- The site says "booked" but there is no calendar event.
- A Google outage makes a busy day look free.
- Anything on staging reaches a real student.

## Constraints

- Workers Free: 10 ms CPU and 50 outgoing requests per run. Use the existing one-minute schedule for recovery.
- No feature toggles. Work stays on `feat/lesson-booking` until booking and Calendly removal are both complete.
- One administrator. The rules in `AGENTS.md` apply.
- Schema changes go into new migrations. Never edit `0000` or `0001`.

## Approaches

**Storing bookings**

- **A. The platform keeps bookings and Google mirrors them. Chosen.** The database prevents double bookings and ties each lesson to a balance. It costs more to build, including recovery when Google is unreachable.
- **B. Google Calendar is the booking list.** Less to build, and Ines could move lessons in Google. But Google can't refuse the second of two simultaneous bookings, and edited events would corrupt balances.
- **Google's booking pages** were dropped. Students would leave the site and balances would stay manual.

**Telling students**

- **Google invitations. Chosen.** Free, and they reach any address. The layout is Google's.
- **An email service such as Resend.** Own wording and reminders, but it waits for a decision with Ines. It can be added later.

**Calendar events for a series**

- **One repeating event. Chosen.** The student gets one invitation for the series.
- **One event per lesson,** as in the platform design. Simpler to change one by one, but ten lessons mean ten invitations at once.

## What members see

The student portal gets upcoming lessons, past lessons and a booking page. Dates here are examples.

```
Book a lesson                    4 lessons left, valid to 14 Feb
Times shown in: Berlin

( ) Once   (•) Every week
Tuesdays at 10:00, 4 lessons

 Tue 12 Jan  10:00   free
 Tue 19 Jan  10:00   free
 Tue 26 Jan  10:00   taken    [Other time] [Skip]
 Tue  2 Feb  10:00   free

                                 [Book 3 lessons]
```

- **Once:** choose a day, then a free time.
- **Every week:** choose one or more weekdays, one local time, and a lesson count or end date. The preview lists every date. Students replace or skip each clash, or extend the series. The platform never picks another date itself.
- A series is booked completely or not at all. If a date was taken meanwhile, the preview returns with that date marked and nothing booked.
- Each lesson reserves one from the package that expires first and is valid on that date. For students without credit enforcement, uncovered lessons are allowed and marked as outstanding.
- Upcoming lessons show date, time, Zoom link, **Move** and **Cancel**. Changes apply to one lesson at a time.
- Up to and including 24 hours before the start, both are free. Later, cancelling warns first and then uses up the lesson. Only Ines can still move it.
- History shows attended, missed and cancelled lessons.
- Suspended students can't book. Their upcoming lessons stay until Ines cancels them, and she sees them listed.

## What visitors see

- The free call and trial buttons open a booking page on the website: choose a time, enter name, email and optional learning goals, then confirm. It shows the timezone, price and cancellation terms.
- Trial visitors also choose Wise, PayPal or bank transfer. The booking is confirmed with payment pending. Ines sends the payment details by copying a message, as she does for orders.
- The confirmation page shows the time and a private link to move or cancel. The same link is in the invitation. It works for that booking only and ends when the booking is cancelled or over.
- One free call and one trial per email address, including past members. Cancelling in time makes it available again. Ines can allow another. A refused visitor reads that this can't be booked online and is pointed to Ines, without being told whether the address is known.
- Booking creates a contact, never an account.

## What Ines sees

- **Home:** today's lessons, lessons to mark, unpaid trials, outstanding lessons and calendar problems, next to waiting orders.
- **Calendar:** upcoming and past lessons. She can book single lessons or a series for a student, move, cancel, and change all remaining lessons of a series after the same preview.
- **After a lesson:** mark it attended or missed. Until then the lesson stays reserved. The platform never guesses attendance.
- **Overrides:** move or cancel late without using a lesson, with a written reason.
- **Settings:** weekly hours, days off, exceptional hours, minimum notice, how far ahead people can book, cancellation window, Zoom link and Google connection. Nobody can book until hours, Zoom link and calendar are set.
- **Outstanding lessons:** settle with a later package, a recorded payment, or a waiver with a reason. She can undo a payment or waiver entered by mistake, also with a reason.

## Google Calendar

- Ines connects once from settings and picks one calendar that she owns. It is checked for busy times and receives the lessons.
- Use a Google project separate from student sign-in, so its warning and user limit never affect students. Set it to **In production**. In **Testing**, Google ends the connection after seven days. Without verification Ines sees an "unverified app" warning once.
- Request only access to busy times, her own events and her list of calendars. Encrypt the refresh token with its own Worker secret.
- The student is a guest on the event and can't edit it or invite others. The event holds the Zoom link and a link to manage the booking.
- A single booking is one event. A series is one repeating event in the student's timezone, with skipped dates left out. A date with a replacement time becomes its own event with its own invitation.
- Moving or cancelling one lesson changes only that date of the repeating event. When Ines changes the remaining lessons, the old event ends before the first changed date and a new one starts there. Past lessons stay.
- Every event has an ID chosen before writing, so an uncertain write can be checked and never repeated blindly.
- **Google is unreachable or disconnected:** no free times are shown and no new booking is confirmed. Ines sees how to reconnect.
- **A write fails midway:** the slot and lessons stay held while the platform retries. The student sees "being confirmed". After a definite failure everything is released, and events already created are removed.
- **Ines changes or deletes a lesson in Google, adds an overlapping appointment, or the student declines:** the platform lists it for her and changes nothing itself.

**Outside production** the only guest on any event is the address in `MAIL_REDIRECT`, and staging connects to a test calendar.

## Data rules

- A lesson has its own record with student or contact, kind, start, end, state, the cancellation window at booking, optional series and its Google event. Times are stored in UTC, along with the timezone used to book.
- The database itself rejects lessons closer than 15 minutes apart, in the same step that reserves lessons from packages.
- Lesson entries for `reserve`, `release` and `consume` name the lesson they belong to. A reserved lesson already lowers the balance, so consuming it must not lower it again.
- Repeating a request returns the first result.
- Ines can't shorten a package below its booked lessons. She sees which lessons are in the way.

## Removing Calendly

The final step on the branch, once booking works on staging:

1. Replace every link on the website and portal, including the header, pricing, imprint and structured data.
2. Rewrite the privacy text: bookings are stored at Cloudflare, and name, email and lesson times go to Google Calendar.
3. Remove the `VITE_CALENDLY_*` settings from the code, infrastructure, deploy workflow and documentation.
4. Keep the redirects from `/courses` and `/book`.

At launch Ines closes new Calendly bookings first. Existing Calendly events stay in her calendar and block their times. She enters each student's lessons not yet booked as the opening balance, and handles changes to those old appointments by hand. She also marks who already had a free call or trial.

## Changes to the platform design

- One repeating Google event per series instead of one event per lesson.
- Google invitations replace all booking emails. No reminders from the platform.
- Old Calendly appointments are not entered as read-only references. The opening balance leaves them out.
- Trial visitors choose a payment method when booking.

## Order of work

1. A small test on a real test calendar: connect, invite an address outside Google, create a repeating event with a skipped date, move and cancel one date, and change the rest. If the repeating event doesn't behave, return to this design before building on it.
2. Hours, settings, calendar connection and free times.
3. Single bookings for members, visitors and Ines, with moving, cancelling, attendance and recovery.
4. Weekly series.
5. Removing Calendly.

## Checks before release

- A 14-minute gap is refused and a 15-minute gap accepted, for lessons of different lengths and next to personal events.
- Two people booking one slot at once, repeated submissions, and a package with one lesson left booked twice at once.
- Exactly 24 hours before the start, package expiry, days off, all-day events and both clock changes in Berlin with Ines in Taipei.
- Google failing before, during and after a write, a lost connection, and events edited or deleted in Google.
- Another person's lesson can't be read or changed, by members or with a visitor's link.
- Browser journeys on phone and desktop, keyboard and accessibility checks, `pnpm check` and `pnpm test:identity`.
- By hand on staging: a visitor and a member each book, move and cancel, and the invitations arrive.

## Needed from Ines

Weekly hours, days off, Zoom link, which calendar, minimum notice, and her Google address for production. None of these block building.

## Proposed defaults

Ines can change each one in settings: 24 hours minimum notice, booking up to 16 weeks ahead so the 24-lesson package fits, and a 24-hour cancellation window. Start times are offered every five minutes, as in the platform design, grouped by hour.

## Settled after review

These three are the author's calls, open to correction.

- **Failed bookings.** The private link is shown while a booking is still being confirmed, and that page always shows the current state. The platform gives up after 15 minutes, or at the lesson's start if that comes sooner. It then releases the slot and lessons and gives Ines a task with the person's address and a message to copy. A move that fails keeps the old time and creates the same task. If Google can't confirm whether an event exists, the slot stays blocked and Ines sees it as a calendar problem.
- **Ines booking for students.** She can go outside her hours, notice and horizon, and over a personal appointment, after a warning. She can book without an available lesson, which is then marked as outstanding. The 15-minute gap between two lessons always applies.
- **Changed settings.** A new Zoom link is written to all upcoming lessons, and students get Google's update. The calendar or Google account can't be changed while lessons are upcoming. Reconnecting the same account always works.

## Left to the builder

File names, endpoints, indexes, the form of the overlap check, how far to split Google requests, retry timing and the design of the time picker within existing components.
