// Free of Effect, so browser code can import these without loading it.
export interface Offer {
  readonly id: "pack-6" | "pack-10" | "pack-24";
  readonly lessons: number;
  readonly weeks: number;
  readonly lessonCents: number;
}

// The only place for package prices. The website shows them and the API charges them.
export const OFFERS: readonly Offer[] = [
  { id: "pack-6", lessons: 6, weeks: 6, lessonCents: 4500 },
  { id: "pack-10", lessons: 10, weeks: 10, lessonCents: 4000 },
  { id: "pack-24", lessons: 24, weeks: 16, lessonCents: 3500 },
];
export const findOffer = (id: string): Offer | undefined => OFFERS.find((offer) => offer.id === id);
export const totalCents = (offer: Offer): number => offer.lessons * offer.lessonCents;

// One trial lesson.
export const TRIAL_CENTS = 2000;

export const PAYMENT_METHODS = ["wise", "paypal", "bank"] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];
export const METHOD_NAMES: Record<PaymentMethod, string> = {
  wise: "Wise",
  paypal: "PayPal",
  bank: "Taiwanese bank transfer",
};
