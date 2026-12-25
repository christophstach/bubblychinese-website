import type { Range } from "@bubblychinese/contracts";
import { expect, onTestFinished, test, vi } from "vitest";
import { openCalendar } from "../src/calendar/connection";
import { CalendarError, type GoogleEvent } from "../src/calendar/google";
import { unseal } from "../src/secrets";
import { academy } from "./academy";
import { ACCOUNT, LESSONS, type Mishap } from "./calendarGoogle";
import { googleCalendar, googleUrl, signInWithGoogle } from "./google";
import { captureLogs } from "./logs";
import { anyText } from "./matchers";

const DAY = 86_400_000;
const NOON = Date.parse("2027-01-05T12:00:00Z");
const day = (days = 0): Range => ({ from: NOON + days * DAY, to: NOON + (days + 1) * DAY });
const SCOPES = ["calendar.events.owned", "calendar.freebusy", "calendar.calendarlist.readonly"].map(
  (scope) => "https://www.googleapis.com/auth/" + scope,
);
const event = (id: string, from = NOON, change: Partial<GoogleEvent> = {}): GoogleEvent => ({
  id,
  summary: "Lesson",
  start: { dateTime: new Date(from).toISOString() },
  end: { dateTime: new Date(from + 50 * 60_000).toISOString() },
  ...change,
});

const lesson = (from: number): Range => ({ from, to: from + 50 * 60_000 });

// The request for the busy times of one part.
const part = (from: number, to: number) => ({
  timeMin: new Date(from).toISOString(),
  timeMax: new Date(to).toISOString(),
  items: [{ id: LESSONS }],
});

type Person = Awaited<ReturnType<typeof academy>>["ines"];
const start = async (person: Person) =>
  googleUrl(await person("/admin/calendar/connect", "POST", {}));
// Follows Google's redirect with a person's own cookies.
const arrive = async (person: Person, address: string) => {
  const { pathname, search } = new URL(address);
  const response = await person(pathname.slice("/api/v1".length) + search);
  return { status: response.status, location: response.headers.get("location") };
};
const state = async (person: Person): Promise<unknown> => (await person("/admin/calendar")).json();
const choose = (person: Person, calendarId: string) =>
  person("/admin/calendar", "PATCH", { calendarId });

async function visit() {
  const google = googleCalendar();
  const { f, ines, mei } = await academy();
  const { entries, written } = captureLogs();
  const page = (error?: string) => ({
    status: 302,
    location: f.env.ORIGINS.admin + "/hours" + (error === undefined ? "" : "?error=" + error),
  });
  const row = () => f.db.prepare("SELECT * FROM calendar_connection").first();
  const connect = async (scope?: string) => arrive(ines, google.consent(await start(ines), scope));
  const book = (lessonState: string, endsAt = f.env.now() + 1) =>
    f.db
      .prepare(
        `INSERT INTO lessons (id,kind,student_id,starts_at,ends_at,timezone,cutoff_hours,event_id,state,created_at)
         VALUES (?1,'lesson','s-mei',?2,?3,'Europe/Berlin',24,?1,?4,0)`,
      )
      .bind(crypto.randomUUID(), endsAt - 50 * 60_000, endsAt, lessonState)
      .run();
  return {
    f,
    google,
    ines,
    mei,
    page,
    row,
    connect,
    book,
    entries,
    logs: written,
  };
}

async function connected() {
  const visited = await visit();
  await visited.connect();
  expect((await choose(visited.ines, LESSONS)).status).toBe(200);
  const calendar = await openCalendar(visited.f.env);
  if (!calendar) throw new Error("The calendar should be connected");
  visited.google.requests.length = 0;
  return { ...visited, calendar };
}

