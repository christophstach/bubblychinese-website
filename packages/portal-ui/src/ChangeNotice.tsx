import type { Lesson } from "@bubblychinese/contracts";
import { createMemo } from "solid-js";
import { FocusNotice } from "./FocusNotice";

export type Change<T extends Lesson = Lesson> =
  | { kind: "book"; lesson: T }
  | { kind: "move"; lesson: T; to: number }
  | { kind: "cancel"; lesson: T };
export type Outcome = "done" | "waiting" | "refused";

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

export interface Told<T extends Lesson = Lesson> {
  change: Change<T>;
  // As it stands now.
  lesson: T;
  timezone: string;
  // The page no longer looks for news by itself.
  paused: boolean;
}

const TONES = { done: "success", waiting: "waiting", refused: "problem" } as const;

// Says what became of a change and takes the focus once, because the form it came from is gone.
export function ChangeNotice<T extends Lesson>(
  props: Told<T> & { text: (told: Told<T>, outcome: Outcome) => string },
) {
  // Once it is over it stays so, even if the lesson changes later in another way.
  const result = createMemo<{ outcome: Outcome; text: string }>((before) => {
    if (before && before.outcome !== "waiting") return before;
    const outcome = outcomeOf(props.change, props.lesson);
    return { outcome, text: props.text(props, outcome) };
  });
  return <FocusNotice tone={TONES[result().outcome]}>{result().text}</FocusNotice>;
}
