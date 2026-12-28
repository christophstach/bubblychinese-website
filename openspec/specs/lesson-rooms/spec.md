# lesson-rooms Specification

## Purpose

Decides which online room each call, trial and lesson takes place in, so that a student's link opens only the rooms meant for them, and lets Ines choose between one shared link and own rooms from her Zoom account.

## Requirements

### Requirement: Administrator chooses the kind of link

The system SHALL let only the administrator choose between one shared Zoom link and an own room for each booking. The shared link SHALL be the default.

#### Scenario: Nothing chosen yet

- **WHEN** the administrator has never made a choice
- **THEN** the shared link is chosen and bookings work as before

#### Scenario: Linking alone

- **WHEN** the administrator links a Zoom account and chooses nothing else
- **THEN** the shared link stays chosen and no booking changes

#### Scenario: Own rooms without an account

- **WHEN** the administrator tries to choose own rooms while no working Zoom account is linked
- **THEN** the choice is refused and she is told to link Zoom first

#### Scenario: Back to the shared link

- **WHEN** the administrator chooses the shared link after own rooms
- **THEN** new bookings use the shared link, and bookings that have a room keep it

#### Scenario: Not the administrator

- **WHEN** a student tries to change the choice
- **THEN** the request is refused

### Requirement: Shared link

While the shared link is chosen, new bookings SHALL use the Zoom link that the administrator entered with her hours, whether or not a Zoom account is linked. Dates added to a series that has a room SHALL use that room.

#### Scenario: Booking with the shared link

- **GIVEN** the shared link is chosen and entered
- **WHEN** somebody books a call, trial or lesson
- **THEN** the invitation and the portals show the shared link

#### Scenario: Shared link missing

- **GIVEN** the shared link is chosen but none is entered
- **WHEN** somebody tries to book
- **THEN** the booking is refused as temporarily unavailable

### Requirement: Administrator links a Zoom account

The system SHALL let only the administrator link a Zoom account, and SHALL prove before saving that it can create and delete a room with a passcode in its link.

#### Scenario: Valid account

- **WHEN** the administrator submits valid Zoom credentials
- **THEN** the account is shown as linked and no test room remains in Zoom

#### Scenario: Wrong credentials

- **WHEN** Zoom refuses the submitted credentials
- **THEN** nothing is saved and the administrator is told to check the values

#### Scenario: Missing permission

- **WHEN** the credentials are valid but don't allow creating or deleting meetings
- **THEN** nothing is saved and the administrator is told which permission is missing

#### Scenario: Links without a passcode

- **WHEN** the Zoom account creates links that don't contain the passcode
- **THEN** nothing is saved and the administrator is told which Zoom setting to change

#### Scenario: Not the administrator

- **WHEN** a student tries to read, link or unlink the Zoom account
- **THEN** the request is refused

### Requirement: Zoom credentials stay secret

The system SHALL store the Zoom client secret encrypted, and MUST NOT return it in an answer or write it to a log.

#### Scenario: Reading the status

- **WHEN** the administrator opens the page with the Zoom panel
- **THEN** the answer contains whether an account is linked but not the client secret

### Requirement: Each booking has its own room

While own rooms are chosen, the system SHALL give each new call, trial and single lesson a room of its own, and each weekly series one room for all its dates.

#### Scenario: No shared link needed

- **GIVEN** own rooms are chosen and no shared link is entered
- **WHEN** somebody books an available time
- **THEN** the booking is accepted

#### Scenario: Two single bookings

- **WHEN** two people each book a single time
- **THEN** their invitations contain different links

#### Scenario: Weekly series

- **WHEN** a student books a weekly series, including dates moved off the weekly time
- **THEN** all its dates have the same link, and no other booking has it

#### Scenario: Link after confirmation

- **WHEN** a booking is confirmed
- **THEN** the calendar event, the student portal and the admin portal show the same link

### Requirement: Rooms are protected

Every room the system creates SHALL have a passcode and a waiting room, and MUST NOT let participants in before the host.

#### Scenario: Student opens the link early

- **WHEN** a student opens their link before Ines has started the room
- **THEN** they wait until she admits them

### Requirement: Rooms carry no personal data

