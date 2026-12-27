import type { OpenOrder } from "@bubblychinese/contracts";
import {
  findOffer,
  METHOD_NAMES,
  OFFERS,
  PAYMENT_METHODS,
  totalCents,
} from "@bubblychinese/contracts/offers";
import {
  buttonClasses,
  ChoiceField,
  createRetryKey,
  createTask,
  Notice,
  readForm,
  SubmitButton,
} from "@bubblychinese/ui";
import { createLeft, failureMessage, leaveIfEnded } from "@bubblychinese/portal";
import { FocusNotice } from "@bubblychinese/ui/portal";
import { portalClient } from "@bubblychinese/portal/client";
import { createSignal, Show } from "solid-js";
import { HowToPay, OpenOrders } from "./OpenOrders";

const FIRST = "pack-10";
const PACKAGES = OFFERS.map((offer) => ({
  value: offer.id,
  label: offer.lessons + " classes",
  detail: `$${totalCents(offer) / 100} USD, $${offer.lessonCents / 100} per class`,
}));
const METHODS = PAYMENT_METHODS.map((value) => ({ value, label: METHOD_NAMES[value] }));

export function BuyPackage() {
  const [chosen, setChosen] = createSignal<string>(FIRST);
  const [problem, setProblem] = createSignal<string>();
  const [placed, setPlaced] = createSignal<OpenOrder>();
  const { busy, run } = createTask();
  const left = createLeft();
  const { keyFor } = createRetryKey();
  const submit = (event: SubmitEvent & { currentTarget: HTMLFormElement }) => {
    const field = readForm(event);
    void run(async () => {
      setProblem(undefined);
      const packageId = findOffer(field("package"))?.id;
      const method = PAYMENT_METHODS.find((entry) => entry === field("method"));
      if (!packageId || !method) {
        setProblem("Choose a package and how you would like to pay.");
        return;
      }
      const order = { packageId, method };
      const result = await portalClient.placeOrder(order, keyFor(order));
      if (left()) return;
      if (result.ok) setPlaced(result.value);
      else if (!leaveIfEnded(result.failure))
        setProblem(
          failureMessage(result.failure, {
            TemporaryFailure:
              "We can’t tell whether your order arrived. Press the button again, you won’t order twice.",
          }),
        );
    });
  };
  return (
    <Show
      when={placed()}
      fallback={
        <div class="bc-stack">
          <OpenOrders />
          <form method="post" novalidate onSubmit={submit} class="bc-checkout">
            <div class="bc-checkout__main">
              <ChoiceField
                id="package"
                name="package"
                legend="Which package would you like?"
                options={PACKAGES}
                value={FIRST}
                onChoose={(value) => {
                  setChosen(value);
                }}
              />
              <ChoiceField
                id="method"
                name="method"
                legend="How would you like to pay?"
                options={METHODS}
                value="wise"
              />
            </div>
            <div class="bc-checkout__side">
              <h2>Your package</h2>
              <Show when={findOffer(chosen())}>
                {(offer) => (
                  <dl class="bc-summary">
                    <div>
                      <dt>Classes</dt>
                      <dd>{offer().lessons} of 50 minutes</dd>
                    </div>
                    <div>
                      <dt>Valid for</dt>
                      <dd>{offer().weeks} weeks from your start date</dd>
                    </div>
                    <div class="bc-summary__total">
                      <dt>Total</dt>
                      <dd>${totalCents(offer()) / 100} USD</dd>
                    </div>
                  </dl>
                )}
              </Show>
              <Show when={problem()}>
                {(message) => <Notice tone="problem">{message()}</Notice>}
              </Show>
              <SubmitButton id="buy-package" busy={busy() && "Sending your order…"}>
                Order this package
              </SubmitButton>
              <p class="bc-field__hint">
                Nothing is charged now. You see how to pay right after ordering.
              </p>
            </div>
          </form>
        </div>
      }
    >
      {(order) => (
        <div class="bc-portal-card">
          <FocusNotice tone="success">
            <p>
              <strong>Thank you! Your order has arrived.</strong> Please pay it as shown here. Ines
              adds the lessons to your account once she has your payment.
            </p>
          </FocusNotice>
          <HowToPay order={order()} />
          <div class="bc-portal-actions">
            <a id="buy-done" href="/" class={buttonClasses({ variant: "secondary" })}>
              Back to home
            </a>
          </div>
        </div>
      )}
    </Show>
  );
}
