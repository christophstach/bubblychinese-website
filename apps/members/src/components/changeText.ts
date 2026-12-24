import { LESSON_MINUTES } from "@bubblychinese/contracts/booking";
import type { Outcome, Told } from "@bubblychinese/portal-ui";
import { momentText, timezoneText, whenText } from "@bubblychinese/ui";

// What a student reads after a change.
export function changeText({ change, lesson, timezone, paused }: Told, outcome: Outcome): string {
  const updates = paused ? "" : " This page updates by itself.";
  const spanFrom = (start: number) =>
    whenText(start, start + LESSON_MINUTES[lesson.kind] * 60_000, timezone) +
    ", " +
    timezoneText(timezone);
  switch (change.kind) {
    case "book": {
      const when = spanFrom(lesson.startsAt);
      if (outcome === "refused")
        return (
          "Your lesson on " + when + " couldn’t be confirmed. It isn’t booked and used no lesson."
        );
      return outcome === "waiting"
        ? "Being confirmed: " + when + ". This time is held for you." + updates
        : "Booked: " +
            when +
            ". You get an invitation by email. Moving or cancelling is free until " +
            momentText(lesson.freeUntil, timezone) +
            ".";
    }
    case "move": {
      const when = spanFrom(change.to);
      if (outcome === "refused")
        return (
          "We couldn’t move your lesson to " +
          when +
          ". It stays on " +
          momentText(change.lesson.startsAt, timezone) +
          "."
        );
      return outcome === "waiting"
        ? "Your new time is being confirmed: " +
            when +
            ". Until then, the list shows the old one." +
            updates
        : "Moved to " + when + ". You get an updated invitation by email.";
    }
    case "cancel": {
      const calendar =
        outcome === "waiting" ? " It can take a moment until it leaves the calendar." : "";
      if (lesson.outcome === "late") return "Your lesson is cancelled and used up." + calendar;
      return (
        "Lesson cancelled." +
        (lesson.covered === "package" ? " It’s back in your package." : "") +
        calendar
      );
    }
  }
}
