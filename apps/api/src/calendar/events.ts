import { LESSON_MINUTES, type LessonKind, type Range, type Weekly } from "@bubblychinese/contracts";
import { spanOf } from "../academyTime";
import type { ApiEnv } from "../index";
import { recipient } from "../mail";
import { decode, encode } from "../secrets";
import { recurrenceOf, ruleStart, type RuleDate } from "../weekly";
import { CalendarError } from "./google";
import type { GoogleEvent } from "./payload";

// A UUID without dashes uses only characters that Google accepts.
export const newEventId = (): string => crypto.randomUUID().replaceAll("-", "");

// Google's form for a moment in UTC, such as 20270330T080000Z.
export const compactTime = (time: number): string =>
  new Date(time).toISOString().replaceAll(/[-:]|\.\d+/gu, "");

// One date of a repeating event. It keeps this ID when it is moved.
export const instanceId = (eventId: string, occurrenceAt: number): string =>
  eventId + "_" + compactTime(occurrenceAt);

export const eventTimes = (
  { from, to }: Range,
  timeZone: string,
): Required<Pick<GoogleEvent, "start" | "end">> => ({
  start: { dateTime: new Date(from).toISOString(), timeZone },
  end: { dateTime: new Date(to).toISOString(), timeZone },
});

// Whether an event still begins and ends as the platform wrote it. Never true for one that lasts
// whole days.
export const hasTimes = ({ start, end }: GoogleEvent, { from, to }: Range): boolean =>
  Date.parse(start?.dateTime ?? "") === from && Date.parse(end?.dateTime ?? "") === to;

// Checks strict YYYY-MM-DD syntax and rejects calendar rollovers such as 2027-02-30.
export function isValidDay(day: string): boolean {
  if (!/^\d{4}-\d\d-\d\d$/u.test(day)) return false;
  const parsed = Date.parse(day + "T00:00:00Z");
  return !Number.isNaN(parsed) && new Date(parsed).toISOString().slice(0, 10) === day;
}

// An event's start and end as UTC moments. Whole-day events run midnight to midnight in the
// calendar's timezone.
export function eventRange({ start, end }: GoogleEvent, timezone: string): Range {
  const moment = (times: GoogleEvent["start"]) => {
    const { date, dateTime = "" } = times ?? {};
    if (date !== undefined && !isValidDay(date))
      throw new CalendarError("unclear", "bad_event_time");
    const time =
      date === undefined ? Date.parse(dateTime) : spanOf(date, "00:00", "24:00", timezone).from;
    if (Number.isNaN(time)) throw new CalendarError("unclear", "bad_event_time");
    return time;
  };
  return { from: moment(start), to: moment(end) };
}

// Keeps these codes apart from every other use of the secret.
const LINK_CONTEXT = "booking link:";
const bytes = (value: string) => new TextEncoder().encode(value);
// All that an event and its link need.
export type EventSettings = Pick<ApiEnv, "STAGE" | "ORIGINS" | "CALENDAR_SECRET" | "MAIL_REDIRECT">;

const linkKey = (env: EventSettings, usage: "sign" | "verify") =>
  crypto.subtle.importKey(
    "raw",
    bytes(env.CALENDAR_SECRET),
    { name: "HMAC", hash: "SHA-256" },
    false,
    [usage],
  );

// Where a lesson is moved or cancelled. A visitor's link works without signing in.
export async function lessonLink(
  env: EventSettings,
  lessonId: string,
  visitor: boolean,
): Promise<string> {
  if (!visitor) return env.ORIGINS.members + "/lessons";
  const code = await crypto.subtle.sign(
    "HMAC",
    await linkKey(env, "sign"),
    bytes(LINK_CONTEXT + lessonId),
  );
  return env.ORIGINS.public + "/booking#" + lessonId + "." + encode(new Uint8Array(code));
}