test("Ines is sent to Google for exactly the access the lessons need", async () => {
  const { f, ines } = await visit();
  const url = new URL(await start(ines));
  expect(url.origin + url.pathname).toBe("https://accounts.google.com/o/oauth2/v2/auth");
  const { state: secret, ...query } = Object.fromEntries(url.searchParams);
  expect(query).toEqual({
    client_id: f.env.CALENDAR_CLIENT_ID,
    redirect_uri: f.env.ORIGINS.admin + "/api/v1/admin/calendar/callback",
    response_type: "code",
    scope: SCOPES.join(" "),
    access_type: "offline",
    prompt: "consent",
  });
  const stored = await f.db.prepare("SELECT * FROM verification").all();
  expect(stored.results.length).toBeGreaterThan(0);
  expect(JSON.stringify(stored.results)).not.toContain(secret);
});

test("connecting seals the token, shows it nowhere and lets Ines choose a calendar", async () => {
  const { f, ines, page, row, connect } = await visit();
  const nothing = { account: null, calendarId: null, calendarName: null, calendars: null };
  expect(await state(ines)).toEqual({ state: "none", ...nothing });
  expect(await connect()).toEqual(page());
  const calendars = [
    { id: ACCOUNT, name: ACCOUNT },
    { id: LESSONS, name: "Lessons" },
  ];
  const fresh = { ...nothing, state: "connected", account: ACCOUNT, calendars };
  expect(await state(ines)).toEqual(fresh);
  expect(await openCalendar(f.env)).toBeNull();

  const chosen = { ...fresh, calendarId: LESSONS, calendarName: "Lessons" };
  expect(await (await choose(ines, LESSONS)).json()).toEqual(chosen);
  expect(await state(ines)).toEqual(chosen);
  expect(await openCalendar(f.env)).not.toBeNull();

  const sealed = (await row())?.sealed_token;
  if (typeof sealed !== "string") throw new TypeError("Nothing stored");
  expect(sealed).not.toContain("simulated");
  expect(await unseal(f.env.CALENDAR_SECRET, "calendar", sealed)).toMatch(/^simulated-refresh-/u);
  const audit = await f.db.prepare("SELECT action,actor,target,reason FROM audit").all();
  expect(audit.results.map(({ action }) => action)).toEqual([
    "calendar.connect",
    "calendar.choose",
  ]);
  expect(JSON.stringify(audit.results)).not.toContain(ACCOUNT);
});

test("Google's answer counts once, for ten minutes, in the session that asked", async () => {
  const { f, google, ines, page, row } = await visit();
  const lateAnswer = google.consent(await start(ines));
  f.advance(10 * 60_000);
  expect(await arrive(ines, lateAnswer)).toEqual(page("calendar_failed"));

  const answer = google.consent(await start(ines));
  const { pathname, search } = new URL(answer);
  const anonymous = await f.request(pathname + search, {}, "admin");
  expect(anonymous.headers.get("location")).toBe(page("calendar_failed").location);
  const { cookie } = await signInWithGoogle(f, "admin", { id: "ines" });
  const elsewhere = await f.request(pathname + search, { headers: { cookie } }, "admin");
  expect(elsewhere.headers.get("location")).toBe(page("calendar_failed").location);
  const forged = new URL(answer);
  forged.searchParams.set("state", "guessed");
  expect(await arrive(ines, forged.href)).toEqual(page("calendar_failed"));
  expect(google.requests).toEqual([]);
  expect(await row()).toBeNull();

  expect(await arrive(ines, answer)).toEqual(page());
  const requests = google.requests.length;
  expect(await arrive(ines, answer)).toEqual(page("calendar_failed"));
  expect(google.requests).toHaveLength(requests);
});

test("students can't see, connect or change the calendar", async () => {
  const { f, google, ines, mei, row } = await visit();
  expect((await mei("/admin/calendar")).status).toBe(403);
  expect((await mei("/admin/calendar/connect", "POST", {})).status).toBe(403);
  expect((await choose(mei, LESSONS)).status).toBe(403);
  const { pathname, search } = new URL(google.consent(await start(ines)));
  expect((await mei(pathname.slice("/api/v1".length) + search)).status).toBe(403);
  expect((await f.request("/api/v1/admin/calendar", {}, "admin")).status).toBe(401);
  expect(await row()).toBeNull();
});

