import type { Lesson } from "@bubblychinese/contracts";
import {
  failureMessage,
  leaveIfEnded,
  Notice,
  SubmitButton,
  type createRetryKey,
  type createTask,
} from "@bubblychinese/portal-ui";
import { portalClient } from "@bubblychinese/portal-ui/client";
import {
  createProblem,
  createTimeChoice,
  goneText,
  TimePicker,
  timezoneText,
  whenText,
} from "@bubblychinese/ui";
import { onSettled, Show, untrack } from "solid-js";
import { loadTimes } from "./session";

interface ChangeFormProps {
  lesson: Lesson;
  timezone: string;
  // Lives as long as the page, so a request can be repeated after closing the form.
  retry: ReturnType<typeof createRetryKey>;
  // One for the page: while a request runs, no form closes and no other one opens.
  task: ReturnType<typeof createTask>;
  // Reads the lesson again after a refusal. If it can't be changed in this way any more, the page
  // closes the form and explains, and this answers false.
  recheck: () => Promise<boolean>;
  onClose: () => void;
}
export interface MoveFormProps extends ChangeFormProps {
  // The last bookable moment, if known.
  last: () => number | undefined;
  onMoved: (lesson: Lesson, to: number, timezone: string) => void;
}
export interface CancelFormProps extends ChangeFormProps {
  onCancelled: (lesson: Lesson) => void;
}

export function MoveForm(props: MoveFormProps) {
  // The form belongs to the lesson as it was when it opened.
  const { id, kind, startsAt, endsAt } = untrack(() => props.lesson);
  const choice = createTimeChoice({
    load: loadTimes({ kind, moving: id }),
    minutes: (endsAt - startsAt) / 60_000,
    near: startsAt,
    hidden: startsAt,
    timezone: untrack(() => props.timezone),
    last: () => props.last(),
  });
  const [problem, setProblem] = createProblem(choice);
  const { busy, run } = untrack(() => props.task);
  let heading: HTMLHeadingElement | undefined;
  onSettled(() => {
    heading?.focus();
  });
  const submit = (event: SubmitEvent) => {
    event.preventDefault();
    void run(async () => {
      setProblem(undefined);
      const start = choice.start();
      if (start === undefined) {
        setProblem("Choose a day and a time first.");
        return;
      }
      const key = props.retry.keyFor({ move: id, start });
      const result = await portalClient.moveLesson(id, start, key);
      if (result.ok) {
        props.retry.done();
        props.onMoved(result.value, start, choice.timezone());
        return;
      }
      const { failure } = result;
      if (leaveIfEnded(failure)) return;
      if (failure === "Throttled" || failure === "TemporaryFailure") {
        setProblem(
          failureMessage(failure, {
            TemporaryFailure:
              "We didn’t get an answer, so we can’t tell whether the lesson has moved. Press Move lesson again. It can’t be moved twice.",
          }),
        );
        return;
      }
      if (!(await props.recheck())) return;
      if ((await choice.reload()) !== "gone")
        setProblem(
          "We couldn’t move the lesson to that time. The lesson may be too close to move by now, or the new day outside the dates of your package. Try again, or choose another time.",
        );
    });
  };
  return (
    <form
      method="post"
      novalidate
      onSubmit={submit}
      class="bc-booking bc-inset"
      aria-labelledby="move-title"
    >
      <h4
        id="move-title"
        tabindex={-1}
        ref={(element) => {
          heading = element;
        }}
      >
        Choose a new time
      </h4>
      <div class="bc-move">
        <div class="bc-move__main">
          <TimePicker id="move" choice={choice} />
        </div>
        <div class="bc-move__side">
          <Show
            when={choice.start()}
            fallback={<p class="bc-field__hint">Choose a day and a time.</p>}
          >
            {(start) => (
              <div class="bc-booking__chosen">
                <p>
                  <strong>
                    {whenText(start(), start() + endsAt - startsAt, choice.timezone())}
                  </strong>
                </p>
                <p>{timezoneText(choice.timezone())}</p>
              </div>
            )}
          </Show>
          <Show when={problem() ?? goneText(choice)}>
            {(message) => <Notice tone="problem">{message()}</Notice>}
          </Show>
          <SubmitButton id="move-submit" busy={busy() && "Moving…"}>
            Move lesson
          </SubmitButton>
          <button
            id="move-close"
            type="button"
            class="bc-text-button"
            aria-disabled={busy() ? "true" : undefined}
            onClick={() => {
              props.onClose();
            }}
          >
            Keep this time
          </button>
        </div>
      </div>
    </form>
  );
}
