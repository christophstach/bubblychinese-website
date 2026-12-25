// Free of test-runner code, so the browser tests can use it too.
import { Schema } from "effect";
import { instantsOf, spanOf } from "../src/academyTime";
import type { GoogleEvent } from "../src/calendar/google";
import { GoogleEventSchema } from "../src/calendar/payload";

// What the platform sends. A change names only the fields it changes.
const { id: _id, ...changeable } = GoogleEventSchema.fields;
const decodeChange = Schema.decodeUnknownSync(
  Schema.fromJsonString(Schema.Struct({ ...changeable, id: Schema.optionalKey(Schema.String) })),
);
const decodeEvent = Schema.decodeUnknownSync(Schema.fromJsonString(GoogleEventSchema));
const decodeQuestion = Schema.decodeUnknownSync(
  Schema.fromJsonString(
    Schema.Struct({
      timeMin: Schema.String,
      timeMax: Schema.String,
      items: Schema.Array(Schema.Struct({ id: Schema.String })),
    }),
  ),
);

export const CALENDAR_CLIENT = { id: "calendar-test-client", secret: "calendar-test-secret" };
export const ACCOUNT = "calendar.owner@example.test";
export const LESSONS = "lessons@group.calendar.google.test";

const TOKENS = "https://oauth2.googleapis.com/token";
const API = "https://www.googleapis.com/calendar/v3/";
const DAY_MS = 86_400_000;
const WEEKDAYS = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];

interface GoogleRequest {
  method: string;
  url: string;
  authorization: string | null;
  body: string;
}
// A status answers without doing anything. The lost ones never answer, before or after doing it.
// One that is lost and late takes effect only when it lands.
// With "none" that call works, so that a later one can go wrong.
export type Mishap =
  | { status: number; reason?: string }
  | "lost-before"
  | "lost-after"
  | "lost-late"
  | "none";

interface Stored {
  event: GoogleEvent;
  updated: number;
}
type Times = NonNullable<GoogleEvent["start"]>;

const compact = (time: number) =>
  new Date(time).toISOString().replaceAll(/[-:]/gu, "").replace(".000", "");
// Reads 20270112T090000Z, or a time on a clock such as 20270112T100000.
const spread = (value: string) =>
  value.replace(
    /^(\d{4})(\d\d)(\d\d)(?:T(\d\d)(\d\d)(\d\d))?/u,
    (_, y, m, d, h, min, s) =>
      [y, m, d].join("-") + (h === undefined ? "T23:59:59Z" : "T" + [h, min, s].join(":")),
  );

function instant(times: Times | undefined, calendarZone = "UTC"): number {
  const { dateTime, date, timeZone = "UTC" } = times ?? {};
  if (dateTime === undefined)
    return date === undefined ? Number.NaN : spanOf(date, "00:00", "24:00", calendarZone).from;
  if (/(?:Z|[+-]\d\d:\d\d)$/u.test(dateTime)) return Date.parse(dateTime);
  return instantsOf(dateTime.slice(0, 10), dateTime.slice(11, 16), timeZone)[0] ?? Number.NaN;
}

// The day and time a clock in this timezone shows.
const onClock = (time: number, timeZone: string) =>
  new Intl.DateTimeFormat("sv-SE", { timeZone, dateStyle: "short", timeStyle: "short" })
    .format(time)
    .split(" ");

// The dates of a weekly rule with BYDAY, COUNT, UNTIL and EXDATE. Other rules are not simulated.
function dates({ start, recurrence = [] }: GoogleEvent): number[] {
  const first = instant(start);
  const zone = start?.timeZone ?? "UTC";
  const [day = "", time = ""] = onClock(first, zone);
  const rule = new Map(
    (recurrence.find((line) => line.startsWith("RRULE:")) ?? "")
      .slice("RRULE:".length)
      .split(";")
      .map((part): [string, string] => {
        const [name = "", value = ""] = part.split("=", 2);
        return [name, value];
      }),
  );
  if (rule.get("FREQ") !== "WEEKLY") throw new Error("Only weekly events are simulated");
  const midnight = Date.parse(day + "T00:00:00Z");
  const days = rule.get("BYDAY")?.split(",") ?? [WEEKDAYS[new Date(midnight).getUTCDay()]];
  const until = Date.parse(spread(rule.get("UNTIL") ?? "20991231T000000Z"));
  const count = Number(rule.get("COUNT") ?? 1000);
  const skipped = new Set(
    recurrence
      .filter((line) => line.startsWith("EXDATE"))
      .flatMap((line) => line.slice(line.indexOf(":") + 1).split(","))
      .map((value) => instant({ dateTime: spread(value), timeZone: zone })),
  );
  const found: number[] = [];
  for (let offset = 0; offset < 400 && found.length < count; offset += 1) {
    const date = new Date(midnight + offset * DAY_MS);
    const [at] = instantsOf(date.toISOString().slice(0, 10), time, zone);
    if (at !== undefined && at <= until && days.includes(WEEKDAYS[date.getUTCDay()]))
      found.push(at);
  }
  return found.filter((at) => !skipped.has(at));
}

