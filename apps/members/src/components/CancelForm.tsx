import type { Lesson } from "@bubblychinese/contracts";
import { failureMessage, Notice } from "@bubblychinese/portal-ui";
import { portalClient } from "@bubblychinese/portal-ui/client";
import { buttonClasses, momentText, timezoneText } from "@bubblychinese/ui";
import { createSignal, onSettled, Show, untrack } from "solid-js";
import type { CancelFormProps } from "./MoveForm";
import { leaveIfEnded } from "./session";

// What a free cancellation does, depending on what pays for the lesson.
const BACK: Record<NonNullable<Lesson["covered"]>, string> = {
  package: " The lesson goes back into your package.",
  payment:
    " You paid for this lesson separately. Ines sees that you cancelled and arranges the rest with you.",
  waiver: "",
};

export function CancelForm(props: CancelFormProps) {
  const { id, covered, freeUntil, outstanding } = untrack(() => props.lesson);
  // Changes only through an answer, never while someone is about to press the button.
  const [state, setState] = createSignal<"free" | "late" | "refused">(
    Date.now() > freeUntil ? "late" : "free",
  );
  const late = () => state() !== "free";
  const [problem, setProblem] = createSignal<string>();
  const { busy, run } = untrack(() => props.task);
  let heading: HTMLHeadingElement | undefined;
  const focus = () => {
    heading?.focus();
  };
  onSettled(focus);
  const deadline = () =>
    momentText(freeUntil, props.timezone) + " (" + timezoneText(props.timezone) + ")";

  const cancel = (acceptLate: boolean) =>
    run(async () => {
      setProblem(undefined);
      const key = props.retry.keyFor({ cancel: id, acceptLate });
      const result = await portalClient.cancelLesson(id, acceptLate, key);
      if (result.ok) {
        props.retry.done();
        props.onCancelled(result.value);
        return;
      }
      const { failure } = result;
      if (leaveIfEnded(failure)) return;
      if (failure === "Throttled" || failure === "TemporaryFailure") {
        setProblem(
          failureMessage(failure, {
            TemporaryFailure:
              "We didn’t get an answer, so we can’t tell whether the lesson is cancelled. Please press the button again.",
          }),
        );
        return;
      }
      if (!(await props.recheck())) return;
      if (acceptLate) setProblem("We couldn’t cancel this lesson. Please try again.");
      else {
        // This device's clock may differ from the one that decides.
        setState(Date.now() > freeUntil ? "late" : "refused");
        onSettled(focus);
      }
    });
  const Confirm = (button: { late: boolean; label: string }) => (
    <button
      id="cancel-submit"
      type="button"
      class={buttonClasses()}
      aria-disabled={busy() ? "true" : undefined}
      onClick={() => void cancel(button.late)}
    >
      {busy() ? "Cancelling…" : button.label}
    </button>
  );
  const Keep = () => (
    <button
      id="cancel-close"
      type="button"
      class={buttonClasses({ variant: "secondary" })}
      aria-disabled={busy() ? "true" : undefined}
      onClick={() => {
        props.onClose();
      }}
    >
      Keep lesson
    </button>
  );
  return (
    <section class="bc-booking" aria-labelledby="cancel-title">
      <h4
        id="cancel-title"
        tabindex={-1}
        ref={(element) => {
          heading = element;
        }}
      >
        {late() ? "Cancel and use up this lesson?" : "Cancel this lesson?"}
      </h4>
      <Show
        when={late()}
        fallback={
          <p>
            Cancelling is free until {deadline()}.{covered === null ? "" : BACK[covered]}
          </p>
        }
      >
        <p>
          {state() === "late"
            ? "Cancelling was free until " + deadline() + "."
            : "We couldn’t cancel this lesson for free."}{" "}
          If you cancel now, the lesson is used up
          {outstanding ? " and still has to be paid." : " and doesn’t come back."}
        </p>
      </Show>
      <Show when={problem()}>{(message) => <Notice tone="problem">{message()}</Notice>}</Show>
      <div class="bc-portal-actions">
        {/* The other order, so that a second press in the same place can't use up the lesson. */}
        <Show
          when={late()}
          fallback={
            <>
              <Confirm late={false} label="Cancel lesson" />
              <Keep />
            </>
          }
        >
          <Keep />
          <Confirm late label="Cancel and use up the lesson" />
        </Show>
      </div>
    </section>
  );
}