// The lesson ID in the part after #, or null if the academy didn't write it.
export async function readLink(env: EventSettings, token: string): Promise<string | null> {
  const [, lessonId, code] = /^([\w-]+)\.([\w-]{43})$/u.exec(token) ?? [];
  if (lessonId === undefined || code === undefined) return null;
  const given = decode(code);
  // Several spellings decode to the same bytes. Only one is ours.
  if (encode(given) !== code) return null;
  // Takes the same time wherever the codes differ.
  const valid = await crypto.subtle.verify(
    "HMAC",
    await linkKey(env, "verify"),
    given,
    bytes(LINK_CONTEXT + lessonId),
  );
  return valid ? lessonId : null;
}

const ENTITIES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};
const escapeHtml = (text: string) =>
  text.replaceAll(/[&<>"']/gu, (character) => ENTITIES[character] ?? character);

export const TITLES: Record<LessonKind, string> = {
  call: "Free call",
  trial: "Trial lesson",
  lesson: "Chinese lesson",
};

export interface EventLesson {
  id: string;
  kind: LessonKind;
  name: string;
  email: string;
  goals: string | null;
  startsAt: number;
  endsAt: number;
  timezone: string;
  // Booked on the website, without an account.
  visitor: boolean;
}

// Has no Zoom link yet. The job that writes the event puts it in, once there is a room.
export async function lessonEvent(
  env: EventSettings,
  eventId: string,
  lesson: EventLesson,
): Promise<GoogleEvent> {
  const { id, kind, name, email, goals, startsAt, endsAt, timezone, visitor } = lesson;
  // Anyone can type any name and address on the website, so what they write must not travel in
  // Google's invitation. Ines sees it in the portal.
  const about = visitor
    ? []
    : [
        "Student: " + escapeHtml(name),
        ...(goals === null ? [] : ["Goals: " + escapeHtml(goals).replaceAll(/\r?\n/gu, "<br>")]),
      ];
  const guest = recipient(env, email);
  const link = await lessonLink(env, id, visitor);
  return {
    id: eventId,
    // Google shows the title as plain text, but the description as HTML.
    summary: TITLES[kind] + (visitor ? "" : ": " + name),
    description: [...about, `<a href="${escapeHtml(link)}">Move or cancel</a>`].join("<br>"),
    ...eventTimes({ from: startsAt, to: endsAt }, timezone),
    attendees: guest === null ? [] : [{ email: guest }],
    visibility: "private",
    guestsCanModify: false,
    guestsCanInviteOthers: false,
  };
}

// The dates of a weekly rule, each with the start that the rule gives it.
export interface Series {
  weekly: Weekly;
  dates: readonly RuleDate[];
}
// The repeating event comes first, with every start that is on the rule. The other starts have an
// event of their own. Without starts on the rule, there is no repeating event.
export async function seriesEvents(
  env: EventSettings,
  lesson: Omit<EventLesson, "startsAt" | "endsAt">,
  { weekly, dates }: Series,
  // In the order of time.
  starts: readonly number[],
): Promise<GoogleEvent[]> {
  const rule = new Set(dates.map((date) => ruleStart(date)));
  const repeating = starts.filter((start) => rule.has(start));
  const [first] = repeating;
  const own = starts.filter((start) => !rule.has(start));
  const timesAt = (from: number) => ({ from, to: from + LESSON_MINUTES[lesson.kind] * 60_000 });
  const { from: startsAt, to: endsAt } = timesAt(first ?? own[0] ?? 0);
  const shared = await lessonEvent(env, "", { ...lesson, startsAt, endsAt });
  return [
    ...(first === undefined
      ? []
      : [
          {
            ...shared,
            id: newEventId(),
            recurrence: recurrenceOf(weekly, lesson.timezone, dates, repeating),
          },
        ]),
    ...own.map((start) =>
      Object.assign({}, shared, {
        id: newEventId(),
        ...eventTimes(timesAt(start), lesson.timezone),
      }),
    ),
  ];
}
