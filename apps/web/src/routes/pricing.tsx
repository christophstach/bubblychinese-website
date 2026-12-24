import { findOffer, TRIAL_CENTS } from "@bubblychinese/contracts/offers";
import { Accordion, SectionHeader } from "@bubblychinese/ui";
import { createFileRoute } from "@tanstack/solid-router";
import { BookingCta } from "../components/BookingCta";
import { PricingGrid } from "../components/PricingGrid";
import { WaveDivider } from "../components/WaveDivider";
import { FAQS, PRICING_TIERS } from "../data/content";
import { ogPricingUrl } from "../lib/assets";
import { createBreadcrumbJsonLd, usePageSeo } from "../lib/seo";
import { useSiteOrigin } from "../lib/site-origin";

export const Route = createFileRoute("/pricing")({
  component: PricingPage,
});

function PricingPage() {
  const origin = useSiteOrigin();

  usePageSeo({
    title: "Pricing & Packages",
    description: `Simple, transparent pricing for 1-on-1 Mandarin classes on Zoom with Ines. Start with a free 30-minute intro call or $${TRIAL_CENTS / 100} trial class.`,
    path: "/pricing",
    ogImage: ogPricingUrl,
    ogImageAlt: `Bubbly Chinese transparent pricing — Free 30-minute intro call, $${TRIAL_CENTS / 100} trial class, and flexible lesson packages from $35 per class`,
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
            description:
              tier.summary ??
              `1-on-1 online Mandarin lesson package (${tier.validity ?? "flexible scheduling"}).`,
            price: String(tier.totalUsd ?? tier.priceUsd),
            priceCurrency: "USD",
            url: findOffer(tier.id)
              ? `${origin}/buy/${tier.id}`
              : `${origin}/book/${tier.id === "trial" ? "trial" : "call"}`,
          })),
        },
      },
      {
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
    ],
  });

  return (
    <div>
      <section class="bc-page-header-wrap bc-page-header-wrap--sunny">
        <div class="bc-container">
          <div class="bc-page-header bc-page-header--center">
            <p class="bc-eyebrow">Simple Pricing</p>
            <h1 class="bc-page-title">
              Start free, then learn <span class="bc-highlight">at your own pace!</span>
            </h1>
            <p class="bc-page-lead">
              All lessons are 50-minute 1-on-1 sessions on Zoom with shared notes. Prices are in USD
              with no hidden fees.
            </p>
          </div>
        </div>
      </section>

      <section aria-label="Lesson pricing options" class="bc-container bc-pricing-section">
        <PricingGrid idPrefix="pricing-page" />
      </section>

      <WaveDivider />
      <section aria-labelledby="pricing-faq-heading" class="bc-section bc-section--tinted">
        <div class="bc-container bc-container--narrow">
          <SectionHeader
            eyebrow="Common Questions"
            title="Good to know before you book"
            align="center"
            headingId="pricing-faq-heading"
          />
          <div class="bc-faq-wrap">
            <Accordion items={FAQS} />
          </div>
        </div>
      </section>
      <WaveDivider flip />

      <BookingCta
        idPrefix="pricing-cta"
        title="Start with a free 30-minute intro call"
        description="Say hi, share your goals, and pick a pace that fits your week—zero pressure, zero payment required!"
      />
    </div>
  );
}
