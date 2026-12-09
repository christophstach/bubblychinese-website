import { Accordion, SectionHeader } from "@bubblychinese/ui";
import { createFileRoute } from "@tanstack/solid-router";
import { For } from "solid-js";
import { PricingGrid } from "../components/PricingGrid";
import { BOOKING_STEPS, PRICING_FAQS, PRICING_TIERS } from "../data/content";
import { createBreadcrumbJsonLd, usePageSeo } from "../lib/seo";
import { useSiteOrigin } from "../lib/site-origin";

export const Route = createFileRoute("/pricing")({
  component: PricingPage,
});

function PricingPage() {
  const origin = useSiteOrigin();

  usePageSeo({
    title: "Pricing & Packages",
    description:
      "Simple, transparent pricing for 1-on-1 Mandarin classes with Ines. Start with a free 30-minute consultation or $20 trial class.",
    path: "/pricing",
    ogImage: "/images/og-pricing.jpg?v=2",
    ogImageAlt:
      "Bubbly Chinese transparent pricing — Free 30-minute consultation, $20 trial class, and flexible lesson packages from $30 per class",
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
      {
        "@type": "FAQPage",
        mainEntity: PRICING_FAQS.map((faq) => ({
          "@type": "Question",
          name: faq.question,
          acceptedAnswer: {
            "@type": "Answer",
            text: faq.answer,
          },
        })),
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
        <p class="bc-pricing-note-bar">
          No subscriptions or hidden fees · Pay only after confirming your schedule via{" "}
          <strong>PayPal</strong>, <strong>Wise</strong>, or <strong>Taiwan bank transfer</strong>.
        </p>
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
              </li>
            )}
          </For>
        </ol>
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
          <Accordion items={PRICING_FAQS} defaultOpenId={PRICING_FAQS[0]?.id} />
        </div>
      </section>
    </div>
  );
}