// The rule without the limits that take dates away.
const uncut = (master: GoogleEvent): GoogleEvent => ({
  ...master,
  recurrence: (master.recurrence ?? [])
    .filter((line) => !line.startsWith("EXDATE"))
    .map((line) => line.replaceAll(/;(?:COUNT|UNTIL)=[^;]*/gu, "")),
});

function instances(master: GoogleEvent): GoogleEvent[] {
  const { recurrence: _, ...shared } = master;
  const { timeZone } = master.start ?? {};
  const length = instant(master.end) - instant(master.start);
  const at = (time: number) => ({
    dateTime: new Date(time).toISOString(),
    ...(timeZone === undefined ? {} : { timeZone }),
  });
  return dates(master).map((time) =>
    Object.assign({}, shared, {
      id: master.id + "_" + compact(time),
      recurringEventId: master.id,
      originalStartTime: at(time),
      start: at(time),
      end: at(time + length),
    }),
  );
}

const failed = (status: number, reason = "backendError") =>
  Response.json(
    // Real answers can repeat addresses, so tests can check that none of this gets through.
    { error: { code: status, message: "About " + ACCOUNT, errors: [{ reason }] } },
    { status },
  );

const lost = () => new DOMException("The operation timed out", "TimeoutError");

// One Google account's calendars, kept in memory.
export class SimulatedCalendar {
  readonly requests: GoogleRequest[] = [];
  calendars = [
    { id: ACCOUNT, summary: ACCOUNT, primary: true, accessRole: "owner" },
    { id: LESSONS, summary: "Lessons", accessRole: "owner" },
    { id: "holidays@example.test", summary: "Holidays", accessRole: "reader" },
  ];
  // Reported for the calendar inside an otherwise successful free/busy answer.
  busyError: string | null = null;
  // The calendar's own, in which whole days are meant.
  timeZone = "UTC";
  // Events per page at most, whatever the request asks for.
  pageSize = 250;

  // Called with every request, so that a test can let time pass.
  arrived: () => void = () => {};

  private readonly now: () => number;
  private readonly late: GoogleRequest[] = [];
  private readonly events = new Map<string, Map<string, Stored>>();
  private readonly codes = new Map<string, { redirect: string; scope: string }>();
  private readonly refreshTokens = new Set<string>();
  private readonly accessTokens = new Set<string>();
  private readonly mishaps: Record<"calendar" | "token", Mishap[]> = { calendar: [], token: [] };
  private issued = 0;

  constructor(now: () => number = Date.now) {
    this.now = now;
  }

  // Lets the next call go wrong. Several of these happen one after another.
  failNext(mishap: Mishap, at: "calendar" | "token" = "calendar"): void {
    this.mishaps[at].push(mishap);
  }

  // Runs something in between that takes no prepared mishap and isn't seen as a request.
  async aside<T>(run: () => Promise<T>): Promise<T> {
    const { arrived } = this;
    const mishaps = this.mishaps.calendar.splice(0);
    const seen = this.requests.length;
    this.arrived = () => {};
    try {
      return await run();
    } finally {
      this.arrived = arrived;
      this.mishaps.calendar.push(...mishaps);
      this.requests.splice(seen);
    }
  }

  // Lets late requests take effect.
  land(): void {
    for (const request of this.late.splice(0)) this.calendar(request);
  }

  // Ends the connection, as Google does when its owner removes the access.
  revoke(): void {
    this.refreshTokens.clear();
    this.accessTokens.clear();
  }

  // Agrees on Google's page. Returns the address the browser goes to next.
  consent(url: string, scope = new URL(url).searchParams.get("scope") ?? ""): string {
    const query = new URL(url).searchParams;
    const redirect = query.get("redirect_uri") ?? "";
    if (query.get("client_id") !== CALENDAR_CLIENT.id) throw new Error("Not the calendar's client");
    const code = this.issue("code");
    this.codes.set(code, { redirect, scope });
    return redirect + "?" + String(new URLSearchParams({ code, state: query.get("state") ?? "" }));
  }

