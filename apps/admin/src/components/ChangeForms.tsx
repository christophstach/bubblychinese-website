import type { AdminLesson } from "@bubblychinese/contracts";
import {
  ChoiceField,
  createLeft,
  failureMessage,
  leaveIfEnded,
  Notice,
  readForm,
  SubmitButton,
  type createRetryKey,
  type createTask,
} from "@bubblychinese/portal-ui";
import { momentText, timezoneText, whenText } from "@bubblychinese/ui";
import { createSignal, onSettled, Show, untrack, type ParentProps } from "solid-js";
import { adminClient } from "../client";
import { ConfirmedSubmit, createReply, ReasonField, reasonProblem } from "./confirmation";
import { createTimeEntry, TimeEntry } from "./TimeEntry";

type Submit = SubmitEvent & { currentTarget: HTMLFormElement };

export interface ChangeFormProps {
  lesson: AdminLesson;
  // Where Ines teaches.
  timezone: string;
  // Lives as long as the page, so a request can be repeated after closing the form.
  retry: ReturnType<typeof createRetryKey>;
  // One for the page: while a request runs, no form closes and no other one opens.
  task: ReturnType<typeof createTask>;
  // Reads the lesson again after a refusal. If this can't be done any more, the page closes the
  // form and explains, and this answers false.
  recheck: () => Promise<boolean>;
  onClose: () => void;
}

const NO_ANSWER = "We didn’t get an answer. Press the button again. It can’t happen twice.";
export const lostText = (failure: "Throttled" | "TemporaryFailure") =>
  failureMessage(failure, { TemporaryFailure: NO_ANSWER });

// The heading of a form that has just opened, where the focus goes.
export function FormTitle(props: ParentProps<{ id: string }>) {
  let heading: HTMLHeadingElement | undefined;
  onSettled(() => {
    heading?.focus();
  });
  return (
    <h2
      id={props.id}
      tabindex={-1}
      ref={(element) => {
        heading = element;
      }}
    >
      {props.children}
    </h2>
  );
}

export function CloseButton(props: ParentProps<{ id: string; busy: boolean; close: () => void }>) {
  return (
    <button
      id={props.id}
      type="button"
      class="bc-text-button"
      aria-disabled={props.busy ? "true" : undefined}
      onClick={() => {
        props.close();
      }}
    >
      {props.children}
    </button>
  );
}

interface MoveFormProps extends ChangeFormProps {
  onMoved: (lesson: AdminLesson, to: number) => void;
}
export function MoveForm(props: MoveFormProps) {
  // The form belongs to the lesson as it was when it opened.
  const { id, kind, startsAt, endsAt, freeUntil, timezone } = untrack(() => props.lesson);
  const teaching = untrack(() => props.timezone);
  const entry = createTimeEntry({
    timed: { kind, moving: id },
    timezone: teaching,
    near: startsAt,
    present: startsAt,
  });
  const reply = createReply(entry.chosen);
  const isLate = Date.now() > freeUntil;
  const late = () => isLate || reply.warnings().includes("late");
  const [reasonError, setReasonError] = createSignal<string>();
  const { busy, run } = untrack(() => props.task);
  const left = createLeft();
  const submit = (event: Submit) => {
    const reason = readForm(event)("reason").trim();
    void run(async () => {
      reply.setProblem(undefined);
      setReasonError(undefined);
      const complaint = entry.complaint();
      const start = entry.start();
      if (complaint !== undefined || start === undefined) {
        reply.setProblem(complaint);
        return;
      }
      const missing = late() ? reasonProblem(reason) : undefined;
      if (missing !== undefined) {
        setReasonError(missing);
        return;
      }
      const about = reply.chosen();
      const move = {
        startsAt: start,
        acceptedWarnings: reply.warnings(),
        reason: late() ? reason : null,
      };
      const result = await adminClient.moveLesson(id, move, props.retry.keyFor({ id, move }));
      if (left()) return;
      if (result.ok) {
        props.retry.done();
        props.onMoved(result.value, start);
        return;
      }
      const { failure, warnings } = result;
      if (leaveIfEnded(failure)) return;
      if (failure === "Throttled" || failure === "TemporaryFailure") {
        if (reply.chosen() === about) {
          reply.setProblem(lostText(failure));
          return;
        }
        // Another press would ask for something else now.
        if ((await props.recheck()) && !left())
          reply.setProblem(
            "We didn’t get an answer. The lesson may have moved to " +
              momentText(start, teaching) +
              ". Check its time above before you go on.",
          );
        return;
      }
      if (failure === "Validation") {
        reply.setProblem(failureMessage(failure));
        return;
      }
      if (warnings) {
        // Unless Ines has chosen something else in the meantime.
        if (reply.chosen() === about) reply.setWarnings(warnings);
        return;
      }
      if (!(await props.recheck()) || left()) return;
      const time = await entry.choice.reload();
      if (left() || reply.chosen() !== about || (time === "gone" && !entry.byHand())) return;
      reply.clear();
      reply.setProblem(
        "The lesson can’t be moved to this time. Another lesson may be less than 15 minutes away. Choose another time.",
      );
    });
  };
  const span = (start: number, zone: string) =>
    whenText(start, start + endsAt - startsAt, zone) + ", " + timezoneText(zone);
  return (
    <form
      method="post"
      novalidate
      onSubmit={submit}
      class="bc-booking bc-inset"
      aria-labelledby="move-title"
    >
      <FormTitle id="move-title">Choose a new time</FormTitle>
      <div class="bc-move">
        <div class="bc-move__main">
          <TimeEntry id="move" entry={entry} />
        </div>
        <div class="bc-move__side">
          <Show
            when={entry.start()}
            fallback={<p class="bc-field__hint">Choose a day and a time.</p>}
          >
            {(start) => (
              <div class="bc-booking__chosen">
                <p>
                  <strong>{span(start(), teaching)}</strong>
                </p>
                <Show when={timezone !== teaching}>
                  <p>For the student: {span(start(), timezone)}</p>
                </Show>
              </div>
            )}
          </Show>
          <Show when={late()}>
            <p>
              Students can’t move this lesson themselves any more. You can, and the lesson isn’t
              used up by it.
            </p>
            <ReasonField error={reasonError()} />
          </Show>
          <Show when={reply.problem() ?? entry.gone()}>
            {(message) => <Notice tone="problem">{message()}</Notice>}
          </Show>
          <ConfirmedSubmit
            id="move"
            reply={reply}
            submit="Move lesson"
            anyway="Move anyway"
            busy={busy() && "Moving…"}
            back="move"
          />
          <CloseButton id="move-close" busy={busy()} close={props.onClose}>
            Keep this time
          </CloseButton>
        </div>
      </div>
    </form>
  );
}

