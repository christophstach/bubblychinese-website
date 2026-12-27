import type { OrderSummary } from "@bubblychinese/contracts";
import { createCached } from "@bubblychinese/portal";
import { Unavailable } from "@bubblychinese/ui/portal";
import { Badge, type BadgeTone } from "@bubblychinese/ui";
import { For, Show } from "solid-js";
import { adminClient } from "../client";
import { dollars } from "./money";
import { Initial } from "./StudentStatus";

const STATE: Record<OrderSummary["state"], { label: string; tone: BadgeTone }> = {
  pending: { label: "Waiting for payment", tone: "mango" },
  paid: { label: "Paid", tone: "matcha" },
  cancelled: { label: "Cancelled", tone: "coral" },
};
export const OrderState = (props: { state: OrderSummary["state"] }) => (
  <Badge tone={STATE[props.state].tone}>{STATE[props.state].label}</Badge>
);
// The API lists this many at most. Waiting orders always come first.
const SHOWN = 100;

export function OrderList() {
  const orders = createCached(["orders"], adminClient.orders);
  return (
    <div class="bc-columns">
      <div class="bc-column bc-column--wide">
        <div class="bc-portal-card">
          <Show
            when={orders.value()}
            fallback={<Unavailable status={orders.status()} retry={orders.refresh} />}
          >
            {(current) => (
              <Show
                when={current().length > 0}
                fallback={<p>No orders yet. Orders from the website appear here.</p>}
              >
                <ul class="bc-student-list" aria-label="Orders">
                  <For each={current()}>
                    {(order) => (
                      <li>
                        <Initial name={order.name} />
                        <a
                          href={"/orders/" + encodeURIComponent(order.id)}
                          class="bc-student-list__main"
                        >
                          {order.name}{" "}
                          <span class="bc-student-list__detail">
                            {order.lessons} classes, {dollars(order.amountCents)}
                          </span>
                        </a>
                        <OrderState state={order.state} />
                      </li>
                    )}
                  </For>
                </ul>
                <Show when={current().length >= SHOWN}>
                  <p>These are the latest {SHOWN} orders.</p>
                </Show>
              </Show>
            )}
          </Show>
        </div>
      </div>
      <div class="bc-column">
        <section class="bc-portal-section" aria-labelledby="orders-details">
          <h2 id="orders-details">Payment details</h2>
          <p>How students pay you. It goes into the message you copy from an order.</p>
          <a id="orders-academy" href="/academy" class="bc-text-button">
            Your payment details and timezone
          </a>
        </section>
      </div>
    </div>
  );
}
