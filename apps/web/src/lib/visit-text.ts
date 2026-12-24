import type { Introduction } from "@bubblychinese/contracts";
import { LESSON_MINUTES } from "@bubblychinese/contracts/booking";
import { TRIAL_CENTS } from "@bubblychinese/contracts/offers";

// How the booking pages speak about each kind.
export const VISITS: Record<
  Introduction,
  {
    // After "your" or "this".
    name: string;
    title: string;
    book: string;
    minutes: number;
    price: string;
    // What becomes of it when it is cancelled late.
    late: string;
  }
> = {
  call: {
    name: "call",
    title: "Free call",
    book: "Book a free call",
    minutes: LESSON_MINUTES.call,
    price: "Free",
    late: "your free call is used up",
  },
  trial: {
    name: "trial lesson",
    title: "Trial lesson",
    book: "Book a trial lesson",
    minutes: LESSON_MINUTES.trial,
    price: `$${TRIAL_CENTS / 100} USD`,
    late: "the trial lesson still has to be paid",
  },
};
export const PAYMENT_NOTE = "Ines sends you the payment details. Nothing is paid on this website.";
