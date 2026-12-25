import { Result } from "effect";
import { expect, test } from "vitest";
import {
  decodeCalendarList,
  decodeEventList,
  decodeFreeBusyCalendar,
  decodeFreeBusyResponse,
  decodeGoogleError,
  decodeGoogleEvent,
  decodeJob,
  decodeStoredJob,
  decodeTokenError,
  decodeTokenResponse,
  decodeWatchPage,
  InvalidJobPayloadError,
  InvalidWatchPageError,
  type GoogleEvent,
  type Job,
  type Progress,
} from "../src/calendar/payload";

const START_MS = Date.parse("2027-01-12T09:00:00.000Z");
const END_MS = Date.parse("2027-01-12T09:50:00.000Z");
const LATER_MS = Date.parse("2027-01-13T09:00:00.000Z");

const sampleEvent = (id: string, extra: Partial<GoogleEvent> = {}): GoogleEvent => ({
  id,
  summary: "Chinese lesson",
  description: '<a href="https://public.example.test/booking#l.abc">Move or cancel</a>',
  location: "https://zoom.example.test/j/1",
  start: { dateTime: new Date(START_MS).toISOString(), timeZone: "Europe/Berlin" },
  end: { dateTime: new Date(END_MS).toISOString(), timeZone: "Europe/Berlin" },
  attendees: [{ email: "mei@example.test", responseStatus: "needsAction" }],
  visibility: "private",
  guestsCanModify: false,
  guestsCanInviteOthers: false,
  ...extra,
});

test("legacy jobs survive and malformed progress fails closed", () => {
  expect(decodeJob('{"kind":"cancel","lessonId":"l"}')).toEqual({ kind: "cancel", lessonId: "l" });
  expect(() => decodeJob('{"kind":"cancel","lessonId":"l","progress":{"step":"bad"}}')).toThrow();

  for (const step of ["new", "sent", "ending"] as const) {
    const progress: Progress = {
      step,
      landedBy: step === "new" ? 0 : START_MS,
      live: step === "new" ? [] : ["e1"],
      undo: step === "ending" ? ["e1"] : null,
      ended: step === "ending" ? ["old"] : [],
    };
    expect(decodeJob(JSON.stringify({ kind: "cancel", lessonId: "l", progress }))).toEqual({
      kind: "cancel",
      lessonId: "l",
      progress,
    });
  }

  for (const raw of [
    '{"kind":"cancel","lessonId":"l","progress":null}',
    '{"kind":"cancel","lessonId":"l","progress":{}}',
    '{"kind":"cancel","lessonId":"l","progress":{"step":"new","landedBy":"0","live":[],"undo":null,"ended":[]}}',
    '{"kind":"cancel","lessonId":"l","progress":{"step":"sent","landedBy":null,"live":[],"undo":null,"ended":[]}}',
    '{"kind":"cancel","lessonId":"l","progress":{"step":"sent","landedBy":0,"live":[1],"undo":null,"ended":[]}}',
    '{"kind":"cancel","lessonId":"l","progress":{"step":"sent","landedBy":0,"live":[],"undo":"e1","ended":[]}}',
    '{"kind":"cancel","lessonId":"l","progress":{"step":"sent","landedBy":0,"live":[],"undo":null,"ended":[1]}}',
  ]) {
    expect(() => decodeJob(raw)).toThrow(InvalidJobPayloadError);
  }
});

