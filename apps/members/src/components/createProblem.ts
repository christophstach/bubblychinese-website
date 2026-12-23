import type { TimeChoice } from "@bubblychinese/ui";
import { createEffect, createMemo, createSignal } from "solid-js";

// A message about the present choice. It goes as soon as something else is chosen.
export function createProblem(choice: TimeChoice) {
  const [problem, setProblem] = createSignal<string>();
  const chosen = createMemo(() =>
    [choice.timezone(), choice.month(), choice.day(), choice.hour(), choice.start()].join(" "),
  );
  createEffect(
    () => chosen(),
    () => {
      setProblem(undefined);
    },
    { defer: true },
  );
  return [problem, setProblem] as const;
}
