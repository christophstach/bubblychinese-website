import type { CalendarChoice, Range } from "@bubblychinese/contracts";
import type { ApiEnv } from "../index";

// The fields of Google's event resource that the platform reads or writes.
export interface GoogleEvent {
  id: string;
  // A deleted event can still be read. It is "cancelled".
  status?: string;
  summary?: string;
  description?: string;
  location?: string;
  start?: { dateTime?: string; date?: string; timeZone?: string };
  end?: GoogleEvent["start"];
  recurrence?: string[];
  recurringEventId?: string;
  originalStartTime?: GoogleEvent["start"];
  attendees?: { email: string; responseStatus?: string }[];
  transparency?: string;
  visibility?: string;
  guestsCanModify?: boolean;
  guestsCanInviteOthers?: boolean;
}

// refused: Google said no, so this request wrote nothing and asking again won't help. An earlier
// request whose end was unclear may still have written something.
// unclear: nobody knows whether it happened, or Google wants us to try again later.
// disconnected: Ines has to connect again.
type CalendarProblem = "refused" | "unclear" | "disconnected";
export class CalendarError extends Error {
  override readonly name = "CalendarError";
  readonly kind: CalendarProblem;
  // For the log. Google's own words can repeat addresses, so they stay out.
  readonly code: string;
  constructor(kind: CalendarProblem, code: string) {
    super("Google Calendar: " + kind);
    this.kind = kind;
    this.code = code;
  }
}

export interface EventList {
  events: GoogleEvent[];
  // The calendar's own. An event with only a date lasts from midnight to midnight there.
  timezone: string;
}

export interface ChangedEvents extends EventList {
  nextPageToken: string | null;
}

// Reads never return a partial answer. If anything is missing, they throw a CalendarError.
export interface Calendar {
  // Asks for access if there is none yet. If this fails, nothing was sent to the calendar.
  authorize(): Promise<void>;
  busy(range: Range): Promise<Range[]>;
  // Single events and dates of repeating ones that overlap the range, without deleted ones.
  // Passing maxPages limits how many pages are fetched before throwing too_many_events.
  events(range: Range, maxPages?: number): Promise<EventList>;
  get(eventId: string): Promise<GoogleEvent | null>;
  // False if the ID is in use already. That event may have been deleted, so read it.
  create(event: GoogleEvent): Promise<boolean>;
  change(eventId: string, patch: Partial<GoogleEvent>): Promise<void>;
  // Counts as done if there is no such event any more.
  cancel(eventId: string): Promise<void>;
  // One page of up to 100 events changed since then (or all events if null), with deleted ones.
  changedSince(
    since: number | null,
    range: Range,
    pageToken?: string | null,
  ): Promise<ChangedEvents>;
}

export const SCOPES = [
  "https://www.googleapis.com/auth/calendar.events.owned",
  "https://www.googleapis.com/auth/calendar.freebusy",
  "https://www.googleapis.com/auth/calendar.calendarlist.readonly",
];
const API = "https://www.googleapis.com/calendar/v3";
const REQUEST_MS = 8000;
// Google answers for 60 days at once and refuses 112 days with 400.
const BUSY_MS = 60 * 86_400_000;
const PAGE_EVENTS = 250;
const WATCH_PAGE_EVENTS = 100;
// A run may send 50 requests. Reaching this many events means something is wrong.
const MAX_PAGES = 10;
const EVENT_FIELDS =
  "timeZone,nextPageToken,items(id,status,summary,description,location,start,end,recurrence,recurringEventId,originalStartTime,attendees(email,responseStatus),transparency,visibility,guestsCanModify,guestsCanInviteOthers)";

type Fields = Record<string, unknown>;
const isFields = (value: unknown): value is Fields => typeof value === "object" && value !== null;
const isEvent = (value: unknown): value is GoogleEvent =>
  isFields(value) && typeof value.id === "string";
const fieldsOf = (value: unknown): Fields => (isFields(value) ? value : {});
const listOf = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

interface Answer {
  status: number;
  // Null if it can't be read.
  body: unknown;
}

