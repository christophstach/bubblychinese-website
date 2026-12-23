import { METHOD_NAMES, PAYMENT_METHODS, type Offer } from "@bubblychinese/contracts/offers";
import {
  ChoiceField,
  createRetryKey,
  createTask,
  Notice,
  readForm,
  SubmitButton,
  TextField,
} from "@bubblychinese/ui";
import { createSignal, Show } from "solid-js";
import { placeOrder, type OrderDetails } from "../lib/order";

const OPTIONS = PAYMENT_METHODS.map((value) => ({ value, label: METHOD_NAMES[value] }));

export function OrderForm(props: { offer: Offer }) {
  const [problem, setProblem] = createSignal<string>();
  const [placed, setPlaced] = createSignal<{ reference: string; order: OrderDetails }>();
  const { busy, run } = createTask();
  const { keyFor } = createRetryKey();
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
      const result = await placeOrder(order, keyFor(order));
      if ("reference" in result) setPlaced({ reference: result.reference, order });
      else setProblem(result.problem);
    });
  };
  return (
    <Show
      when={placed()}
      fallback={
        <form method="post" novalidate onSubmit={submit} class="bc-buy__form">
          <Show when={problem()}>{(message) => <Notice tone="problem">{message()}</Notice>}</Show>
          <TextField name="name" label="Your name" autocomplete="name" />
          <TextField
            name="email"
            label="Email"
            type="email"
            autocomplete="email"
            hint="Ines writes to you here, and you use it to sign in later."
          />
          <ChoiceField
            name="method"
            legend="How would you like to pay?"
            options={OPTIONS}
            value="wise"
          />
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
        </form>
      }
    >
      {(done) => (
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
            <p>Once your payment arrives, you get an invitation to your student account.</p>
          </div>
        </Notice>
      )}
    </Show>
  );
}