  // Puts an event into a calendar as its owner would.
  put(event: GoogleEvent, calendarId = LESSONS): void {
    const calendar = this.events.get(calendarId) ?? new Map<string, Stored>();
    this.events.set(calendarId, calendar);
    calendar.set(event.id, { event, updated: this.now() });
  }

  read(id: string, calendarId = LESSONS): GoogleEvent | undefined {
    const stored = this.events.get(calendarId)?.get(id);
    if (stored) return stored.event;
    const master = this.events.get(calendarId)?.get(id.split("_", 1).join(""))?.event;
    if (!master?.recurrence) return undefined;
    const date = instances(master).find((event) => event.id === id);
    const cut = instances(uncut(master)).find((event) => event.id === id);
    return date ?? (cut && { ...cut, status: "cancelled" });
  }

  // Whether the rule once had this date, but UNTIL or EXDATE took it away. One that was changed by
  // itself, or went with the whole event, counts as deleted instead.
  private isCut(id: string, calendarId: string): boolean {
    if (this.events.get(calendarId)?.has(id)) return false;
    const master = this.events.get(calendarId)?.get(id.split("_", 1).join(""))?.event;
    if (!master?.recurrence || master.status === "cancelled") return false;
    return !instances(master).some((event) => event.id === id);
  }

  // What was ever put into the calendar of the lessons.
  all(): GoogleEvent[] {
    return [...(this.events.get(LESSONS)?.values() ?? [])].map(({ event }) => event);
  }

  // When something begins there, dates of repeating events included.
  busyStarts(): number[] {
    return this.single(LESSONS)
      .filter(({ event }) => event.status !== "cancelled")
      .map(({ event }) => instant(event.start))
      .toSorted((a, b) => a - b);
  }

  // Null when the request is not for this part of Google.
  answer(request: GoogleRequest): Response | null {
    const token = request.url === TOKENS;
    if (token && new URLSearchParams(request.body).get("client_id") !== CALENDAR_CLIENT.id)
      return null;
    if (!token && !request.url.startsWith(API)) return null;
    this.requests.push(request);
    this.arrived();
    const mishap = this.mishaps[token ? "token" : "calendar"].shift();
    if (typeof mishap === "object") return failed(mishap.status, mishap.reason);
    if (mishap === "lost-late") this.late.push(request);
    if (mishap === "lost-before" || mishap === "lost-late") throw lost();
    const response = token ? this.tokens(request) : this.calendar(request);
    if (mishap === "lost-after") throw lost();
    return response;
  }

  private issue(kind: string): string {
    this.issued += 1;
    return "simulated-" + kind + "-" + this.issued;
  }

  private tokens({ body }: GoogleRequest): Response {
    const form = new URLSearchParams(body);
    if (form.get("client_secret") !== CALENDAR_CLIENT.secret)
      return Response.json({ error: "invalid_client" }, { status: 401 });
    const access = { access_token: this.issue("access"), token_type: "Bearer", expires_in: 3599 };
    const refused = Response.json({ error: "invalid_grant" }, { status: 400 });
    if (form.get("grant_type") === "refresh_token") {
      if (!this.refreshTokens.has(form.get("refresh_token") ?? "")) return refused;
      this.accessTokens.add(access.access_token);
      return Response.json(access);
    }
    const code = this.codes.get(form.get("code") ?? "");
    this.codes.delete(form.get("code") ?? "");
    if (code?.redirect !== form.get("redirect_uri")) return refused;
    this.accessTokens.add(access.access_token);
    const refresh = this.issue("refresh");
    this.refreshTokens.add(refresh);
    return Response.json({ ...access, refresh_token: refresh, scope: code?.scope });
  }

