import type { AdminLesson, Lesson, Order } from "@bubblychinese/contracts";
import { METHOD_NAMES, TRIAL_CENTS, type PaymentMethod } from "@bubblychinese/contracts/offers";
import { timezoneText, whenText } from "@bubblychinese/ui";
import { dollars } from "./money";

export const KINDS: Record<Lesson["kind"], string> = {
  call: "free call",
  trial: "trial lesson",
  lesson: "lesson",
};

// In the timezone of whoever takes the lesson, because the text is for them.
const theirTime = ({ startsAt, endsAt, timezone }: AdminLesson) =>
  whenText(startsAt, endsAt, timezone) + " (" + timezoneText(timezone) + ")";

const letter = (name: string, ...parts: string[]) =>
  ["Hi " + name + ",", ...parts, "Ines"].join("\n\n");
const howToPay = (method: PaymentMethod, instructions: string) =>
  "Please pay with " + METHOD_NAMES[method] + ":\n" + instructions.trim();

export const orderMessage = (order: Order): string =>
  letter(
    order.name,
    `thank you for ordering ${order.lessons} classes (${dollars(order.amountCents)}, valid for ${order.weeks} weeks).`,
    howToPay(order.method, order.instructions),
    "Add this reference to your payment: " + order.reference,
    order.orderedBy
      ? "As soon as it arrives, I’ll add the lessons to your account."
      : "As soon as it arrives, I’ll send you the link to your student account.",
  );

export const trialMessage = (lesson: AdminLesson, method: PaymentMethod): string =>
  letter(
    lesson.name,
    "I’m looking forward to your trial lesson on " + theirTime(lesson) + ".",
    "It costs " + dollars(TRIAL_CENTS) + ". " + howToPay(method, lesson.instructions),
    "See you soon!",
  );

export const failedBookingMessage = (lesson: AdminLesson): string =>
  letter(
    lesson.name,
    `I’m sorry, something went wrong with my calendar, so your ${KINDS[lesson.kind]} on ${theirTime(lesson)} isn’t booked.`,
    "Please choose another time, or write to me and we’ll find one together.",
  );

export const failedMoveMessage = (lesson: AdminLesson): string =>
  letter(
    lesson.name,
    `I’m sorry, something went wrong with my calendar, so your ${KINDS[lesson.kind]} couldn’t be moved. It stays at ${theirTime(lesson)}.`,
    "If that doesn’t suit you, please choose another time, or write to me and we’ll find one together.",
  );
