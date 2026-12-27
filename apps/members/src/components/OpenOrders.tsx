import type { OpenOrder } from "@bubblychinese/contracts";
import { METHOD_NAMES } from "@bubblychinese/contracts/offers";
import { createCached } from "@bubblychinese/portal";
import { Unavailable } from "@bubblychinese/ui/portal";
import { portalClient } from "@bubblychinese/portal/client";
import { For, Show } from "solid-js";

// Everything needed to pay an order.
export function HowToPay(props: { order: OpenOrder }) {
  return (
    <dl class="bc-portal-facts">
      <div>
        <dt>Package</dt>
        <dd>{props.order.lessons} classes</dd>
      </div>
      <div>
        <dt>Amount</dt>
        <dd>${props.order.amountCents / 100} USD</dd>
      </div>
      <div>
        <dt>Reference for your payment</dt>
        <dd>{props.order.reference}</dd>
      </div>
      <div>
        <dt>Pay with {METHOD_NAMES[props.order.method]}</dt>
        <dd class="bc-portal-facts__text">
          {props.order.instructions.trim() || "Ines will send you the details."}
        </dd>
      </div>
    </dl>
  );
}

export function OpenOrders() {
  const orders = createCached(["orders"], portalClient.orders);
  return (
    <Show
      when={orders.value()}
      fallback={
        <Show when={orders.status() === "failed"}>
          <Unavailable status="failed" retry={orders.refresh} />
        </Show>
      }
    >
      {(current) => (
        <Show when={current().length > 0}>
          <section class="bc-portal-section" aria-labelledby="open-orders">
            <h2 id="open-orders">Waiting for your payment</h2>
            <For each={current()}>{(order) => <HowToPay order={order} />}</For>
            <p>
              You can book these lessons once Ines has confirmed your payment. Already paid, or
              changed your mind? Just tell Ines.
            </p>
          </section>
        </Show>
      )}
    </Show>
  );
}