  private calendar(request: GoogleRequest): Response {
    if (!this.accessTokens.has(request.authorization?.slice("Bearer ".length) ?? ""))
      return failed(401, "authError");
    const url = new URL(request.url);
    const path = url.pathname.slice(new URL(API).pathname.length).split("/");
    const [root = "", calendarId = "", kind, id] = path.map((part) => decodeURIComponent(part));
    if (root === "users") return this.list(url.searchParams);
    if (root === "freeBusy") return this.freeBusy(request.body);
    if (root !== "calendars" || kind !== "events" || !this.owns(calendarId))
      return failed(404, "notFound");
    if (request.method === "POST") return this.insert(calendarId, decodeEvent(request.body));
    if (id === undefined) return this.search(calendarId, url.searchParams);
    const event = this.read(id, calendarId);
    if (!event) return failed(404, "notFound");
    if (request.method === "GET") return Response.json(event);
    if (this.isCut(id, calendarId)) return failed(400, "badRequest");
    if (request.method === "DELETE") {
      if (event.status === "cancelled") return failed(410, "deleted");
      this.put({ ...event, status: "cancelled" }, calendarId);
      if (event.recurrence) this.dropMoved(id, calendarId, true);
      return new Response(null, { status: 204 });
    }
    this.put({ ...event, ...decodeChange(request.body), id }, calendarId);
    this.dropMoved(id, calendarId);
    return Response.json(this.read(id, calendarId));
  }

  // Dates that were moved individually go too when their original date is no longer part of the event.
  // All of them go with the whole event.
  private dropMoved(id: string, calendarId: string, all = false): void {
    const master = this.read(id, calendarId);
    if (!master?.recurrence) return;
    const left = new Set(all ? [] : instances(master).map((date) => date.id));
    for (const { event } of this.events.get(calendarId)?.values() ?? [])
      if (event.recurringEventId === id && !left.has(event.id))
        this.put({ ...event, status: "cancelled" }, calendarId);
  }

  private owns(calendarId: string): boolean {
    return this.calendars.some((entry) => entry.id === calendarId && entry.accessRole === "owner");
  }

  private list(query: URLSearchParams): Response {
    const owned = query.get("minAccessRole") === "owner";
    return Response.json({ items: this.calendars.filter(({ id }) => !owned || this.owns(id)) });
  }

  private insert(calendarId: string, event: GoogleEvent): Response {
    if (this.events.get(calendarId)?.has(event.id)) return failed(409, "duplicate");
    this.put({ status: "confirmed", ...event }, calendarId);
    return Response.json(event);
  }

  // Every event and every date of a repeating one, with the dates that were changed by hand.
  private single(calendarId: string): Stored[] {
    const all = this.events.get(calendarId) ?? new Map<string, Stored>();
    return [...all.values()].flatMap((stored) => {
      const { event, updated } = stored;
      if (event.recurringEventId !== undefined) return [];
      if (!event.recurrence) return [stored];
      return instances(event).map((date) => all.get(date.id) ?? { event: date, updated });
    });
  }

  private within(calendarId: string, from: number, to: number): Stored[] {
    return this.single(calendarId).filter(
      ({ event }) =>
        instant(event.end, this.timeZone) > from && instant(event.start, this.timeZone) < to,
    );
  }

  private search(calendarId: string, query: URLSearchParams): Response {
    if (query.get("singleEvents") !== "true") throw new Error("Only single events are simulated");
    const time = (name: string) => Date.parse(query.get(name) ?? "");
    const since = query.has("updatedMin") ? time("updatedMin") : 0;
    const found = this.within(calendarId, time("timeMin"), time("timeMax"))
      .filter(({ updated }) => updated >= since)
      .map(({ event }) => event)
      .filter(({ status }) => status !== "cancelled" || query.get("showDeleted") === "true");
    const first = Number(query.get("pageToken") ?? 0);
    const next = first + Math.min(this.pageSize, Number(query.get("maxResults") ?? 250));
    const fields = (query.get("fields") ?? "").split(",");
    return Response.json({
      ...(fields.includes("timeZone") ? { timeZone: this.timeZone } : {}),
      items: found.slice(first, next),
      ...(next < found.length ? { nextPageToken: String(next) } : {}),
    });
  }

  private freeBusy(body: string): Response {
    const { timeMin, timeMax, items } = decodeQuestion(body);
    const [from, to] = [Date.parse(timeMin), Date.parse(timeMax)];
    const answers = items.map(({ id }) => {
      const reason = this.busyError ?? (this.owns(id) ? null : "notFound");
      if (reason !== null) return [id, { errors: [{ domain: "global", reason }], busy: [] }];
      const busy = this.within(id, from, to)
        .filter(({ event }) => event.status !== "cancelled" && event.transparency !== "transparent")
        .map(({ event }) => ({
          start: new Date(Math.max(from, instant(event.start, this.timeZone))).toISOString(),
          end: new Date(Math.min(to, instant(event.end, this.timeZone))).toISOString(),
        }));
      return [id, { busy }];
    });
    const calendars: unknown = Object.fromEntries(answers);
    return Response.json({ timeMin, timeMax, calendars });
  }
}
