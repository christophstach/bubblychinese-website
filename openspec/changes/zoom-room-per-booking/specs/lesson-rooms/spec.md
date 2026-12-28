# Spec Delta

## Purpose

Decides which online room each call, trial and lesson takes place in, so that a student's link opens only the rooms meant for them, and lets Ines link her Zoom account for this if she wants to.

## ADDED Requirements

### Requirement: Linking Zoom is optional

The system SHALL work without a linked Zoom account. While none is linked, bookings without a room of their own SHALL use the Zoom link that the administrator entered with her hours.

#### Scenario: Booking without a linked account

- **GIVEN** no Zoom account is linked and a shared Zoom link is entered
- **WHEN** somebody books a call, trial or lesson
- **THEN** the invitation and the portals show the shared link

#### Scenario: Neither a linked account nor a shared link

- **GIVEN** no Zoom account is linked and no shared Zoom link is entered
- **WHEN** somebody tries to book
- **THEN** the booking is refused as temporarily unavailable

#### Scenario: Linked account without a shared link

- **GIVEN** a working Zoom account is linked and no shared Zoom link is entered
- **WHEN** somebody books an available time
- **THEN** the booking is accepted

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

While a Zoom account is linked, the system SHALL give each new call, trial and single lesson a room of its own, and each weekly series one room for all its dates.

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

### Requirement: Linking covers bookings that are ahead

When a Zoom account is linked, the system SHALL give every booking ahead without a room its own room and update its invitation. Until then the booking SHALL keep showing its previous link.

#### Scenario: Existing booking

- **GIVEN** a booked lesson uses the shared link
- **WHEN** the administrator links Zoom and the update has run
- **THEN** the event and the portals show the link of the lesson's own room

#### Scenario: Update still waiting

- **WHEN** a booked lesson has no room yet
- **THEN** the portals show the link that its invitation contains

### Requirement: No silent use of the shared link

While a Zoom account is linked, the system MUST NOT give a new booking the shared link. A booking whose room can't be created SHALL be tried again and, if that fails for good, end as a failed booking.

#### Scenario: Zoom is briefly unavailable

- **WHEN** Zoom doesn't answer during a booking and answers again before the deadline
- **THEN** the booking is confirmed with a room of its own

#### Scenario: Zoom stays unavailable

- **WHEN** no room could be created by the deadline
- **THEN** the booking fails, its time and lesson credit are free again, and the administrator is told that Zoom was the cause

### Requirement: Broken link to Zoom is visible

When Zoom refuses the stored credentials, the system SHALL refuse new bookings as temporarily unavailable and tell the administrator until she links again or unlinks.

#### Scenario: Credentials no longer valid

- **WHEN** Zoom refuses the stored credentials
- **THEN** the start page and the hours page of the admin portal show that Zoom has to be linked again

#### Scenario: Short outage

- **WHEN** Zoom answers with a server error or a rate limit
- **THEN** the account stays linked

#### Scenario: Linking again

- **WHEN** the administrator links a working account after that
- **THEN** new bookings are possible again

### Requirement: Administrator can unlink Zoom

The system SHALL let the administrator unlink Zoom at any time and SHALL then delete the stored credentials. Bookings that have a room SHALL keep it.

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
