# Tasks

## 1. Zoom account

- [x] 1.1 Write the click-by-click guide for Ines in `infra/README.md` (create the Server-to-Server OAuth app, add the two scopes, activate it, copy the three values, turn on passcodes in links) and note that `CALENDAR_SECRET` also protects the Zoom access. Verify every step against Zoom's current documentation
- [ ] 1.2 With credentials from Ines, run a throwaway script outside the repository that creates and deletes a type 3 room. Verify and record in design.md: `me` works, the link contains the passcode, the waiting room is on, the exact scopes, the errors for wrong credentials, missing scopes and a missing room, and whether deleting a meeting affects cloud recordings. Update the design before going on if one of these differs

## 2. Zoom client and storage

- [x] 2.1 Add the tables `zoom_connection` (with the choice `rooms`, `shared` by default) and `zoom_rooms` with a generated migration. Verify that the schema and migration history tests pass and that `slots` and its triggers are unchanged
- [x] 2.2 Build the Zoom client in `apps/api/src/zoom/` (token, create, delete) with `effect/Schema` decoding, timeouts and the three failure kinds of the calendar client. Add a simulated Zoom to `apps/api/tests`. Verify with tests for success, wrong credentials, missing scope, 429, 5xx, timeout and a room that is gone

## 3. Linking and choosing

- [x] 3.1 Add the contracts to read, link and unlink Zoom and to choose the kind of link, and regenerate the answer checks. Verify that `answers.test.ts` and `contract.test.ts` pass
- [x] 3.2 Implement status, linking with the test room, and unlinking, for the administrator only and with audit entries that leave out the secret. Verify with tests for each scenario of "Administrator links a Zoom account", "Zoom credentials stay secret" and "Administrator can unlink Zoom", including `captureLogs()`
- [x] 3.3 Implement the choice between the shared link and own rooms. Verify with tests for each scenario of "Administrator chooses the kind of link"

## 4. Rooms for bookings

- [x] 4.1 Add the one function that decides a lesson's link and use it in the lesson answers of both portals. Verify with tests for a lesson with a room, without one, and after unlinking
- [x] 4.2 Add `ensureRoom` to `create` and `rest` jobs, counted in the request budget, and name Zoom in the failure message. Verify with tests for single bookings, a series with dates off the rule, a changed and extended series, a moved lesson, a retry after a lost answer, two jobs at once, and failure at the deadline
- [x] 4.3 Let `zoom` jobs ensure the room and skip events that already have the right link, and queue them when own rooms are chosen. Verify with tests for choosing them with bookings ahead, for switching back, and for changing the shared link afterwards
- [x] 4.4 Change `openAcademy` so that own rooms need a working account instead of a shared link, and a broken one stops bookings only then, and mark the connection as disconnected when Zoom refuses the credentials. Verify with tests for all combinations in the spec

## 5. Cleanup

- [ ] 5.1 Add the schedule step that deletes rooms of bookings that are over, within the shared request budget. Verify with tests for a cancelled, failed, finished and partly cancelled booking, a deleted student, a room that is gone, an unlinked account and a room of another account

## 6. Admin portal and texts

- [x] 6.1 Add the Zoom panel to **Hours** with the states not linked, linked and disconnected, the choice between **One shared link** and **Own room for each booking**, and a confirmation that names the updated invitations before switching to own rooms and one before unlinking. Explain at the shared link when it is used. Verify with DOM tests including axe
- [x] 6.2 Show the broken link on **Today** while own rooms are chosen. Verify with a DOM test
- [x] 6.3 Update the privacy page about rooms on Zoom, true with and without a linked account, and `AGENTS.md` where it describes the API. Verify with `pnpm --filter @bubblychinese/web test`

## 7. Integration

- [x] 7.1 Add a browser journey with a simulated Zoom: Ines links Zoom, chooses own rooms, a student books, and both portals show the lesson's own room. Verify with `pnpm build` and `pnpm test:identity`
- [ ] 7.2 Run `pnpm check` and `pnpm --filter @bubblychinese/api test:d1` and verify that both pass
