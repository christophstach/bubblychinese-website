import type { AdminLesson } from "@bubblychinese/contracts";
import { createLeft, failureMessage, leaveIfEnded } from "@bubblychinese/portal";
import { Notice, readForm, SubmitButton } from "@bubblychinese/ui";
import { createSignal, Show, untrack } from "solid-js";
import { adminClient } from "../client";
import { CloseButton, FormTitle, lostText, type ChangeFormProps } from "./ChangeForms";
import { ReasonField, reasonProblem } from "./confirmation";
import { paymentText } from "./money";

interface UndoSettlementProps extends ChangeFormProps {
  onUndone: (lesson: AdminLesson) => void;
}

// Takes back a payment or waiver that was entered by mistake.
export function UndoSettlement(props: UndoSettlementProps) {
  const { id, state, outcome, covered, payment } = untrack(() => props.lesson);
  const owed = state === "booked" || outcome === "late";
  const [problem, setProblem] = createSignal<string>();
  const [reasonError, setReasonError] = createSignal<string>();
  const { busy, run } = untrack(() => props.task);
  const left = createLeft();
  const submit = (event: SubmitEvent & { currentTarget: HTMLFormElement }) => {
    const field = readForm(event);
    void run(async () => {
      setProblem(undefined);
      const reason = field("reason").trim();
      const missing = reasonProblem(reason);
      setReasonError(missing);
      if (missing !== undefined) return;
      const key = props.retry.keyFor({ undo: id, reason });
      const result = await adminClient.undoSettlement(id, reason, key);
      if (left()) return;
      if (result.ok) {
        props.retry.done();
        props.onUndone(result.value);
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
      if (await props.recheck()) setProblem("That didn’t work. Please press the button again.");
    });
  };
  return (
    <form
      method="post"
      novalidate
      onSubmit={submit}
      class="bc-booking bc-inset"
      aria-labelledby="undo-title"
    >
      <FormTitle id="undo-title">
        {covered === "payment" ? "Undo the recorded payment?" : "Undo the waiver?"}
      </FormTitle>
      <Show when={payment}>{(entry) => <p>You entered {paymentText(entry())}.</p>}</Show>
      <p>
        {owed
          ? "The payment is open again afterwards, and you can enter it correctly."
          : "The lesson is cancelled, so nothing has to be paid afterwards."}
      </p>
      <Show when={covered === "payment"}>
        <p>This only corrects your records. No money is paid back.</p>
      </Show>
      <ReasonField error={reasonError()} />
      <Show when={problem()}>{(message) => <Notice tone="problem">{message()}</Notice>}</Show>
      <SubmitButton id="undo-submit" busy={busy() && "Undoing…"}>
        Undo it
      </SubmitButton>
      <CloseButton id="undo-close" busy={busy()} close={props.onClose}>
        Keep it
      </CloseButton>
    </form>
  );
}
