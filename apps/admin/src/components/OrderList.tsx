import type { OrderSummary } from "@bubblychinese/contracts";
import { createPrivate, Unavailable } from "@bubblychinese/portal-ui";
import { Badge, type BadgeTone } from "@bubblychinese/ui";
import { For, Show } from "solid-js";
import { adminClient } from "../client";
import { dollars } from "./money";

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
  const orders = createPrivate(adminClient.orders);
  return (
    <>
      <p class="bc-portal-form__links">
        <a id="orders-academy" href="/academy">
          Your payment details and timezone
        </a>
      </p>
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
                    <a href={"/orders/" + encodeURIComponent(order.id)}>
                      {order.name}, {order.lessons} classes, {dollars(order.amountCents)}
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
    </>
  );
}

// Without email, this is how Ines notices a new order.
export function WaitingOrders() {
  const orders = createPrivate(adminClient.orders);
  const waiting = () => orders.value()?.filter((order) => order.state === "pending").length ?? 0;
  return (
    <Show when={waiting() > 0}>
      <p class="bc-portal-form__links">
        <a id="students-orders" href="/orders">
          {waiting() === 1
            ? "1 order is waiting for payment"
            : waiting() + " orders are waiting for payment"}
        </a>
      </p>
    </Show>
  );
}
