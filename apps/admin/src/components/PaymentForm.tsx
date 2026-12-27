import type { Order, Receipt } from "@bubblychinese/contracts";
import { PAYMENT_METHODS } from "@bubblychinese/contracts/offers";
import {
  ChoiceField,
  createRetryKey,
  createTask,
  Notice,
  readForm,
  SubmitButton,
  TextField,
} from "@bubblychinese/ui";
import { createLeft, failureMessage } from "@bubblychinese/portal";
import { visit } from "@bubblychinese/portal/navigation";
import { createSignal, Show } from "solid-js";
import { adminClient } from "../client";
import { readAmount, today } from "./money";
import { ReceiptFields } from "./ReceiptFields";

const NEW = "new";

export function PaymentForm(props: { order: Order }) {
  const [problem, setProblem] = createSignal<string>();
  const { busy, run } = createTask();
  const left = createLeft();
  const { keyFor } = createRetryKey();
  const people = () => props.order.matches.filter((student) => student.status !== "suspended");
  const options = () => [
    ...people().map(({ id, name }) => ({
      value: id,
      label: name,
      detail: "Already a student with this email address",
    })),
    { value: NEW, label: "Add " + props.order.name + " as a new student" },
  ];
  const submit = (event: SubmitEvent & { currentTarget: HTMLFormElement }) => {
    const field = readForm(event);
    void run(async () => {
      setProblem(undefined);
      const buyer = props.order.orderedBy?.id ?? field("student");
      const amountCents = readAmount(field("amount"));
      if (buyer === "") {
        setProblem("Choose who gets the lessons.");
        return;
      }
      if (amountCents === null) {
        setProblem("Enter the amount like 400 or 400.50.");
        return;
      }
      const receipt: Receipt = {
        studentId: buyer === NEW ? null : buyer,
        amountCents,
        currency: field("currency").trim().toUpperCase(),
        method: PAYMENT_METHODS.find((entry) => entry === field("method")) ?? props.order.method,
        receivedOn: field("receivedOn"),
        startsOn: field("startsOn"),
      };
      const result = await adminClient.confirmOrder(props.order.id, receipt, keyFor(receipt));
      if (left()) return;
      if (result.ok) visit("/students/" + encodeURIComponent(result.value));
      else
        setProblem(
          failureMessage(result.failure, {
            Validation: "Check the currency, such as USD, and both dates.",
            Conflict:
              props.order.orderedBy?.status === "suspended"
                ? "This student is suspended. Restore them first, then confirm the payment."
                : "This order changed meanwhile. Reload the page to see it.",
          }),
        );
    });
  };
  return (
    <form method="post" novalidate onSubmit={submit} class="bc-portal-form__fields">
      <Show
        when={props.order.orderedBy}
        fallback={
          <>
            <ChoiceField
              name="student"
              legend="Who gets the lessons?"
              options={options()}
              {...(people().length === 0 ? { value: NEW } : {})}
            />
            <p class="bc-field__hint">
              Is this someone you already teach under another address? Change the email in their
              details first, then open this order again.
            </p>
          </>
        }
      >
        {(student) => (
          <p>
            The lessons go to <strong>{student().name}</strong>, who ordered in the student portal.
          </p>
        )}
      </Show>
      <ReceiptFields
        amountCents={props.order.amountCents}
        method={props.order.method}
        day={today()}
      />
      <TextField
        name="startsOn"
        label="First day of the package"
        type="date"
        autocomplete="off"
        value={today()}
        hint={"The lessons are valid for " + props.order.weeks + " weeks from this day."}
      />
      <Show when={problem()}>{(message) => <Notice tone="problem">{message()}</Notice>}</Show>
      <SubmitButton busy={busy() && "Confirming…"}>
        Confirm payment and add {props.order.lessons} lessons
      </SubmitButton>
    </form>
  );
}
