import { createEffect, createMemo, createSignal } from "solid-js";
import type { TimeChoice } from "./TimePicker";

// A message about the present choice. It goes as soon as something else is chosen.
export function createProblem<T = string>(choice: TimeChoice) {
  const [problem, setProblem] = createSignal<T>();
  // Not the day, because the picker can open one by itself.
  const chosen = createMemo(() => [choice.timezone(), choice.start()].join(" "));
  createEffect(
    () => chosen(),
    () => {
      setProblem(undefined);
    },
    { defer: true },
  );
  return [problem, setProblem] as const;
}
