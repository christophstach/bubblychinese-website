import type { Order } from "@bubblychinese/contracts";
import { METHOD_NAMES } from "@bubblychinese/contracts/offers";
import {
  createPrivate,
  createTask,
  failureMessage,
  readForm,
  SubmitButton,
  TextField,
  Unavailable,
} from "@bubblychinese/portal-ui";
import { buttonClasses } from "@bubblychinese/ui";
import { createSignal, createUniqueId, For, Show } from "solid-js";
import { adminClient } from "../client";
import { createCopy } from "./copy";
import { dollars } from "./money";
import { OrderState } from "./OrderList";
import { PaymentForm } from "./PaymentForm";

const paymentMessage = (order: Order) =>
  [
    "Hi " + order.name + ",",
    `thank you for ordering ${order.lessons} classes (${dollars(order.amountCents)}, valid for ${order.weeks} weeks).`,
    "Please pay with " + METHOD_NAMES[order.method] + ":\n" + order.instructions.trim(),
    "Add this reference to your payment: " + order.reference,
    "As soon as it arrives, I’ll send you the link to your student account.",
    "Ines",
  ].join("\n\n");

function PaymentMessage(props: { order: Order }) {
  const id = createUniqueId();
  const { copy, message } = createCopy();
  let field: HTMLTextAreaElement | undefined;
  return (
    <section class="bc-portal-section" aria-labelledby="order-message">
      <h2 id="order-message">Send the payment details</h2>
      <Show
        when={props.order.instructions.trim() !== ""}
        fallback={
          <p>
            You haven’t entered how to pay with {METHOD_NAMES[props.order.method]} yet.{" "}
            <a id="order-academy" href="/academy">
              Enter your payment details
            </a>
          </p>
        }
      >
        <div class="bc-link-box">
          <div class="bc-field">
            <label for={id} class="bc-field__label">
              Message for {props.order.email}
            </label>
            <textarea
              ref={(element) => {
                field = element;
              }}
              id={id}
              readonly
              class="bc-field__input bc-text-area bc-text-area--message"
            >
              {paymentMessage(props.order)}
            </textarea>
          </div>
          <button
            type="button"
            class={buttonClasses({ size: "md", class: "bc-btn--full" })}
            onClick={() => void copy(paymentMessage(props.order), field)}
          >
            Copy payment message
          </button>
          <output>{message("message")}</output>
        </div>
      </Show>
    </section>
  );
}

function CancelOrder(props: { id: string; cancelled: () => Promise<void> }) {
  const [asking, setAsking] = createSignal(false);
  const [problem, setProblem] = createSignal<string>();
  const { busy, run } = createTask();
  const submit = (event: SubmitEvent & { currentTarget: HTMLFormElement }) => {
    const reason = readForm(event)("reason").trim();
    void run(async () => {
      setProblem(undefined);
      const result = await adminClient.cancelOrder(props.id, reason);
      if (result.ok) await props.cancelled();
      else
        setProblem(
          failureMessage(result.failure, {
            Validation: "Write a short reason.",
            Conflict: "This order changed meanwhile. Reload the page to see it.",
          }),
        );
    });
  };
  return (
    <section class="bc-portal-section" aria-labelledby="order-cancel">
      <h2 id="order-cancel">No payment?</h2>
      <Show
        when={asking()}
        fallback={
          <button
            id="order-cancel-start"
            type="button"
            class="bc-text-button"
            onClick={() => {
              setAsking(true);
            }}
          >
            Cancel order…
          </button>
        }
      >
        <form method="post" novalidate onSubmit={submit} class="bc-portal-form__fields">
          <TextField
            name="reason"
            label="Reason, for your records"
            autocomplete="off"
            error={problem()}
          />
          <SubmitButton busy={busy() && "Cancelling…"}>Cancel order</SubmitButton>
          <button
            type="button"
            class="bc-text-button"
            onClick={() => {
              setAsking(false);
            }}
          >
            Keep order
          </button>
        </form>
      </Show>
    </section>
  );
}

const facts = (current: Order) => [
  ["Reference", current.reference],
  ["Name", current.name],
  ["Email", current.email],
  ["Package", `${current.lessons} classes, valid for ${current.weeks} weeks`],
  ["Total", dollars(current.amountCents)],
  ["Payment method", METHOD_NAMES[current.method]],
  [
    "Ordered",
    new Intl.DateTimeFormat("en-GB", { dateStyle: "long", timeStyle: "short" }).format(
      current.createdAt,
    ),
  ],
];

export function OrderDetail(props: { id: string }) {
  const order = createPrivate((signal) => adminClient.order(props.id, signal));
  return (
    <>
      <p class="bc-portal-form__links">
        <a id="order-back" href="/orders">
          All orders
        </a>
      </p>
      <Show
        when={order.value()}
        fallback={<Unavailable status={order.status()} retry={order.refresh} />}
      >
        {(current) => (
          <>
            <div>
              <OrderState state={current().state} />
            </div>
            <dl class="bc-portal-facts">
              <For each={facts(current())}>
                {([label, value]) => (
                  <div>
                    <dt>{label}</dt>
                    <dd>{value}</dd>
                  </div>
                )}
              </For>
            </dl>
            <Show when={current().state === "pending"}>
              <PaymentMessage order={current()} />
              <section class="bc-portal-section" aria-labelledby="order-payment">
                <h2 id="order-payment">Payment received?</h2>
                <PaymentForm order={current()} />
              </section>
              <CancelOrder id={props.id} cancelled={order.refresh} />
            </Show>
            <Show when={current().studentId}>
              {(studentId) => (
                <p class="bc-portal-form__links">
                  <a id="order-student" href={"/students/" + encodeURIComponent(studentId())}>
                    Open the student
                  </a>
                </p>
              )}
            </Show>
          </>
        )}
      </Show>
    </>
  );
}
