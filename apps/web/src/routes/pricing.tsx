import { Accordion, Card, SectionHeader } from "@bubblychinese/ui";
import { createFileRoute } from "@tanstack/solid-router";
import { For } from "solid-js";
import { PricingGrid } from "../components/PricingGrid";
import { BOOKING_STEPS, FAQS, PRICING_TIERS, SITE_META } from "../data/content";
import { getSiteOrigin } from "../lib/env";
import { createBreadcrumbJsonLd, usePageSeo } from "../lib/seo";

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
  const origin = getSiteOrigin();

  usePageSeo({
    title: "Pricing & Packages",
    description:
      "Simple, transparent pricing for 1-on-1 Mandarin classes with Ines. Start with a free 30-minute consultation or $20 trial class.",
    path: "/pricing",
    jsonLdKey: "jsonld:pricing",
    jsonLd: [
      createBreadcrumbJsonLd(origin, [
        { name: "Home", path: "/" },
        { name: "Pricing", path: "/pricing" },
      ]),
      {
        "@type": "Service",
        name: "1-on-1 Online Mandarin Coaching",
        serviceType: "Mandarin Chinese Language Tutoring",
        provider: {
          "@id": `${origin}/#organization`,
        },
        hasOfferCatalog: {
          "@type": "OfferCatalog",
          name: "Lesson Packages & Trial Options",
          itemListElement: PRICING_TIERS.map((tier) => ({
            "@type": "Offer",
            name: tier.name,
            description: tier.subtitle ?? tier.features.join(" "),
            price: String(tier.totalUsd ?? tier.priceUsd),
            priceCurrency: "USD",
            url: `${origin}/book?plan=${tier.id}`,
          })),
        },
      },
    ],
  });

  return (
    <div class="bc-container bc-page-shell">
      <header class="bc-page-header bc-page-header--center">
        <p class="bc-eyebrow">Transparent Pricing</p>
        <h1 class="bc-page-title">Simple packages built for steady progress.</h1>
        <p class="bc-page-lead">
          Begin with a complimentary 30-minute consultation or a 50-minute trial lesson—no
          subscriptions, no hidden fees.
        </p>
      </header>

      <section aria-label="Lesson pricing tiers" class="bc-pricing-wrap">
        <PricingGrid idPrefix="pricing-page" />
      </section>

      {/* 3-Step Booking Guide */}
      <section aria-labelledby="booking-steps-heading" class="bc-section--divided">
        <SectionHeader
          eyebrow="How It Works"
          title="Three calm steps from inquiry to your first Zoom class"
          align="center"
          headingId="booking-steps-heading"
        />
        <ol class="bc-steps__grid">
          <For each={BOOKING_STEPS}>
            {(step) => (
              <li class="bc-steps__card bc-steps__card--panel">
                <span class="bc-steps__num">{step.step}</span>
                <h3 class="bc-steps__step-title">{step.title}</h3>
                <p class="bc-steps__step-desc">{step.description}</p>
                <p class="bc-steps__step-detail">{step.detail}</p>
                {step.step === 1 && (
                  <a
                    id="pricing-step1-learning-form"
                    href={SITE_META.learningNeedsFormUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    class="bc-steps__link"
                  >
                    Open Learning Needs Form ↗
                  </a>
                )}
              </li>
            )}
          </For>
        </ol>
      </section>

      {/* Payment Methods */}
      <section aria-labelledby="payment-methods-heading" class="bc-pricing-page__payments">
        <SectionHeader
          eyebrow="Accepted Payments"
          title="Flexible global payment options"
          description="You only pay after we confirm your schedule and package."
          headingId="payment-methods-heading"
        />
        <div class="bc-payments-grid">
          <For each={PAYMENT_METHODS}>
            {(method) => (
              <Card variant="default">
                <h3 class="bc-payments-grid__title">{method.name}</h3>
                <p class="bc-payments-grid__desc">{method.detail}</p>
              </Card>
            )}
          </For>
        </div>
      </section>

      {/* FAQs */}
      <section
        aria-labelledby="pricing-faq-heading"
        class="bc-container--narrow bc-pricing-page__faq"
      >
        <SectionHeader
          eyebrow="Frequently Asked Questions"
          title="Pricing & scheduling answers"
          align="center"
          headingId="pricing-faq-heading"
        />
        <div class="bc-faq-wrap">
          <Accordion items={FAQS} defaultOpenId="payment-methods" />
        </div>
      </section>
    </div>
  );
}
