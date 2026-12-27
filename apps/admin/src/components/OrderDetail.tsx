import type { Order } from "@bubblychinese/contracts";
import { METHOD_NAMES } from "@bubblychinese/contracts/offers";
import { createCached, failureMessage } from "@bubblychinese/portal";
import { buttonClasses, createTask, readForm, SubmitButton, TextField } from "@bubblychinese/ui";
import { Unavailable } from "@bubblychinese/ui/portal";
import { createSignal, For, Show } from "solid-js";
import { adminClient } from "../client";
import { PaymentMessage } from "./CopyMessage";
import { orderMessage } from "./messages";
import { dollars } from "./money";
import { OrderState } from "./OrderList";
import { PaymentForm } from "./PaymentForm";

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
  const order = createCached(["order", props.id], (signal) => adminClient.order(props.id, signal));
  return (
    <>
      <Show
        when={order.value()}
        fallback={<Unavailable status={order.status()} retry={order.refresh} />}
      >
        {(current) => (
          <>
            <div class="bc-columns">
              <div class="bc-column bc-column--wide">
                <div class="bc-portal-card">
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
                  <Show when={current().studentId}>
                    {(studentId) => (
                      <div class="bc-portal-actions">
                        <a
                          id="order-student"
                          href={"/students/" + encodeURIComponent(studentId())}
                          class={buttonClasses({ variant: "secondary", size: "sm" })}
                        >
                          Open the student
                        </a>
                      </div>
                    )}
                  </Show>
                </div>
                <Show when={current().state === "pending"}>
                  <section class="bc-portal-section" aria-labelledby="order-message">
                    <h2 id="order-message">Send the payment details</h2>
                    <PaymentMessage
                      id="order"
                      method={current().method}
                      instructions={current().instructions}
                      email={current().email}
                      text={() => orderMessage(current())}
                      open
                    />
                  </section>
                </Show>
              </div>
              <div class="bc-column">
                <Show when={current().state === "pending"}>
                  <section class="bc-portal-section" aria-labelledby="order-payment">
                    <h2 id="order-payment">Payment received?</h2>
                    <PaymentForm order={current()} />
                  </section>
                  <CancelOrder id={props.id} cancelled={order.refresh} />
                </Show>
              </div>
            </div>
          </>
        )}
      </Show>
    </>
  );
}