test.each(SCOPES)("a connection without %s is refused", async (missing) => {
  const { page, row, connect } = await visit();
  const granted = SCOPES.filter((scope) => scope !== missing).join(" ");
  expect(await connect(granted)).toEqual(page("calendar_scopes"));
  expect(await row()).toBeNull();
});

test("a cancelled or failed trip to Google changes nothing and logs nothing private", async () => {
  const { google, ines, page, row, connect, entries, logs } = await visit();
  const cancelled = new URL(google.consent(await start(ines)));
  cancelled.searchParams.delete("code");
  cancelled.searchParams.set("error", "access_denied");
  expect(await arrive(ines, cancelled.href)).toEqual(page("calendar_cancelled"));
  google.failNext({ status: 500 }, "token");
  expect(await connect()).toEqual(page("calendar_failed"));
  google.failNext({ status: 403 });
  expect(await connect()).toEqual(page("calendar_failed"));
  expect(await row()).toBeNull();
  expect(entries()).toMatchObject([
    { operation: "CalendarConnection.returnFromGoogle", failure: "TemporaryFailure" },
    { operation: "CalendarConnection.returnFromGoogle", failure: "TemporaryFailure" },
  ]);
  expect(logs()).not.toMatch(/simulated-|@example/u);
});

test("only a calendar that Ines owns can be chosen", async () => {
  const { ines, connect } = await visit();
  expect((await choose(ines, LESSONS)).status).toBe(404);
  await connect();
  expect((await choose(ines, "holidays@example.test")).status).toBe(400);
  expect((await choose(ines, "someone@example.test")).status).toBe(400);
  expect(await state(ines)).toMatchObject({ calendarId: null });
});

test.each(["holding", "booked"])(
  "with a %s lesson ahead, calendar and account stay, and reconnecting works",
  async (lessonState) => {
    const { f, google, ines, page, row, connect, book } = await connected();
    await f.db.prepare("UPDATE calendar_connection SET checked_at=5,watch_since=6").run();
    await book(lessonState);
    const before = await row();
    expect((await choose(ines, ACCOUNT)).status).toBe(409);
    expect((await choose(ines, LESSONS)).status).toBe(200);
    expect(await row()).toEqual(before);

    google.revoke();
    expect(await state(ines)).toMatchObject({ state: "disconnected", calendars: null });
    expect(await connect()).toEqual(page());
    expect(await row()).toEqual({ ...before, sealed_token: anyText() });
    expect(await state(ines)).toMatchObject({ state: "connected", calendarName: "Lessons" });

    const reconnected = await row();
    google.calendars = [
      { id: "other@example.test", summary: "Other", primary: true, accessRole: "owner" },
    ];
    expect(await connect()).toEqual(page("calendar_in_use"));
    expect(await row()).toEqual(reconnected);
  },
);

test.each(["queued", "unclear"])(
  "with %s calendar jobs, calendar and account stay",
  async (jobState) => {
    const { f, google, ines, page, connect } = await connected();
    const job = (its: string) =>
      f.db
        .prepare(
          `INSERT INTO calendar_jobs (id,kind,payload,state,next_attempt,deadline,created_at)
           VALUES (?1,'cancel','{}',?1,0,0,0)`,
        )
        .bind(its)
        .run();
    await job("done");
    await job("failed");
    await job(jobState);
    expect((await choose(ines, ACCOUNT)).status).toBe(409);
    google.calendars = [
      { id: "other@example.test", summary: "Other", primary: true, accessRole: "owner" },
      { id: ACCOUNT, summary: ACCOUNT, primary: false, accessRole: "owner" },
    ];
    expect(await connect()).toEqual(page("calendar_in_use"));
    await f.db.prepare("UPDATE calendar_jobs SET state='done'").run();
    expect((await choose(ines, ACCOUNT)).status).toBe(200);
  },
);