function parse(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

async function ask(url: string, init: RequestInit): Promise<Answer> {
  try {
    const response = await fetch(url, { ...init, signal: AbortSignal.timeout(REQUEST_MS) });
    return { status: response.status, body: parse(await response.text()) };
  } catch {
    throw new CalendarError("unclear", "no_answer");
  }
}

const succeeded = ({ status }: Answer) => status >= 200 && status < 300;

// Google also answers 403 when it wants us to slow down.
const isLimit = ({ body }: Answer) =>
  listOf(fieldsOf(fieldsOf(body).error).errors).some((entry) =>
    /limitExceeded$|quotaExceeded$/iu.test(String(fieldsOf(entry).reason)),
  );

function problem(answer: Answer): CalendarError {
  const { status } = answer;
  const later =
    status < 400 || status >= 500 || [401, 408, 429].includes(status) || isLimit(answer);
  return new CalendarError(later ? "unclear" : "refused", "http_" + status);
}

async function tokens(env: ApiEnv, grant: Record<string, string>): Promise<Fields> {
  const answer = await ask("https://oauth2.googleapis.com/token", {
    method: "POST",
    body: new URLSearchParams({
      client_id: env.CALENDAR_CLIENT_ID,
      client_secret: env.CALENDAR_CLIENT_SECRET,
      ...grant,
    }),
  });
  const fields = fieldsOf(answer.body);
  if (fields.error === "invalid_grant") throw new CalendarError("disconnected", "invalid_grant");
  // Any other failure is about our settings or a bad moment, and nothing was written.
  if (!succeeded(answer) || typeof fields.access_token !== "string")
    throw new CalendarError("unclear", "token_" + answer.status);
  return fields;
}

export async function accessWith(env: ApiEnv, refreshToken: string): Promise<string> {
  const fields = await tokens(env, { grant_type: "refresh_token", refresh_token: refreshToken });
  return String(fields.access_token);
}

export interface Grant {
  accessToken: string;
  refreshToken: string | null;
  scopes: string[];
}
export async function redeemCode(env: ApiEnv, code: string, redirectUri: string): Promise<Grant> {
  const fields = await tokens(env, {
    grant_type: "authorization_code",
    code,
    redirect_uri: redirectUri,
  });
  return {
    accessToken: String(fields.access_token),
    refreshToken: typeof fields.refresh_token === "string" ? fields.refresh_token : null,
    scopes: typeof fields.scope === "string" ? fields.scope.split(" ") : [],
  };
}

const bearer = (token: string) => ({ authorization: "Bearer " + token });

// The primary calendar's ID is the account's address, which needs no further access to read.
export async function ownedCalendars(
  accessToken: string,
): Promise<{ account: string; calendars: CalendarChoice[] }> {
  const query = new URLSearchParams({
    minAccessRole: "owner",
    showHidden: "true",
    maxResults: "250",
    fields: "items(id,summary,summaryOverride,primary)",
  });
  const answer = await ask(API + "/users/me/calendarList?" + String(query), {
    headers: bearer(accessToken),
  });
  if (!succeeded(answer)) throw problem(answer);
  const entries = listOf(fieldsOf(answer.body).items).filter((entry) => isFields(entry));
  const primary = entries.find((entry) => entry.primary === true);
  if (typeof primary?.id !== "string") throw new CalendarError("unclear", "no_primary_calendar");
  const calendars = entries.flatMap(({ id, summary, summaryOverride }) =>
    typeof id === "string"
      ? [
          {
            id,
            name: [summaryOverride, summary, id].find((name) => typeof name === "string") ?? id,
          },
        ]
      : [],
  );
  return { account: primary.id, calendars };
}

const iso = (time: number) => new Date(time).toISOString();

function parts({ from, to }: Range): Range[] {
  const result: Range[] = [];
  for (let start = from; start < to; start += BUSY_MS)
    result.push({ from: start, to: Math.min(to, start + BUSY_MS) });
  return result;
}

function readBusy(entry: unknown): Range {
  const { start, end } = fieldsOf(entry);
  const range = { from: Date.parse(String(start)), to: Date.parse(String(end)) };
  if (Number.isNaN(range.from) || Number.isNaN(range.to))
    throw new CalendarError("unclear", "bad_busy_time");
  return range;
}

// Works on one calendar. The token is asked for with the first call and then kept.
export function calendarClient(calendarId: string, access: () => Promise<string>): Calendar {
  let token: Promise<string> | undefined;
  const authorized = async () => {
    token ??= access();
    try {
      return await token;
    } catch (error) {
      token = undefined;
      throw error;
    }
  };
  const call = async (path: string, method = "GET", body?: object) =>
    ask(API + path, {
      method,
      headers: { ...bearer(await authorized()), "content-type": "application/json" },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
  const all = "/calendars/" + encodeURIComponent(calendarId) + "/events";
  const one = (eventId: string) => all + "/" + encodeURIComponent(eventId);
  // Guests hear about every change.
  const write = async (path: string, method: string, body: object | undefined, done: number[]) => {
    const answer = await call(path + "?sendUpdates=all", method, body);
    if (!succeeded(answer) && !done.includes(answer.status)) throw problem(answer);
    return succeeded(answer);
  };

  const busyPart = async ({ from, to }: Range): Promise<Range[]> => {
    const answer = await call("/freeBusy", "POST", {
      timeMin: iso(from),
      timeMax: iso(to),
      items: [{ id: calendarId }],
    });
    if (!succeeded(answer)) throw problem(answer);
    const { busy, errors } = fieldsOf(fieldsOf(fieldsOf(answer.body).calendars)[calendarId]);
    // An error here comes with an empty list, which must not look like free time.
    if (!Array.isArray(busy) || errors !== undefined)
      throw new CalendarError("unclear", "busy_times_missing");
    return busy.map((entry) => readBusy(entry));
  };

  const readPage = async (
    { from, to }: Range,
    maxResults: number,
    filter: Record<string, string>,
    page?: string,
  ): Promise<ChangedEvents> => {
    const query = new URLSearchParams({
      timeMin: iso(from),
      timeMax: iso(to),
      singleEvents: "true",
      maxResults: String(maxResults),
      fields: EVENT_FIELDS,
      ...filter,
      ...(page === undefined ? {} : { pageToken: page }),
    });
    const answer = await call(all + "?" + String(query));
    if (!succeeded(answer)) throw problem(answer);
    const { items = [], nextPageToken, timeZone } = fieldsOf(answer.body);
    if (!isFields(answer.body) || !Array.isArray(items) || !items.every((item) => isEvent(item)))
      throw new CalendarError("unclear", "events_missing");
    if (typeof timeZone !== "string") throw new CalendarError("unclear", "no_timezone");
    return {
      events: items,
      timezone: timeZone,
      nextPageToken: typeof nextPageToken === "string" ? nextPageToken : null,
    };
  };

  const search = async (
    range: Range,
    filter: Record<string, string>,
    maxPages = MAX_PAGES,
  ): Promise<EventList> => {
    const found: GoogleEvent[] = [];
    let page: string | undefined;
    for (let count = 0; count < maxPages; count += 1) {
      // Each page names the next one.
      // oxlint-disable-next-line no-await-in-loop
      const result = await readPage(range, PAGE_EVENTS, filter, page);
      found.push(...result.events);
      if (result.nextPageToken === null) return { events: found, timezone: result.timezone };
      page = result.nextPageToken;
    }
    throw new CalendarError("unclear", "too_many_events");
  };

  return {
    authorize: async () => {
      await authorized();
    },
    busy: async (range) => (await Promise.all(parts(range).map((part) => busyPart(part)))).flat(),
    events: (range, maxPages) => search(range, {}, maxPages),
    get: async (eventId) => {
      const answer = await call(one(eventId));
      if (answer.status === 404 || answer.status === 410) return null;
      if (!succeeded(answer)) throw problem(answer);
      if (!isEvent(answer.body)) throw new CalendarError("unclear", "event_missing");
      return answer.body;
    },
    create: (event) => write(all, "POST", event, [409]),
    change: async (eventId, patch) => {
      await write(one(eventId), "PATCH", patch, []);
    },
    cancel: async (eventId) => {
      await write(one(eventId), "DELETE", undefined, [404, 410]);
    },
    changedSince: (since, range, pageToken) =>
      readPage(
        range,
        WATCH_PAGE_EVENTS,
        { showDeleted: "true", ...(since === null ? {} : { updatedMin: iso(since) }) },
        pageToken ?? undefined,
      ),
  };
}
