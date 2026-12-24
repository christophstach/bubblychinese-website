import type { AdminLesson, Attention, Doubt } from "@bubblychinese/contracts";
import { dayAt, dayText, momentText, whenText } from "@bubblychinese/ui";
import { KINDS } from "./messages";

type Kind = Attention["kind"];
export const TITLES: Record<Kind, string> = {
  "failed-booking": "A booking didn’t work",
  "failed-move": "A move didn’t work",
  "unclear-event": "Please look into your calendar",
  "paid-cancellation": "A paid lesson was cancelled",
  overlap: "Two things at the same time",
  "moved-in-google": "A lesson has another time in Google Calendar",
  "deleted-in-google": "A lesson is missing in Google Calendar",
  declined: "A student declined the invitation",
  "calendar-unreachable": "Google Calendar can’t be reached",
};

const ISO_RANGE =
  /(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z)–(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z)/u;
const ALL_DAY_RANGE = /all day from (\d{4}-\d\d-\d\d) to (\d{4}-\d\d-\d\d)/u;
const ALL_DAY_ONE = /all day on (\d{4}-\d\d-\d\d)/u;

function isValidDay(day: string): boolean {
  const parsed = Date.parse(day + "T00:00:00Z");
  return !Number.isNaN(parsed) && new Date(parsed).toISOString().slice(0, 10) === day;
}

// Formats only recognized timestamps or calendar dates from the API so untrusted text is never shown.
function timeDetailOf(details: string, timezone: string): { text: string; allDay: boolean } | null {
  const timed = ISO_RANGE.exec(details);
  if (timed?.[1] !== undefined && timed[2] !== undefined) {
    const [from, to] = [Date.parse(timed[1]), Date.parse(timed[2])];
    if (Number.isNaN(from) || Number.isNaN(to)) return null;
    const text =
      dayAt(from, timezone) === dayAt(to, timezone)
        ? whenText(from, to, timezone)
        : momentText(from, timezone) + "–" + momentText(to, timezone);
    return { text, allDay: false };
  }
  const span = ALL_DAY_RANGE.exec(details);
  if (
    span?.[1] !== undefined &&
    span[2] !== undefined &&
    isValidDay(span[1]) &&
    isValidDay(span[2])
  )
    return { text: "all day from " + dayText(span[1]) + " to " + dayText(span[2]), allDay: true };
  const single = ALL_DAY_ONE.exec(details);
  if (single?.[1] !== undefined && isValidDay(single[1]))
    return { text: "all day on " + dayText(single[1]), allDay: true };
  return null;
}

// What happened and what Ines can do about it.
export function storyOf({ kind, lesson, details }: Attention, timezone: string): string {
  const name = lesson?.name ?? "The student";
  switch (kind) {
    case "failed-booking":
      return (
        "Google Calendar didn’t take it, so nothing is booked and no lesson was used. " +
        name +
        " doesn’t know that yet."
      );
    case "failed-move":
      return (
        "Google Calendar didn’t take the new time, so the lesson keeps the old one. " +
        name +
        " doesn’t know that yet."
      );
    case "unclear-event":
      return "This event doesn’t have your current Zoom link. Enter the link there yourself.";
    case "paid-cancellation":
      if (lesson?.outcome === "late")
        return (
          name +
          " paid for this lesson separately, and it counts as used up. So the payment usually stays with you."
        );
      return (
        name +
        " paid for this lesson separately. Settle the money together. Nothing is paid back here."
      );
    case "overlap": {
      const when = timeDetailOf(details, timezone);
      if (when !== null)
        return (
          "Another event is " +
          (when.allDay ? when.text : "on " + when.text) +
          ", during or within 15 minutes of this lesson. Move one of them if you need to."
        );
      return "Something else is in your calendar during or within 15 minutes of this lesson. Move one of them if you need to.";
    }
    case "moved-in-google": {
      const when = timeDetailOf(details, timezone);
      return (
        (when === null ? "" : "Google Calendar shows " + when.text + " instead. ") +
        "Move the lesson here, or give it its old time back in Google Calendar."
      );
    }
    case "deleted-in-google":
      return "This lesson was deleted in Google Calendar. Cancel the lesson here, or put it back in Google Calendar.";
    case "declined":
      return (
        "The lesson is still booked. Ask " + name + ", and cancel it here if it won’t take place."
      );
    case "calendar-unreachable":
      return "Google Calendar could not be reached. Nobody can book until the connection works again. You can renew it under Hours.";
  }
}