test("without lessons ahead, calendar and account can change and checks start afresh", async () => {
  const { f, google, ines, page, row, connect, book } = await connected();
  await book("booked", f.env.now());
  await book("cancelled");
  await book("failed");
  const watched = f.db.prepare(
    "UPDATE calendar_connection SET checked_at=5,watch_since=6,watch_page='p'",
  );
  const unwatched = { checked_at: null, watch_since: null, watch_page: null };
  await watched.run();
  expect((await choose(ines, ACCOUNT)).status).toBe(200);
  expect(await row()).toMatchObject({ calendar_id: ACCOUNT, ...unwatched });
  await watched.run();
  google.calendars = [
    { id: "other@example.test", summary: "Other", primary: true, accessRole: "owner" },
  ];
  expect(await connect()).toEqual(page());
  expect(await row()).toMatchObject({
    google_account: "other@example.test",
    calendar_id: null,
    calendar_name: null,
    ...unwatched,
  });
});

test("the state is still shown while Google is unreachable", async () => {
  const { google, ines } = await connected();
  google.failNext("lost-before");
  expect(await state(ines)).toMatchObject({ state: "connected", calendars: null });
  google.failNext("lost-before");
  expect((await choose(ines, ACCOUNT)).status).toBe(503);
});

test("every write notifies the guests, and repeating one is harmless", async () => {
  const { google, calendar } = await connected();
  expect(await calendar.create(event("one"))).toBe(true);
  expect(await calendar.create(event("one", NOON + DAY))).toBe(false);
  expect(await calendar.get("one")).toMatchObject(event("one"));
  await calendar.change("one", { location: "Zoom" });
  expect(google.read("one")).toMatchObject({ ...event("one"), location: "Zoom" });
  await calendar.cancel("one");
  await calendar.cancel("one");
  await calendar.cancel("unknown");
  expect(await calendar.get("one")).toMatchObject({ status: "cancelled" });
  expect(await calendar.get("unknown")).toBeNull();
  const writes = google.requests.filter(
    ({ method, url }) => method !== "GET" && url.includes("/events"),
  );
  expect(writes.map(({ method }) => method)).toEqual([
    "POST",
    "POST",
    "PATCH",
    "DELETE",
    "DELETE",
    "DELETE",
  ]);
  for (const { url } of writes) expect(new URL(url).searchParams.get("sendUpdates")).toBe("all");
  // One token serves all calls of one calendar.
  expect(google.requests.filter(({ url }) => url.endsWith("/token"))).toHaveLength(1);
});

test("a date of a repeating event is read and changed by itself", async () => {
  const { google, calendar } = await connected();
  const zone = "Europe/Berlin";
  await calendar.create({
    id: "series",
    start: { dateTime: "2027-03-16T10:00:00", timeZone: zone },
    end: { dateTime: "2027-03-16T10:50:00", timeZone: zone },
    recurrence: ["RRULE:FREQ=WEEKLY;BYDAY=TU;COUNT=4", "EXDATE;TZID=Europe/Berlin:20270323T100000"],
  });
  await calendar.cancel("series_20270316T090000Z");
  await calendar.change("series_20270330T080000Z", { location: "Zoom" });
  const range = { from: Date.parse("2027-03-01"), to: Date.parse("2027-05-01") };
  expect((await calendar.events(range)).events).toMatchObject([
    { id: "series_20270330T080000Z", recurringEventId: "series", location: "Zoom" },
    { id: "series_20270406T080000Z", recurringEventId: "series" },
  ]);
  expect(await calendar.busy(range)).toHaveLength(2);
  expect(google.read("series")).toMatchObject({ id: "series" });
});