test("all job kinds decode representative serialized payloads and preserve optional fields", () => {
  const createJob: Job = {
    kind: "create",
    seriesId: "ser-1",
    lessonIds: ["l1", "l2"],
    events: [
      sampleEvent("e1", { recurrence: ["RRULE:FREQ=WEEKLY;BYDAY=TU;COUNT=2"] }),
      sampleEvent("e2"),
    ],
  };
  expect(decodeJob(JSON.stringify(createJob))).toEqual(createJob);

  const moveWithoutPackages: Job = {
    kind: "move",
    lessonId: "l1",
    from: { from: START_MS, to: END_MS },
    to: { from: LATER_MS, to: LATER_MS + 50 * 60_000 },
  };
  const decodedMove = decodeJob(JSON.stringify(moveWithoutPackages));
  expect(decodedMove).toEqual(moveWithoutPackages);
  expect("packages" in decodedMove).toBe(false);
  expect("progress" in decodedMove).toBe(false);

  const moveWithPackages: Job = {
    ...moveWithoutPackages,
    packages: { from: "pkg-a", to: null },
  };
  expect(decodeJob(JSON.stringify(moveWithPackages))).toEqual(moveWithPackages);

  const restMinimal: Job = {
    kind: "rest",
    seriesId: "ser-1",
    from: START_MS,
    events: [sampleEvent("new-rep", { recurrence: ["RRULE:FREQ=WEEKLY;COUNT=2"] })],
  };
  const decodedRestMinimal = decodeJob(JSON.stringify(restMinimal));
  expect(decodedRestMinimal).toEqual(restMinimal);
  expect("packages" in decodedRestMinimal).toBe(false);
  expect("lessonIds" in decodedRestMinimal).toBe(false);

  const restFull: Job = {
    ...restMinimal,
    packages: [{ lessonId: "l1", from: "pkg-a", to: "pkg-b" }],
    lessonIds: ["l1", "l2"],
  };
  expect(decodeJob(JSON.stringify(restFull))).toEqual(restFull);

  const zoomJob: Job = { kind: "zoom", eventId: "e1" };
  expect(decodeJob(JSON.stringify(zoomJob))).toEqual(zoomJob);
});

test("terminal scrubbed empty payload is accepted only on completed or failed rows", () => {
  expect(() => decodeJob("{}")).toThrow(InvalidJobPayloadError);
  expect(decodeStoredJob("{}", "done")).toBeNull();
  expect(decodeStoredJob("{}", "failed")).toBeNull();
  expect(decodeStoredJob(" { } ", "done")).toBeNull();
  expect(() => decodeStoredJob("{}", "queued")).toThrow(InvalidJobPayloadError);
  expect(() => decodeStoredJob("{}", "unclear")).toThrow(InvalidJobPayloadError);
  expect(() => decodeStoredJob('{"kind":"unknown"}', "done")).toThrow(InvalidJobPayloadError);
  expect(() => decodeStoredJob("broken", "failed")).toThrow(InvalidJobPayloadError);
  expect(decodeStoredJob('{"kind":"zoom","eventId":"e1"}', "queued")).toEqual({
    kind: "zoom",
    eventId: "e1",
  });
});

test("decode errors never leak raw payload or watch input", () => {
  const secret = "secret-visitor-link-token-12345";
  let jobError: unknown;
  try {
    decodeJob(`{"kind":"cancel","lessonId":"${secret}","progress":{"step":"bad"}}`);
  } catch (error) {
    jobError = error;
  }
  expect(jobError).toBeInstanceOf(InvalidJobPayloadError);
  expect(String(jobError)).not.toContain(secret);

  let parseError: unknown;
  try {
    decodeJob(secret);
  } catch (error) {
    parseError = error;
  }
  expect(parseError).toBeInstanceOf(InvalidJobPayloadError);
  expect(String(parseError)).not.toContain(secret);

  let watchError: unknown;
  try {
    decodeWatchPage(`{"token":"${secret}","startedAt":1,"from":10,"to":5}`);
  } catch (error) {
    watchError = error;
  }
  expect(watchError).toBeInstanceOf(InvalidWatchPageError);
  expect(String(watchError)).not.toContain(secret);
});

