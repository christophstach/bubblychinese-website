import type { AdminLesson, Attention, Doubt } from "@bubblychinese/contracts";
import { momentText } from "@bubblychinese/ui";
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

// What happened and what Ines can do about it.
export function storyOf({ kind, lesson }: Attention): string {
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
    case "overlap":
      return "Something else is in your calendar during this lesson. Move one of them if you need to.";
    case "moved-in-google":
      return "Move the lesson here, or give it its old time back in Google Calendar.";
    case "deleted-in-google":
      return "Cancel the lesson here, or put it back in Google Calendar.";
    case "declined":
      return (
        "The lesson is still booked. Ask " + name + ", and cancel it here if it won’t take place."
      );
    case "calendar-unreachable":
      return "Nobody can book until the connection works again. You can renew it under Hours.";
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
