# Proposal

## Why

Every call, trial and lesson uses the one Zoom link that Ines enters under **Hours**. Anyone who has ever booked keeps a link that still works, so they can walk into somebody else's lesson. Ines has a paid Zoom account, which can create a separate room for each booking.

## What Changes

- On the **Hours** page of the admin portal, Ines chooses between **one shared link** and **an own room for each booking**. The shared link is the default, so nothing changes until she chooses otherwise.
- Own rooms need her Zoom account, which she links on the same page. Linking alone changes nothing, and she can end it again.
- With own rooms, every new booking gets a Zoom room of its own, with a passcode and a waiting room. All dates of a weekly series share one room.
- Choosing own rooms also gives a room to every booking that is still ahead. Google sends those students an updated invitation.
- A room is deleted in Zoom once its booking is cancelled or over.
- With the shared link, everything works as today, with the Zoom link from **Hours**. That field stays. She can switch back at any time, and bookings that have a room keep it.
- If the linked account stops working while own rooms are chosen, nobody can book until Ines links it again or chooses the shared link. The shared link is never used silently.

## Capabilities

### New Capabilities

- `lesson-rooms`: which online room a call, trial or lesson takes place in, how Ines chooses between a shared link and own rooms and links her Zoom account, and how long a room exists.

### Modified Capabilities

None.

## Impact

- **API (`apps/api`)**: a Zoom client, two new tables, calendar jobs that create the room before the event, a cleanup step in the schedule, and the lesson answers that carry the Zoom link.
- **Contracts (`packages/contracts`)**: endpoints to read, link and unlink Zoom and to choose the kind of link, a field in the answer for **Today**, and regenerated answer checks.
- **Admin portal**: a Zoom panel on **Hours** and a notice on **Today** when the link is broken.
- **Student portal and website**: no new screens. The privacy page mentions the rooms.
- **External**: a private Server-to-Server OAuth app in Ines's Zoom account. No new npm package and no new deployment setting.