// Checked against the real Google on 24 December 2026.
test("a date that a rule lost is cancelled, and can't be deleted or changed", async () => {
  const { google, calendar } = await connected();
  const zone = "Europe/Berlin";
  const create = (id: string) =>
    calendar.create({
      id,
      start: { dateTime: "2027-03-02T10:00:00", timeZone: zone },
      end: { dateTime: "2027-03-02T10:50:00", timeZone: zone },
      recurrence: [
        "RRULE:FREQ=WEEKLY;BYDAY=TU;UNTIL=20270323T090000Z",
        "EXDATE;TZID=Europe/Berlin:20270309T100000",
      ],
    });
  await create("old");
  const [first, skipped, moved, last] = ["0302", "0309", "0316", "0323"].map(
    (date) => "old_2027" + date + "T090000Z",
  );
  await calendar.change(String(moved), { start: { dateTime: "2027-03-17T09:00:00Z" } });
  await calendar.change("old", {
    recurrence: [
      "RRULE:FREQ=WEEKLY;BYDAY=TU;UNTIL=20270305T000000Z",
      "EXDATE;TZID=Europe/Berlin:20270309T100000",
    ],
  });
  const answer = async (id: string | undefined, method: "change" | "cancel") => {
    const { length } = google.requests;
    await calendar[method](String(id), {}).catch(() => {});
    expect(google.requests).toHaveLength(length + 1);
    return calendar[method](String(id), {}).then(
      () => "done",
      (error: unknown) => (error instanceof CalendarError ? error.code : "broken"),
    );
  };
  for (const id of [skipped, last]) {
    // oxlint-disable-next-line no-await-in-loop -- one after another
    expect(await calendar.get(String(id))).toMatchObject({
      status: "cancelled",
      start: { dateTime: anyText() },
    });
    for (const method of ["change", "cancel"] as const)
      // oxlint-disable-next-line no-await-in-loop -- one after another
      expect(await answer(id, method)).toBe("http_400");
  }
  // Deleted already, never part of the rule, and still there.
  expect(await answer(moved, "cancel")).toBe("done");
  expect(await calendar.get("old_20270303T090000Z")).toBeNull();
  expect(await answer("old_20270303T090000Z", "cancel")).toBe("done");
  expect(await calendar.get(String(first))).not.toHaveProperty("status", "cancelled");
  // The whole event takes its dates along.
  await calendar.cancel("old");
  expect(await calendar.get(String(first))).toMatchObject({ status: "cancelled" });
  expect(await answer(first, "cancel")).toBe("done");
});

const writes = [
  ["create", (calendar) => calendar.create(event("new"))],
  ["change", (calendar) => calendar.change("old", { location: "Zoom" })],
  ["cancel", (calendar) => calendar.cancel("old")],
] satisfies [
  string,
  (calendar: Awaited<ReturnType<typeof connected>>["calendar"]) => Promise<unknown>,
][];
const outcomes: [Mishap, "refused" | "unclear"][] = [
  ["lost-before", "unclear"],
  ["lost-after", "unclear"],
  [{ status: 500 }, "unclear"],
  [{ status: 503 }, "unclear"],
  [{ status: 401, reason: "authError" }, "unclear"],
  [{ status: 429, reason: "rateLimitExceeded" }, "unclear"],
  [{ status: 403, reason: "rateLimitExceeded" }, "unclear"],
  [{ status: 403, reason: "userRateLimitExceeded" }, "unclear"],
  [{ status: 403, reason: "quotaExceeded" }, "unclear"],
  [{ status: 403, reason: "forbidden" }, "refused"],
  [{ status: 400, reason: "invalid" }, "refused"],
];
test.each(writes)("a failed %s tells a refusal from an unclear end", async (_, write) => {
  const { google, calendar } = await connected();
  google.put(event("old"));
  for (const [mishap, kind] of outcomes) {
    google.failNext(mishap);
    // oxlint-disable-next-line no-await-in-loop -- each call takes the one mishap prepared for it
    const error: unknown = await write(calendar).catch((thrown: unknown) => thrown);
    expect(error, JSON.stringify(mishap)).toMatchObject({ name: "CalendarError", kind });
    expect(String(error)).not.toContain(ACCOUNT);
  }
});

test("a change to an event that is gone is refused", async () => {
  const { calendar } = await connected();
  await expect(calendar.change("gone", {})).rejects.toMatchObject({ kind: "refused" });
});