const [BACK, USE] = ["back", "use"];
interface Choices {
  back: { label: string; detail: string };
  use: { label: string; detail: string };
}
// What both ways of cancelling mean, depending on what pays for the lesson.
function choicesFor({ covered, outstanding }: AdminLesson): Choices {
  if (outstanding)
    return {
      back: { label: "Just cancel it", detail: "Then nothing has to be paid." },
      use: { label: "Count it as used up", detail: "It still has to be paid." },
    };
  if (covered === "package")
    return {
      back: { label: "Give the lesson back", detail: "It goes back into the package." },
      use: { label: "Count it as used up", detail: "The student loses this lesson." },
    };
  if (covered === "payment")
    return {
      back: {
        label: "Just cancel it",
        detail: "It was paid separately, so you usually pay it back or find another time.",
      },
      use: { label: "Count it as used up", detail: "The payment usually stays with you." },
    };
  return {
    back: { label: "Just cancel it", detail: "Nothing has to be paid." },
    use: { label: "Count it as used up", detail: "Nothing has to be paid either." },
  };
}

interface CancelFormProps extends ChangeFormProps {
  onCancelled: (lesson: AdminLesson) => void;
}
export function CancelForm(props: CancelFormProps) {
  const lesson = untrack(() => props.lesson);
  const { id, kind, covered } = lesson;
  const choices = choicesFor(lesson);
  const [problem, setProblem] = createSignal<string>();
  const [reasonError, setReasonError] = createSignal<string>();
  const { busy, run } = untrack(() => props.task);
  const left = createLeft();
  const submit = (event: Submit) => {
    const field = readForm(event);
    void run(async () => {
      setProblem(undefined);
      const reason = field("reason").trim();
      const missing = reasonProblem(reason);
      setReasonError(missing);
      if (missing !== undefined) return;
      const input = { reason, useLesson: field("use") === USE };
      const key = props.retry.keyFor({ cancel: id, input });
      const result = await adminClient.cancelLesson(id, input, key);
      if (left()) return;
      if (result.ok) {
        props.retry.done();
        props.onCancelled(result.value);
        return;
      }
      const { failure } = result;
      if (leaveIfEnded(failure)) return;
      if (failure === "Throttled" || failure === "TemporaryFailure") {
        setProblem(lostText(failure));
        return;
      }
      if (failure === "Validation") {
        setProblem(failureMessage(failure));
        return;
      }
      if (await props.recheck())
        setProblem("The lesson couldn’t be cancelled. Please press the button again.");
    });
  };
  return (
    <form
      method="post"
      novalidate
      onSubmit={submit}
      class="bc-booking bc-inset"
      aria-labelledby="cancel-title"
    >
      <FormTitle id="cancel-title">Cancel this lesson?</FormTitle>
      <p>Google Calendar tells the student by email.</p>
      <Show when={kind !== "call"}>
        <ChoiceField
          name="use"
          legend="What happens with the lesson?"
          value={BACK}
          options={[
            { value: BACK, ...choices.back },
            { value: USE, ...choices.use },
          ]}
        />
        <Show when={covered === "payment"}>
          <p>Either way, you find a note about the payment under Today.</p>
        </Show>
      </Show>
      <ReasonField error={reasonError()} />
      <Show when={problem()}>{(message) => <Notice tone="problem">{message()}</Notice>}</Show>
      <SubmitButton id="cancel-submit" busy={busy() && "Cancelling…"}>
        Cancel the lesson
      </SubmitButton>
      <CloseButton id="cancel-close" busy={busy()} close={props.onClose}>
        Keep lesson
      </CloseButton>
    </form>
  );
}