test("Google response schemas decode valid payloads, strip unknown fields and reject malformed ones", () => {
  expect(decodeTokenError({ error: "invalid_grant", error_description: "revoked" })).toEqual(
    Result.succeed({ error: "invalid_grant" }),
  );
  expect(Result.isFailure(decodeTokenError({ error: "invalid_client" }))).toBe(true);

  expect(
    decodeTokenResponse({
      access_token: "acc",
      refresh_token: "ref",
      scope: "s1 s2",
      token_type: "Bearer",
      expires_in: 3599,
    }),
  ).toEqual(Result.succeed({ access_token: "acc", refresh_token: "ref", scope: "s1 s2" }));
  for (const bad of [
    {},
    { access_token: "" },
    { access_token: "acc", refresh_token: 123 },
    { access_token: "acc", scope: ["s1"] },
  ]) {
    expect(Result.isFailure(decodeTokenResponse(bad))).toBe(true);
  }

  expect(
    decodeGoogleError({
      error: { code: 403, message: "private@example.test", errors: [{ reason: "quotaExceeded" }] },
    }),
  ).toEqual(Result.succeed({ error: { errors: [{ reason: "quotaExceeded" }] } }));
  expect(Result.isFailure(decodeGoogleError({ error: { errors: [{ reason: 42 }] } }))).toBe(true);

  expect(
    decodeCalendarList({
      kind: "calendar#calendarList",
      items: [
        {
          id: "owner@example.test",
          summary: "Owner",
          primary: true,
          accessRole: "owner",
        },
      ],
    }),
  ).toEqual(
    Result.succeed({
      items: [{ id: "owner@example.test", summary: "Owner", primary: true }],
    }),
  );
  expect(Result.isFailure(decodeCalendarList({ items: [{ id: 123, primary: true }] }))).toBe(true);

  expect(
    decodeFreeBusyResponse({
      kind: "calendar#freeBusy",
      calendars: { cal1: { busy: [] } },
    }),
  ).toEqual(Result.succeed({ calendars: { cal1: { busy: [] } } }));
  expect(
    decodeFreeBusyCalendar({
      busy: [{ start: "2027-01-12T09:00:00Z", end: "2027-01-12T09:50:00Z" }],
    }),
  ).toEqual(
    Result.succeed({ busy: [{ start: "2027-01-12T09:00:00Z", end: "2027-01-12T09:50:00Z" }] }),
  );
  expect(Result.isFailure(decodeFreeBusyCalendar({ busy: [{ start: 1, end: 2 }] }))).toBe(true);
  expect(Result.isFailure(decodeFreeBusyCalendar({ errors: [{ reason: "internalError" }] }))).toBe(
    true,
  );

  expect(decodeEventList({ timeZone: "UTC" })).toEqual(Result.succeed({ timeZone: "UTC" }));
  expect(
    decodeEventList({
      kind: "calendar#events",
      timeZone: "UTC",
      nextPageToken: "100",
      items: [{ id: "e1", etag: "ignored", start: { dateTime: "not-a-date" } }],
    }),
  ).toEqual(
    Result.succeed({
      timeZone: "UTC",
      nextPageToken: "100",
      items: [{ id: "e1", start: { dateTime: "not-a-date" } }],
    }),
  );
  for (const bad of [
    { items: [] },
    { timeZone: "UTC", nextPageToken: "" },
    { timeZone: "UTC", nextPageToken: 100 },
    { timeZone: "UTC", items: [{ id: "ok" }, { missingId: true }] },
  ]) {
    expect(Result.isFailure(decodeEventList(bad))).toBe(true);
  }

  expect(
    decodeGoogleEvent({
      id: "e1",
      etag: "extra",
      attendees: [{ email: "mei@example.test", responseStatus: "declined", self: false }],
    }),
  ).toEqual(
    Result.succeed({
      id: "e1",
      attendees: [{ email: "mei@example.test", responseStatus: "declined" }],
    }),
  );
  for (const bad of [
    { id: "e1", guestsCanModify: "yes" },
    { id: "e1", attendees: [{ responseStatus: "declined" }] },
    { id: 123 },
  ]) {
    expect(Result.isFailure(decodeGoogleEvent(bad))).toBe(true);
  }
});

test("decodeWatchPage accepts valid ranges and rejects invalid tokens or reversed ranges", () => {
  expect(
    decodeWatchPage(
      JSON.stringify({ token: "100", startedAt: START_MS, from: START_MS, to: END_MS }),
    ),
  ).toEqual({ token: "100", startedAt: START_MS, from: START_MS, to: END_MS });
  for (const bad of [
    "not-json",
    JSON.stringify({ token: "", startedAt: START_MS, from: START_MS, to: END_MS }),
    JSON.stringify({ token: "100", startedAt: START_MS, from: END_MS, to: END_MS }),
    JSON.stringify({ token: "100", startedAt: START_MS, from: END_MS, to: START_MS }),
    JSON.stringify({ token: "100", startedAt: "bad", from: START_MS, to: END_MS }),
  ]) {
    expect(() => decodeWatchPage(bad)).toThrow(InvalidWatchPageError);
  }
});