test("a lost token request is unclear, and the next call asks again", async () => {
  const { f, google, calendar } = await connected();
  for (const mishap of ["lost-before", { status: 500 }, { status: 401 }] as const) {
    google.failNext(mishap, "token");
    // oxlint-disable-next-line no-await-in-loop -- each step takes the answer prepared for it
    await expect(calendar.create(event("one"))).rejects.toMatchObject({ kind: "unclear" });
  }
  await calendar.create(event("one"));
  expect(google.read("one")).toBeDefined();
  expect(await openCalendar(f.env)).not.toBeNull();
});

test("a connection that Google or a new secret ended is marked", async () => {
  const { f, google, ines, calendar, connect } = await connected();
  google.revoke();
  await expect(calendar.busy(day())).rejects.toMatchObject({ kind: "disconnected" });
  expect(await openCalendar(f.env)).toBeNull();
  expect(await state(ines)).toMatchObject({ state: "disconnected", account: ACCOUNT });
  await connect();
  f.env.CALENDAR_SECRET = "another-seal-secret-another-seal-xxxx";
  const locked = await openCalendar(f.env);
  await expect(locked?.busy(day())).rejects.toMatchObject({ kind: "disconnected" });
  expect(await openCalendar(f.env)).toBeNull();
});

test("an old token's end leaves a newer connection alone", async () => {
  const { f, google, calendar, connect } = await connected();
  google.revoke();
  await connect();
  await expect(calendar.busy(day())).rejects.toMatchObject({ kind: "disconnected" });
  expect(await openCalendar(f.env)).not.toBeNull();
});

test("busy times come in parts of 60 days and leave out free and cancelled events", async () => {
  const { google, calendar } = await connected();
  google.put(event("first"));
  google.put(event("free", NOON + DAY, { transparency: "transparent" }));
  google.put(event("gone", NOON + DAY, { status: "cancelled" }));
  google.put(event("last", NOON + 111 * DAY));
  google.put(event("elsewhere", NOON + DAY), ACCOUNT);
  const range = { from: NOON, to: NOON + 112 * DAY };
  expect(await calendar.busy(range)).toEqual([lesson(NOON), lesson(NOON + 111 * DAY)]);
  const parts = google.requests
    .filter(({ url }) => url.endsWith("/freeBusy"))
    .map(({ body }): unknown => JSON.parse(body));
  expect(parts).toEqual([part(NOON, NOON + 60 * DAY), part(NOON + 60 * DAY, NOON + 112 * DAY)]);
});

test("busy times that Google can't tell never count as free", async () => {
  const { google, calendar } = await connected();
  google.busyError = "internalError";
  await expect(calendar.busy(day())).rejects.toMatchObject({ kind: "unclear" });
  google.busyError = null;
  google.calendars = [];
  await expect(calendar.busy(day())).rejects.toMatchObject({ kind: "unclear" });
  google.failNext({ status: 200 });
  await expect(calendar.busy(day())).rejects.toMatchObject({ kind: "unclear" });
});

test("events are read across pages, and too many are an error", async () => {
  const { google, calendar } = await connected();
  google.pageSize = 1;
  google.put(event("before", NOON - 50 * 60_000));
  google.put(event("running", NOON - 1));
  google.put(event("gone", NOON, { status: "cancelled" }));
  google.put(event("free", NOON, { transparency: "transparent" }));
  google.put(event("after", NOON + DAY));
  const { events, timezone } = await calendar.events(day());
  expect(events.map(({ id }) => id)).toEqual(["running", "free"]);
  expect(timezone).toBe("UTC");
  for (let index = 0; index < 12; index += 1) google.put(event("many" + index));
  await expect(calendar.events(day())).rejects.toMatchObject({ kind: "unclear" });
});

