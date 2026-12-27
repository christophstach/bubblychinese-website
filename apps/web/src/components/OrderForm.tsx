import type { NewOrder } from "@bubblychinese/contracts";
import {
  METHOD_NAMES,
  PAYMENT_METHODS,
  totalCents,
  type Offer,
} from "@bubblychinese/contracts/offers";
import {
  ChoiceField,
  createFormCheck,
  createRetryKey,
  createTask,
  FormCheckField,
  Notice,
  readForm,
  SubmitButton,
  TextField,
} from "@bubblychinese/ui";
import { createSignal, flush, Show } from "solid-js";
import { placeOrder } from "../lib/order";
import { AskInes } from "./AskInes";

const OPTIONS = PAYMENT_METHODS.map((value) => ({ value, label: METHOD_NAMES[value] }));

export function OrderForm(props: { offer: Offer }) {
  const [problem, setProblem] = createSignal<string>();
  const [placed, setPlaced] = createSignal<{ reference: string; order: NewOrder }>();
  const { busy, run } = createTask();
  const { keyFor } = createRetryKey();
  const waitFormCheck = createFormCheck();
  const submit = (event: SubmitEvent & { currentTarget: HTMLFormElement }) => {
    const field = readForm(event);
    void run(async () => {
      setProblem(undefined);
      const order = {
        packageId: props.offer.id,
        name: field("name").trim(),
        email: field("email").trim(),
        method: PAYMENT_METHODS.find((entry) => entry === field("method")) ?? "wise",
      };
      const form = await waitFormCheck(field);
      if (!form) return;
      const result = await placeOrder(order, form, keyFor(order));
      if ("reference" in result) {
        setPlaced({ reference: result.reference, order });
        flush();
        // The page gets much shorter, so the message could end up behind the header.
        document.getElementById("buy-done")?.focus();
      } else setProblem(result.problem);
    });
  };
  return (
    <Show
      when={placed()}
      fallback={
        <form method="post" novalidate onSubmit={submit} class="bc-checkout">
          <FormCheckField />
          <div class="bc-checkout__main">
            <div class="bc-field-row">
              <TextField name="name" label="Your name" autocomplete="name" />
              <TextField
                name="email"
                label="Email"
                type="email"
                autocomplete="email"
                hint="Ines writes to you here, and you use it to sign in later."
              />
            </div>
            <ChoiceField
              name="method"
              legend="How would you like to pay?"
              options={OPTIONS}
              value="wise"
            />
          </div>
          <div class="bc-checkout__side">
            <h2>Your package</h2>
            <dl class="bc-summary">
              <div>
                <dt>Per class</dt>
                <dd>${props.offer.lessonCents / 100} for 50 minutes</dd>
              </div>
              <div>
                <dt>Valid for</dt>
                <dd>{props.offer.weeks} weeks from your start date</dd>
              </div>
              <div class="bc-summary__total">
                <dt>Total</dt>
                <dd>${totalCents(props.offer) / 100} USD</dd>
              </div>
            </dl>
            <Show when={problem()}>
              {(message) => (
                <Notice tone="problem">
                  <p>
                    {message()} Or <AskInes id="buy-ask" text="write to Ines on Instagram" />.
                  </p>
                </Notice>
              )}
            </Show>
            <SubmitButton busy={busy() && "Sending your order…"}>
              Order {props.offer.lessons} classes
            </SubmitButton>
            <p class="bc-field__hint">
              You don’t pay on this page. By ordering, you agree that we store these details as
              described in the{" "}
              <a id="buy-privacy-link" href="/privacy" class="bc-inline-link">
                privacy policy
              </a>
              .
            </p>
          </div>
        </form>
      }
    >
      {(done) => (
        <div id="buy-done" class="bc-buy__arrived" tabindex={-1}>
          <Notice tone="success">
            <div class="bc-buy__done">
              <p>
                <strong>Thank you! Your order {done().reference} has arrived.</strong>
              </p>
              <p>
                Ines will write to <strong>{done().order.email}</strong> with the details for{" "}
                {METHOD_NAMES[done().order.method]}. Please add the reference {done().reference} to
                your payment.
              </p>
              <p>
                Once your payment arrives, you get an invitation to your student account. If you
                already have one, Ines adds the lessons to it.
              </p>
            </div>
          </Notice>
        </div>
      )}
    </Show>
  );
}
