import { buttonClasses } from "../components/buttonClasses";
import type { Watch } from "@bubblychinese/portal";
import { Show } from "solid-js";

// Shown once a page no longer looks for Google's answer by itself.
export function LessonsPaused(props: { lessons: Watch }) {
  return (
    <Show when={props.lessons.paused()}>
      <div class="bc-lessons__paused">
        <output>
          Confirming a lesson is taking longer than usual, so this page has stopped checking by
          itself.
        </output>
        <button
          id="lessons-check"
          type="button"
          class={buttonClasses({ variant: "secondary", size: "sm" })}
          onClick={() => {
            // The button goes, so the focus moves to the page.
            document.getElementById("main-content")?.focus();
            props.lessons.resume();
          }}
        >
          Check again
        </button>
      </div>
    </Show>
  );
}