The system MUST NOT send names, email addresses or goals of students or visitors to Zoom when it creates a room.

#### Scenario: Creating a room

- **WHEN** the system creates a room for a lesson
- **THEN** its title is only the kind of appointment

### Requirement: Changing a booking keeps its room

The system SHALL keep the room when a lesson is moved, when one date of a series is cancelled, and when the rest of a series is changed or extended.

#### Scenario: Moved lesson

- **WHEN** a lesson with a room is moved to another time
- **THEN** its link stays the same

#### Scenario: One cancelled date

- **WHEN** one date of a series is cancelled while others are ahead
- **THEN** the other dates keep their link and it still works

#### Scenario: Changed series

- **WHEN** the remaining dates of a series get new times or additional dates
- **THEN** all of them have the link that the series had before

### Requirement: Own rooms cover bookings that are ahead

When the administrator chooses own rooms, the system SHALL give every booking ahead without a room its own room and update its invitation. Until then the booking SHALL keep showing its previous link.

#### Scenario: Existing booking

- **GIVEN** a booked lesson uses the shared link
- **WHEN** the administrator chooses own rooms and the update has run
- **THEN** the event and the portals show the link of the lesson's own room

#### Scenario: Update still waiting

- **WHEN** a booked lesson has no room yet
- **THEN** the portals show the link that its invitation contains

### Requirement: No silent use of the shared link

While own rooms are chosen, the system MUST NOT give a new booking the shared link. A booking whose room can't be created SHALL be tried again and, if that fails for good, end as a failed booking.

#### Scenario: Zoom is briefly unavailable

- **WHEN** Zoom doesn't answer during a booking and answers again before the deadline
- **THEN** the booking is confirmed with a room of its own

#### Scenario: Zoom stays unavailable

- **WHEN** no room could be created by the deadline
- **THEN** the booking fails, its time and lesson credit are free again, and the administrator is told that Zoom was the cause

### Requirement: Broken link to Zoom is visible

When Zoom refuses the stored credentials, the system SHALL tell the administrator. While own rooms are chosen, it SHALL also refuse new bookings as temporarily unavailable until she links again or chooses the shared link.

#### Scenario: Broken link with the shared link chosen

- **GIVEN** the shared link is chosen
- **WHEN** Zoom refuses the stored credentials
- **THEN** bookings go on, and only the hours page shows that Zoom has to be linked again

#### Scenario: Broken link with own rooms chosen

- **GIVEN** own rooms are chosen
- **WHEN** Zoom refuses the stored credentials
- **THEN** new bookings are refused, and the start page and the hours page of the admin portal show that Zoom has to be linked again

#### Scenario: Short outage

- **WHEN** Zoom answers with a server error or a rate limit
- **THEN** the account stays linked

#### Scenario: Linking again

- **WHEN** the administrator links a working account after that
- **THEN** new bookings are possible again

### Requirement: Administrator can unlink Zoom

The system SHALL let the administrator unlink Zoom at any time and SHALL then delete the stored credentials and choose the shared link. Bookings that have a room SHALL keep it.

#### Scenario: Unlinking with bookings ahead

- **WHEN** the administrator unlinks Zoom while lessons with rooms are ahead
- **THEN** those lessons keep their links, and new bookings use the shared link

#### Scenario: Changing the shared link

- **WHEN** the administrator changes the shared link
- **THEN** bookings with a room of their own keep the link of their room

### Requirement: Rooms end with their booking

The system SHALL delete a room in the linked Zoom account once its booking has no active date that is ahead or ended less than 24 hours ago.

#### Scenario: Cancelled booking

- **WHEN** a single booking with a room is cancelled
- **THEN** its room is deleted in Zoom and the old link no longer works

#### Scenario: Finished booking

- **WHEN** the last date of a booking ended more than 24 hours ago
- **THEN** its room is deleted in Zoom

#### Scenario: Room already gone

- **WHEN** Zoom answers that the room doesn't exist
- **THEN** the system counts it as deleted

#### Scenario: Deleted student

- **WHEN** the administrator deletes a student with upcoming lessons
- **THEN** the rooms of those lessons are deleted in Zoom
