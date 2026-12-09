import { Accordion, Card, SectionHeader } from "@bubbly/ui";
import { createFileRoute } from "@tanstack/solid-router";
import { For } from "solid-js";
import { PricingGrid } from "../components/PricingGrid";
import { BOOKING_STEPS, FAQS } from "../data/content";
import { usePageSeo } from "../lib/seo";

export const Route = createFileRoute("/pricing")({
  component: PricingPage,
});

const PAYMENT_METHODS = [
  {
    name: "PayPal",
    detail: "Fast international checkout with major cards or PayPal balance.",
  },
  {
    name: "Wise",
    detail: "Low-fee multi-currency bank transfer for students worldwide.",
  },
  {
    name: "Taiwan Bank Transfer",
    detail: "Direct local NTD transfer for students living or staying in Taiwan.",
  },
] as const;

function PricingPage() {
  usePageSeo({
    title: "Pricing & Packages",
    description:
      "Simple, transparent pricing for 1-on-1 Mandarin classes with Ines. Start with a free 30-minute consultation or $20 trial class.",
    path: "/pricing",
    jsonLdKey: "jsonld:pricing-faq",
    jsonLd: {
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: FAQS.map((faq) => ({
        "@type": "Question",
        name: faq.question,
        acceptedAnswer: {
          "@type": "Answer",
          text: faq.answer,
        },
      })),
    },
  });

  return (
    <div class="mx-auto max-w-6xl px-5 py-12 sm:px-6 sm:py-16 lg:px-8 lg:py-20">
      <header class="mx-auto max-w-3xl text-center">
        <p class="editorial-eyebrow">Transparent Pricing</p>
        <h1 class="mt-3 font-serif text-4xl font-semibold leading-tight text-ink sm:text-5xl">
          Simple packages built for steady progress.
        </h1>
        <p class="mt-4 font-sans text-base leading-relaxed text-ink-secondary sm:text-lg">
          Begin with a complimentary 30-minute consultation or a 50-minute trial lesson—no
          subscriptions, no hidden fees.
        </p>
      </header>

      <section aria-label="Lesson pricing tiers" class="mt-12">
        <PricingGrid idPrefix="pricing-page" />
      </section>

      {/* 3-Step Booking Guide */}
      <section aria-labelledby="booking-steps-heading" class="mt-20 border-t border-border pt-16">
        <SectionHeader
          eyebrow="How It Works"
          title="Three calm steps from inquiry to your first Zoom class"
          align="center"
          headingId="booking-steps-heading"
        />
        <ol class="mt-10 grid gap-6 md:grid-cols-3">
          <For each={BOOKING_STEPS}>
            {(step) => (
              <li class="warm-panel rounded-3xl p-6">
                <span class="inline-flex h-9 w-9 items-center justify-center rounded-full bg-caramel-soft font-serif text-base font-semibold text-caramel-ink">
                  {step.step}
                </span>
                <h3 class="mt-4 font-serif text-xl font-semibold text-ink">{step.title}</h3>
                <p class="mt-2 font-sans text-sm leading-relaxed text-ink-secondary">
                  {step.description}
                </p>
                <p class="mt-2 font-sans text-xs font-medium text-ink-muted">{step.detail}</p>
              </li>
            )}
          </For>
        </ol>
      </section>

      {/* Payment Methods */}
      <section aria-labelledby="payment-methods-heading" class="mt-20">
        <SectionHeader
          eyebrow="Accepted Payments"
          title="Flexible global payment options"
          description="You only pay after we confirm your schedule and package."
          headingId="payment-methods-heading"
        />
        <div class="mt-8 grid gap-6 md:grid-cols-3">
          <For each={PAYMENT_METHODS}>
            {(method) => (
              <Card variant="default">
                <h3 class="font-serif text-xl font-semibold text-ink">{method.name}</h3>
                <p class="mt-2 font-sans text-sm leading-relaxed text-ink-secondary">
                  {method.detail}
                </p>
              </Card>
            )}
          </For>
        </div>
      </section>

      {/* FAQs */}
      <section aria-labelledby="pricing-faq-heading" class="mx-auto mt-20 max-w-3xl">
        <SectionHeader
          eyebrow="Frequently Asked Questions"
          title="Pricing & scheduling answers"
          align="center"
          headingId="pricing-faq-heading"
        />
        <div class="mt-10">
          <Accordion items={FAQS} defaultOpenId="payment-methods" />
        </div>
      </section>
    </div>
  );
}