test("changes since a moment include deleted events", async () => {
  let time = NOON;
  const { google, calendar } = await connected();
  Object.assign(google, { now: () => time });
  google.put(event("old"));
  time += 1000;
  google.put(event("new"));
  await calendar.cancel("new");
  google.put(event("later", NOON + 2 * DAY));
  expect(await calendar.changedSince(time, day())).toMatchObject({
    events: [{ id: "new", status: "cancelled" }],
    timezone: "UTC",
    nextPageToken: null,
  });
});

test("a request to Google ends after eight seconds", async () => {
  const { calendar } = await connected();
  const timeout = vi.spyOn(AbortSignal, "timeout").mockImplementation(() => AbortSignal.abort());
  onTestFinished(() => {
    timeout.mockRestore();
  });
  const answer = globalThis.fetch;
  vi.stubGlobal("fetch", (input: string, init: RequestInit) => {
    init.signal?.throwIfAborted();
    return answer(input, init);
  });
  onTestFinished(() => {
    vi.stubGlobal("fetch", answer);
  });
  await expect(calendar.busy(day())).rejects.toMatchObject({ kind: "unclear" });
  expect(timeout).toHaveBeenCalledWith(8000);
});

test("malformed Google 200 replies fail as unclear and unknown extra fields are stripped", async () => {
  const { f, ines, page, row, connect, logs } = await visit();
  const answer = globalThis.fetch;
  onTestFinished(() => {
    vi.stubGlobal("fetch", answer);
  });
  let override: ((url: URL) => Response | null) | null = null;
  vi.stubGlobal("fetch", (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(new Request(input, init).url);
    const custom = override?.(url) ?? null;
    return custom ? Promise.resolve(custom) : answer(input, init);
  });

  const secret = "google-raw-body-secret-marker";
  for (const body of [
    { access_token: 123, extra: secret },
    { access_token: "tok", refresh_token: 42, extra: secret },
    { access_token: "tok", scope: ["calendar"], extra: secret },
  ]) {
    override = (url) => (url.pathname === "/token" ? Response.json(body) : null);
    // oxlint-disable-next-line no-await-in-loop -- each step installs its own response override
    expect(await connect()).toEqual(page("calendar_failed"));
  }
  expect(await row()).toBeNull();

  override = (url) =>
    url.pathname.endsWith("/calendarList")
      ? Response.json({ items: [{ id: 123, primary: true, extra: secret }] })
      : null;
  expect(await connect()).toEqual(page("calendar_failed"));
  expect(await row()).toBeNull();

  override = null;
  expect(await connect()).toEqual(page());
  expect((await choose(ines, LESSONS)).status).toBe(200);
  const live = await openCalendar(f.env);
  if (!live) throw new Error("The calendar should be connected");

  override = (url) =>
    url.pathname.endsWith("/freeBusy")
      ? Response.json({ calendars: { [LESSONS]: { busy: [{ start: 1, end: 2 }] } } })
      : null;
  await expect(live.busy(day())).rejects.toMatchObject({ kind: "unclear" });

  override = (url) =>
    url.pathname.endsWith("/events/bad-event")
      ? Response.json({ id: "bad-event", attendees: [{ responseStatus: "declined" }] })
      : null;
  await expect(live.get("bad-event")).rejects.toMatchObject({ kind: "unclear" });

  override = (url) =>
    url.pathname.endsWith("/events")
      ? Response.json({ timeZone: "UTC", items: [], nextPageToken: 123 })
      : null;
  await expect(live.events(day())).rejects.toMatchObject({ kind: "unclear" });

  override = (url) =>
    url.pathname.endsWith("/events")
      ? Response.json({
          timeZone: "UTC",
          items: [{ id: "e1", guestsCanModify: "yes" }],
        })
      : null;
  await expect(live.changedSince(null, day())).rejects.toMatchObject({ kind: "unclear" });

  override = (url) =>
    url.pathname.endsWith("/events/extra-event")
      ? Response.json({ id: "extra-event", etag: "ignored", creator: { email: secret } })
      : null;
  expect(await live.get("extra-event")).toEqual({ id: "extra-event" });
  expect(logs()).not.toContain(secret);
});
