# Design

## Context

See proposal.md for the motivation. What shapes the approach:

- `readRules().zoomUrl` is the only source of the link. It goes into the `location` of each Google event (`calendar/events.ts`), and `shown()` in `lessons.ts` adds it to booked lessons.
- Every calendar write is a job, committed with its lessons and repeated until its deadline (15 minutes at most). The event is stored in the job when the booking is made. A `zoom` job already rewrites the link of one upcoming event, and `queueZoomJobs` queues one per event.
- One weekly series can have several Google events: a repeating one, and single ones for dates off the rule. Changing the rest of a series creates new events but keeps `series_id`.
- One run may send 40 requests (`JOB_REQUESTS`), because Workers Free allows 50.
- Zoom has no idempotency key for creating a meeting. A Server-to-Server token lasts one hour, has no refresh token, and a new one doesn't end older ones. Free accounts may create or update 100 meetings a day per user, paid ones 300.

## Goals / Non-Goals

**Goals:**

- Reuse the calendar jobs and their retries instead of a second queue.
- Keep one place that decides which link a lesson has.

**Non-Goals:**

- Google Meet or other services.
- Embedding Zoom in the portals, or reading attendance or recordings.
- Keeping the time in Zoom equal to the lesson. The calendar holds the time.
- Detecting the Zoom plan. Ines's is paid.

## Decisions

### Ines enters the app's three values in the admin portal

A Server-to-Server OAuth app in her own account gives an account ID, a client ID and a client secret. She pastes them on **Hours**. The API checks them, stores the secret sealed with `CALENDAR_SECRET` under the context `zoom`, and never returns it.

- _Deployment secrets instead:_ Ines couldn't link or unlink the account herself.
- _A "Connect" button with user OAuth:_ nicer to press, but someone still has to create the app. Zoom would add a redirect and refresh tokens that have to be stored anew after each use, which is risky with parallel runs.

### The choice is stored with the connection

`zoom_connection` has a column `rooms` with `shared` or `own`, and `shared` as its default. No row also means `shared`. Own rooms can therefore never be chosen without an account, and unlinking returns to the shared link by itself. Linking again keeps the choice.

This is a setting of the academy that Ines decides, not a feature flag: both ways stay supported.

- _A field in the booking rules:_ those are saved together with the hours, and every stored value would need the new field. The choice could also contradict the connection.
- _Linking means own rooms:_ simpler, but Ines wants to choose, and trying out the link would already change bookings.

### Linking proves itself with a test room

Before saving, the API gets a token, creates a room with the real settings, checks that its link contains the passcode, and deletes it. This covers wrong values, missing permissions and an account setting that leaves the passcode out of links. Each case has its own message. Needed scopes: `meeting:write:meeting:admin` and `meeting:delete:meeting:admin`.

### A room belongs to a booking, in its own table

`zoom_rooms` has the primary key `booking_id`, which is the lesson's `series_id` or, without one, its `id`. It also holds the meeting ID, the join link, the Zoom account ID and the time it was created. `zoom_connection` has a single row, like `calendar_connection`.

- No column in `lessons` and no rebuilt table, so the hand-written triggers on `slots` stay untouched.
- A series keeps its room when it is changed, and dates added later find it.
- There is no foreign key. When a student is deleted, the room is left without a lesson and the cleanup removes it. The row holds no personal data.

### One rule decides the link

A lesson's link is the link of its room, or else the shared link from **Hours**. `shown()`, the job that writes events and the `zoom` job all use the same function. A booked lesson that is still waiting for its room therefore shows the link that its invitation has.

### The calendar job creates the room first

`create` and `rest` jobs call `ensureRoom` before their first Google write, and put the link into the stored events at that moment:

1. If the booking has a room, use it, whatever is chosen now.
2. If own rooms are chosen, create a room, store it, and use it.
3. If the shared link is chosen, use it.
4. If own rooms are chosen and the link to Zoom is broken, or there is neither a room nor a shared link, throw, so that the job is tried again.

The room is stored before any event is written, so a repeated job always continues with the same one. If two jobs of a series create a room at once, the first stored row wins and the other deletes its own meeting. If nothing has been sent to Google by the deadline, the booking fails as it does today and its time is free again. The message names Zoom as the cause.

Zoom requests count against the budget of the run. The token is requested once per run.

### Rooms have no fixed time

Rooms are created as type 3, a recurring meeting without a fixed time. Moving a lesson needs no Zoom request, one room serves a whole series, and Zoom should keep it for 365 days after it was last started. A scheduled meeting (type 2) would expire 30 days after its date. The settings are `waiting_room: true`, `join_before_host: false` and a generated passcode. `use_pmi: false` is sent as well, because Zoom otherwise follows the account's default, which could put every booking into her personal room. The topic is "Chinese lesson", "Trial lesson" or "Free call", without a name.

### Choosing own rooms switches bookings that are ahead

The commit that chooses own rooms also calls `queueZoomJobs`. The `zoom` job first ensures the room of its event's booking and then writes the link. No new job kind is needed, so the check in `calendar_jobs` stays.

Saving another shared link later must not disturb bookings with a room. Their jobs write the room's link again only if the event has a different one.

### Cleanup by a sweep, not by a cancel job

A step of the schedule deletes up to three rooms per run whose booking has no `holding` or `booked` lesson that ended less than 24 hours ago or is still ahead. It covers cancellations, failed bookings, finished lessons and deleted students in one place. Zoom's answer "does not exist" counts as done. The 24 hours leave time for a lesson that runs over. The sweep shares the request budget with the calendar steps.

### Going back, unlinking and changing the account

Choosing the shared link again only affects new bookings. Existing rooms stay, and the cleanup goes on because the account is still linked.

Unlinking deletes the stored values and leaves the rooms, so students' links keep working. New bookings use the shared link. Once such a booking is over, only our row is removed, because the API has no access any more. The same applies to rooms of an earlier account, which is why each row has the account ID. The panel tells Ines that these rooms stay in her Zoom account.

### A broken link stops new bookings

If Zoom refuses the stored values, the connection becomes `disconnected`, like the calendar's. **Hours** then asks her to link again. Only if own rooms are chosen does `openAcademy` answer `TemporaryFailure` and **Today** show a notice, because the shared link works without the account. A field in the answer for **Today** is enough. A new attention kind would mean rebuilding that table. Timeouts, 429 and 5xx never end the connection.

## Risks / Trade-offs

- [The answer to creating a room is lost] → An unused room stays in Zoom. Nobody has its link, and retries are few. Accepted.
- [Zoom is down for more than 15 minutes] → New bookings fail and their time is free again, the same as with Google.
- [Choosing own rooms sends every student with an upcoming booking an updated invitation] → The panel says so before she confirms.
- [Many bookings ahead when choosing own rooms] → One `zoom` job per event, a few per minute. Until its turn, each keeps the old link, which still works.
- [Ines has to admit each student] → Intended. The guide tells her to open the room before the lesson.
- [Deleting a meeting could affect its cloud recordings] → Checked in task 1.2 before the cleanup is built. If it does, rooms are kept longer and the design is updated first.
- [Zoom's docs leave open whether `me` works for this kind of app and whether the link contains the passcode] → Checked in task 1.2.
- [Changing `CALENDAR_SECRET` also breaks the Zoom link] → Noted in `infra/README.md`.

## Migration Plan

1. The migration only adds two tables. After deploying, nothing changes until Ines links Zoom and chooses own rooms.
2. Do both on staging first, with a test calendar.
3. To go back, choose the shared link. Existing rooms keep working. An older version of the API ignores the new tables but would show the shared link, so make sure a shared link is entered before rolling back.
