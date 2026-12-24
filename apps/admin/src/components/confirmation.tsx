import type { Warning } from "@bubblychinese/contracts";
import { SubmitButton, TextField } from "@bubblychinese/portal-ui";
import { buttonClasses } from "@bubblychinese/ui";
import { createEffect, createMemo, createSignal, For, onSettled, Show } from "solid-js";

const WORDS: Record<Warning, string> = {
  "outside-hours": "It isn’t within your hours.",
  notice: "It’s sooner than the notice you ask for.",
  horizon: "It’s further ahead than students can book.",
  appointment: "Your calendar has something else then, or less than 15 minutes before or after.",
  "no-lesson": "No package pays for it, so the payment stays open until you settle it.",
  late: "It’s too late for the student to move this lesson, so it would be an exception.",
};

// What a form has to say about the present choice. All of it goes as soon as the choice changes,
// so nobody confirms something they haven't seen.
export function createReply(choice: () => string) {
  const [problem, setProblem] = createSignal<string>();
  const [warnings, setWarnings] = createSignal<readonly Warning[]>([]);
  const chosen = createMemo(() => choice());
  const clear = () => {
    setProblem(undefined);
    setWarnings([]);
  };
  createEffect(() => chosen(), clear, { defer: true });
  return { chosen, problem, setProblem, warnings, setWarnings, clear };
}
export type Reply = ReturnType<typeof createReply>;

interface ConfirmedSubmitProps {
  id: string;
  reply: Reply;
  // The usual button, and the one that accepts all warnings.
  submit: string;
  anyway: string;
  busy: string | false;
  disabled?: boolean;
  // The way back, where the focus goes when the box closes.
  back: string;
}
// The button of a form. While warnings wait for an answer, they take its place, so that a second
// press can't confirm them.
export function ConfirmedSubmit(props: ConfirmedSubmitProps) {
  const Box = (box: { warnings: readonly Warning[] }) => {
    let element: HTMLFieldSetElement | undefined;
    onSettled(() => {
      element?.focus();
    });
    return (
      <fieldset
        tabindex={-1}
        class="bc-confirm"
        ref={(own) => {
          element = own;
        }}
      >
        <legend class="bc-confirm__title">Please check first</legend>
        <ul>
          <For each={box.warnings}>{(warning) => <li>{WORDS[warning]}</li>}</For>
        </ul>
        <div class="bc-portal-actions">
          <button
            id={props.id + "-choose"}
            type="button"
            class={buttonClasses({ variant: "secondary", size: "md" })}
            aria-disabled={props.busy === false ? undefined : "true"}
            onClick={() => {
              if (props.busy !== false) return;
              document.getElementById(props.back)?.focus();
              props.reply.clear();
            }}
          >
            Choose another time
          </button>
          <button
            id={props.id + "-anyway"}
            type="submit"
            class={buttonClasses({ size: "md" })}
            aria-disabled={props.busy === false ? undefined : "true"}
          >
            {props.busy === false ? props.anyway : props.busy}
          </button>
        </div>
      </fieldset>
    );
  };
  return (
    <Show
      keyed
      when={props.reply.warnings().length > 0 && props.reply.warnings()}
      fallback={
        <SubmitButton
          id={props.id + "-submit"}
          busy={props.busy}
          disabled={props.disabled === true}
        >
          {props.submit}
        </SubmitButton>
      }
    >
      {(warnings) => <Box warnings={warnings} />}
    </Show>
  );
}

const LONGEST_REASON = 500;
export function reasonProblem(reason: string): string | undefined {
  if (reason === "") return "Write a short reason.";
  return reason.length > LONGEST_REASON
    ? "Use at most " + LONGEST_REASON + " characters."
    : undefined;
}
// Reasons go into the records only. No page or message for students contains them.
export const ReasonField = (props: { error: string | undefined }) => (
  <TextField
    name="reason"
    label="Reason, for your records"
    autocomplete="off"
    hint={"Only you see this. Up to " + LONGEST_REASON + " characters."}
    error={props.error}
  />
);
