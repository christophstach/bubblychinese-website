import type { LessonPayment } from "@bubblychinese/contracts";
import { METHOD_NAMES } from "@bubblychinese/contracts/offers";
import { dayText } from "@bubblychinese/ui";

export const dollars = (cents: number): string =>
  "US$" + (cents % 100 === 0 ? String(cents / 100) : (cents / 100).toFixed(2));

export const paymentText = ({ amountCents, currency, method, receivedOn }: LessonPayment) =>
  (currency === "USD" ? dollars(amountCents) : (amountCents / 100).toFixed(2) + " " + currency) +
  " with " +
  METHOD_NAMES[method] +
  ", received on " +
  dayText(receivedOn);

// Accepts 400, 400.50 and 400,50. Anything unclear, such as 1,000, is refused.
export function readAmount(text: string): number | null {
  const match = /^(\d{1,6})(?:[.,](\d{1,2}))?$/u.exec(text.trim());
  if (!match) return null;
  const cents = Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
  return cents > 0 ? cents : null;
}

const two = (value: number) => String(value).padStart(2, "0");

// Today where Ines is, as a date field needs it.
export function today(): string {
  const now = new Date();
  return now.getFullYear() + "-" + two(now.getMonth() + 1) + "-" + two(now.getDate());
}
