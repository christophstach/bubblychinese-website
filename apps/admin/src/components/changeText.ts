import { LESSON_MINUTES } from "@bubblychinese/contracts/booking";
import type { AdminLesson } from "@bubblychinese/contracts";
import type { Outcome, Told } from "@bubblychinese/portal-ui";
import { momentText, timezoneText, whenText } from "@bubblychinese/ui";

function moneyText({ covered, outcome, outstanding }: AdminLesson): string {
  if (outstanding) return " It still has to be paid.";
  if (covered === "package")
    return outcome === "late" ? " It’s used up." : " It’s back in the package.";
  if (covered !== "payment") return "";
  return outcome === "late"
    ? " It counts as used up, and the payment usually stays with you. You find a note under Today."
    : " It was paid separately, so agree with the student on the money. You also find a note under Today.";
}

// What Ines reads after a change.
export function changeText(
  { change, lesson, timezone, paused }: Told<AdminLesson>,
  outcome: Outcome,
): string {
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
          "Google Calendar didn’t take the booking for " +
          when +
          ". Nothing is booked, and no lesson was used."
        );
      return outcome === "waiting"
        ? "Being confirmed: " + when + ". The time is held." + updates
        : "Booked: " + when + ". The student gets an invitation by email.";
    }
    case "move": {
      const when = spanFrom(change.to);
      if (outcome === "refused")
        return (
          "The lesson couldn’t be moved to " +
          when +
          ". It stays on " +
          momentText(lesson.startsAt, timezone) +
          "."
        );
      return outcome === "waiting"
        ? "The new time is being confirmed: " +
            when +
            ". Until then, this page shows the old one." +
            updates
        : "Moved to " + when + ". The student gets an updated invitation by email.";
    }
    case "cancel":
      return (
        "Lesson cancelled." +
        moneyText(lesson) +
        (outcome === "waiting" ? " It can take a moment until it leaves your calendar." : "")
      );
  }
}
