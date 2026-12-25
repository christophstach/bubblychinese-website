# Weekly booking design

Approved by Christoph on 2026-12-25 from a mockup. Changes how students book every week. The rules in the [lesson booking design](2026-12-23-lesson-booking-design.md) stay: at most 24 dates, booked completely or not at all, and the platform never picks another date itself.

**Why:** students had to guess a time. The form began with tomorrow at 10:00 in their own timezone, which is often night for Ines, and showed only below all fields that nothing was free.

## Approaches

- **A. Better defaults in the old form.** Small, but students still type times without seeing what is free.
- **B. Choose the first lesson in the calendar, then repeat it. Chosen.** The same step as for one lesson.

## What students see

- "Once" and "Every week" share the calendar and what is chosen in it.
- Below the calendar: "Every Thursday at 10:30", further weekdays, and the number of lessons with − and +. The weekday of the first lesson can't be removed. The number begins at four, or fewer if fewer lessons are left.
- The calendar circles the other dates.
- All dates stand right above the button. A date that can't be booked is marked and offers other times or skipping. Changing the number keeps these choices.
- No end date for students. The last date is in the list.

## Limits

The calendar shows free times for the first lesson only. Later weeks can be taken, and the list says so. Ines's forms and the API stay as they are.

Plan: extend `createSeriesPlanner` with `first` and `setCount`, move the student's form into `WeeklyForm.tsx`, then update the DOM tests and the account journey.
