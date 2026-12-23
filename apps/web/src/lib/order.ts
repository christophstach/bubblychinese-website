import type { PaymentMethod } from "@bubblychinese/contracts/offers";

export interface OrderDetails {
  packageId: string;
  name: string;
  email: string;
  method: PaymentMethod;
}
export type OrderResult = { reference: string } | { problem: string };

const PROBLEMS: Record<number, string> = {
  400: "Check your name and email address, then try again.",
  429: "That’s a lot of orders in a short time. Wait ten minutes, then try again.",
};
const UNCLEAR =
  "We couldn’t confirm your order. Check your connection and try again. You won’t order twice.";

// The same key makes a repeated try count as one order.
export async function placeOrder(details: OrderDetails, key: string): Promise<OrderResult> {
  try {
    const response = await fetch("/api/v1/guest/orders", {
      method: "POST",
      headers: { "content-type": "application/json", "idempotency-key": key },
      body: JSON.stringify(details),
    });
    if (!response.ok) return { problem: PROBLEMS[response.status] ?? UNCLEAR };
    const body: unknown = await response.json();
    return typeof body === "object" &&
      body !== null &&
      "reference" in body &&
      typeof body.reference === "string"
      ? { reference: body.reference }
      : { problem: UNCLEAR };
  } catch {
    return { problem: UNCLEAR };
  }
}
