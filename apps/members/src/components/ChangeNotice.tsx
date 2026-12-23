import type { Lesson } from "@bubblychinese/contracts";
import { LESSON_MINUTES } from "@bubblychinese/contracts/booking";
import { Notice } from "@bubblychinese/portal-ui";
import { momentText, timezoneText, whenText } from "@bubblychinese/ui";
import { createMemo, onSettled } from "solid-js";

export type Change =
  | { kind: "book"; lesson: Lesson }
  | { kind: "move"; lesson: Lesson; to: number }
  // Whether the lesson came from a package, which can't be seen any more once it is cancelled.
  | { kind: "cancel"; lesson: Lesson; fromPackage: boolean };
type Outcome = "done" | "waiting" | "refused";

// An answer of 200 only means that the request was accepted. The lesson tells what became of it.
function outcomeOf(change: Change, lesson: Lesson): Outcome {
  switch (change.kind) {
    case "book":
      if (lesson.state === "failed") return "refused";
      return lesson.state === "holding" ? "waiting" : "done";
    case "move":
      if (lesson.startsAt === change.to) return "done";
      return lesson.changing === "move" ? "waiting" : "refused";
    // Google can delay a cancellation, but nothing takes it back.
    case "cancel":
      return lesson.state === "cancelled" ? "done" : "waiting";
  }
}

interface Told {
  change: Change;
  lesson: Lesson;
  timezone: string;
  // The page no longer looks for news by itself.
  paused: boolean;
}

function textOf({ change, lesson, timezone, paused }: Told, outcome: Outcome): string {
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
        "Lesson cancelled." + (change.fromPackage ? " It’s back in your package." : "") + calendar
      );
    }
  }
}

const TONES = { done: "success", waiting: "waiting", refused: "problem" } as const;

// Says what became of a change and takes the focus once, because the form it came from is gone.
export function ChangeNotice(props: Told) {
  let box: HTMLDivElement | undefined;
  onSettled(() => {
    box?.focus();
  });
  // Once it is over it stays so, even if the lesson changes later in another way.
  const result = createMemo<{ outcome: Outcome; text: string }>((before) => {
    if (before && before.outcome !== "waiting") return before;
    const outcome = outcomeOf(props.change, props.lesson);
    return { outcome, text: textOf(props, outcome) };
  });
  return (
    <div
      tabindex={-1}
      ref={(element) => {
        box = element;
      }}
    >
      <Notice tone={TONES[result().outcome]}>{result().text}</Notice>
    </div>
  );
}
