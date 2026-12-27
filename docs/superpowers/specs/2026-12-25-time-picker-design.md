# Time picker design

Approved by Christoph on 2026-12-25 from clickable mockups. Replaces the look and the steps of the shared picker. The rules in the [lesson booking design](2026-12-23-lesson-booking-design.md) don't change: breaks, lesson lengths, notice and five-minute starts stay.

**Why:** choosing a day, then an hour, then a start is slow and looks like a form.

## Approaches

- **A. Common times first.** Quick and easy to read, but every five-minute start makes a long list.
- **B. A timeline of the day.** Shows every start in little space, but is fiddly as the only way.
- **Chosen: both.** Common times first. "Show more times" opens the timeline instead of the long list.

## What people see

- Free days are soft mango circles. The chosen day and the chosen time are solid coral. Today is underlined.
- The first free day at or after the relevant date opens by itself. If the first month has no free times, the picker looks up to four months ahead, never past the last bookable moment. If it finds none, it stays on the first month.
- Common times are the full and half hours on the visitor's clock and the first start of each free stretch, such as 10:05. They stand under Night (before 5:00), Morning, Afternoon and Evening.
- The timeline shows free and unavailable parts. Pressing or dragging places the lesson at the nearest free start. Two buttons move it by five minutes within a free part. Arrow keys go through every start.
- The timezone is one line with "Change", which opens the same list as before. Ines's forms show no timezone choice.
- On a phone the times follow below the month.

## Scope

The picker is shared, so visitors, students and Ines get it for booking and moving. No API change and no new package. Ines can still enter any time by hand.