// What Ines confirms with the button.
export function closingOf({ kind, lesson }: Attention): string {
  switch (kind) {
    case "failed-booking":
    case "failed-move":
      return lesson?.studentId === null ? "I’ve told the visitor" : "I’ve told the student";
    case "unclear-event":
      return "The link is in the event now";
    case "paid-cancellation":
      return "The payment is sorted out";
    case "overlap":
    case "declined":
      return "I’ve seen it";
    case "moved-in-google":
      return "Both show the same time now";
    case "deleted-in-google":
      return "It’s sorted out";
    case "calendar-unreachable":
      return "Check again";
  }
}

// The API asks Google before it closes these.
export const STILL: Partial<Record<Kind, string>> = {
  "moved-in-google": "Google Calendar still shows something else. Change it there or here first.",
  "deleted-in-google":
    "Google Calendar still shows something else. Put the lesson back there or cancel it here first.",
  "calendar-unreachable": "Google Calendar still can’t be reached.",
};

export interface Question {
  text: string;
  // For a series of which only a part arrived.
  first?: string;
  // The button and what it does, for each answer.
  done: { label: string; effect: string };
  undone: { label: string; effect: string };
}
const HALF = "put your calendar in order first and answer afterwards.";

// Asks what the calendar shows. The rest follows from the answer.
export function questionOf(
  { kind, movingTo, answers }: Doubt,
  lesson: AdminLesson | null,
  zone: string,
) {
  const theirs = lesson ? lesson.name + "’s " + KINDS[lesson.kind] : "this lesson";
  const oldTime = lesson && momentText(lesson.startsAt, zone);
  const dated = theirs + (oldTime === null ? "" : " on " + oldTime);
  const lookup: Record<Doubt["kind"], () => Question> = {
    create: () => ({
      // Once some of it has been removed, the booking can't come back.
      text: answers.includes("done")
        ? `Is ${dated} in your Google Calendar?`
        : `The booking of ${dated} didn’t work. If you still see it in your Google Calendar, delete it there first.`,
      ...(!lesson || lesson.seriesId === null || !answers.includes("done")
        ? {}
        : { first: "It’s part of a series. If only some of the lessons are there, " + HALF }),
      done: { label: "Yes, it’s there", effect: "Then it’s booked." },
      undone: {
        label: answers.includes("done") ? "No, it isn’t" : "It isn’t in my calendar",
        effect: "Then the time is free again, no lesson is used, and you get a message to send.",
      },
    }),
    move: () => ({
      text: `Which time does your Google Calendar show for ${theirs}?`,
      done: {
        label: "The new one" + (movingTo === null ? "" : ": " + momentText(movingTo, zone)),
        effect: "Then the lesson has moved.",
      },
      undone: {
        label: "The old one" + (oldTime === null ? "" : ": " + oldTime),
        effect: "Then it stays there, and you get a message to send.",
      },
    }),
    cancel: () => ({
      text: `Is ${dated} gone from your Google Calendar? It stays cancelled. If you still see it there, delete it first.`,
      done: { label: "Yes, it’s gone", effect: "Then this is done." },
      undone: { label: "No, it’s still there", effect: "Then nothing changes." },
    }),
    rest: () => ({
      text: `Does your Google Calendar show only the new times of ${lesson ? lesson.name + "’s" : "the"} series?`,
      first: "If you see some old and some new times, " + HALF,
      done: { label: "Only the new times", effect: "Then all these lessons have moved." },
      undone: { label: "Only the old times", effect: "Then all these lessons stay as they were." },
    }),
    zoom: () => ({
      text: `Does ${dated} have your current Zoom link in Google Calendar?`,
      done: { label: "Yes, it’s there", effect: "Then this is done." },
      undone: {
        label: "No, it isn’t",
        effect: "Then you enter it there yourself and confirm it here.",
      },
    }),
  };
  return lookup[kind]();
}
