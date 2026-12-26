import type { FailureTag, FormCheck, NewOrder } from "@bubblychinese/contracts";
import { request } from "./request";

type OrderResult = { reference: string } | { problem: string };

const PROBLEMS: Partial<Record<FailureTag, string>> = {
  Validation: "Check your name and email address, then try again.",
  Throttled: "That’s a lot of orders in a short time. Wait ten minutes, then try again.",
};
const UNCLEAR =
  "We couldn’t confirm your order. Check your connection and try again. You won’t order twice.";

// The same key makes a repeated try count as one order.
export async function placeOrder(
  details: NewOrder,
  form: FormCheck,
  key: string,
): Promise<OrderResult> {
  const result = await request("POST /api/v1/guest/orders", {
    body: { ...details, form },
    key,
  });
  return result.ok
    ? { reference: result.value.reference }
    : { problem: PROBLEMS[result.failure] ?? UNCLEAR };
}
