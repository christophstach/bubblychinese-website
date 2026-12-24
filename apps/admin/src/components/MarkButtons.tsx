import type { AdminLesson, Attendance } from "@bubblychinese/contracts";
import {
  createLeft,
  createRetryKey,
  createTask,
  leaveIfEnded,
  Notice,
} from "@bubblychinese/portal-ui";
import { buttonClasses } from "@bubblychinese/ui";
import { createSignal, For, Show } from "solid-js";
import { adminClient } from "../client";

const RESULTS: { outcome: Attendance; label: string }[] = [
  { outcome: "attended", label: "Attended" },
  { outcome: "missed", label: "Missed" },
];

interface MarkButtonsProps {
  lesson: AdminLesson;
  // What a screen reader hears after the label, where a page has several.
  about?: string;
  onMarked: (lesson: AdminLesson) => void;
  // Reads the page again, because the lesson isn't as it shows.
  onRefused: () => void;
}
// One press is enough, and the other button corrects it.
export function MarkButtons(props: MarkButtonsProps) {
  const [problem, setProblem] = createSignal<string>();
  const { busy, run } = createTask();
  const retry = createRetryKey();
  const left = createLeft();
  const mark = (outcome: Attendance) =>
    run(async () => {
      const { id, outcome: present } = props.lesson;
      setProblem(undefined);
      if (present === outcome) return;
      const result = await adminClient.markLesson(id, outcome, retry.keyFor({ id, outcome }));
      if (left()) return;
      if (result.ok) {
        retry.done();
        props.onMarked(result.value);
        return;
      }
      if (leaveIfEnded(result.failure)) return;
      if (result.failure === "TemporaryFailure" || result.failure === "Throttled")
        setProblem("We didn’t get an answer. Press it again.");
      else {
        setProblem("This lesson can’t be marked now. It may have changed in the meantime.");
        props.onRefused();
      }
    });
  return (
    <>
      <div class="bc-portal-actions">
        <For each={RESULTS}>
          {({ outcome, label }) => (
            <button
              id={"lesson-" + outcome + "-" + props.lesson.id}
              type="button"
              class={buttonClasses({ variant: "secondary", size: "sm", class: "bc-mark" })}
              aria-pressed={props.lesson.outcome === outcome ? "true" : "false"}
              aria-disabled={busy() ? "true" : undefined}
              onClick={() => void mark(outcome)}
            >
              {label}
              <Show when={props.about}>
                {(about) => <span class="bc-visually-hidden"> {about()}</span>}
              </Show>
            </button>
          )}
        </For>
      </div>
      <Show when={problem()}>{(message) => <Notice tone="problem">{message()}</Notice>}</Show>
    </>
  );
}
