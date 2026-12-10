import {
  Accordion,
  Badge,
  BobaMascot,
  buttonClasses,
  Card,
  SectionHeader,
} from "@bubblychinese/ui";
import { createFileRoute } from "@tanstack/solid-router";
import { For } from "solid-js";
import { PricingGrid } from "../components/PricingGrid";
import { YouTubeFacade } from "../components/YouTubeFacade";
import {
  APP_MENTION,
  CLASS_TOPICS,
  FAQS,
  INES_PROFILE,
  PRICING_TIERS,
  SITE_META,
  TESTIMONIALS,
} from "../data/content";
import { getAppUrl, getCalendlyClassUrl, getCalendlyIntroUrl, getCalendlyUrl } from "../lib/env";
import { usePageSeo } from "../lib/seo";
import { useSiteOrigin } from "../lib/site-origin";

export const Route = createFileRoute("/")({
  component: HomePage,
});

function HomePage() {
  const origin = useSiteOrigin();
  const appUrl = getAppUrl();
  const calendlyIntroUrl = getCalendlyIntroUrl();
  const calendlyClassUrl = getCalendlyClassUrl();

  usePageSeo({
    title: `${SITE_META.name} — ${SITE_META.tagline}`,
    description: SITE_META.description,
    path: "/",
    ogImageAlt: "Bubbly Chinese — Learn real-life Mandarin Chinese 1-on-1 with Ines from Taiwan",
    jsonLdKey: "jsonld:home",
    jsonLd: [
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
            url: getCalendlyUrl(tier.id),
          })),
        },
      },
      {
        "@type": "VideoObject",
        name: "Meet Ines — How 1-on-1 Classes Work",
        description:
          "A quick look at Ines's teaching style, Taiwanese Mandarin nuances, and your free 30-minute intro call.",
        thumbnailUrl: `${origin}${SITE_META.introVideoPoster}`,
        embedUrl: `https://www.youtube-nocookie.com/embed/${SITE_META.introVideoId}`,
        url: `https://www.youtube.com/watch?v=${SITE_META.introVideoId}`,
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
      {/* Hero */}
      <section class="bc-container bc-hero">
        <div class="bc-hero__grid">
          <div class="bc-hero__copy">
            <p class="bc-eyebrow">1-on-1 Mandarin Coaching · Live on Zoom</p>
            <h1 class="bc-hero__title">Learn real-life Chinese, fun and fast with Ines.</h1>
            <p class="bc-hero__lead">
              Relaxed 1-on-1 Zoom lessons with a native tutor from Taiwan—tailored to your goals, in
              Traditional or Simplified Chinese.
            </p>

            <div class="bc-hero__actions">
              <a
                id="hero-cta-book"
                href={calendlyIntroUrl}
                target="_blank"
                rel="noopener noreferrer"
                class={buttonClasses({ variant: "coral", size: "lg" })}
              >
                <span>Book Free 30-Min Call</span>
                <span aria-hidden="true">↗</span>
              </a>
              <a
                id="hero-cta-pricing"
                href="#pricing"
                class={buttonClasses({ variant: "secondary", size: "lg" })}
              >
                See Pricing
              </a>
            </div>

            <p class="bc-hero__meta">{INES_PROFILE.experience} · Traditional &amp; Simplified</p>
          </div>

          <div class="bc-hero__visual">
            <div class="bc-panel bc-hero__portrait">
              <picture>
                <source type="image/webp" srcset="/images/ines-portrait.webp" />
                <img
                  src="/images/ines-portrait.jpg"
                  width={547}
                  height={720}
                  fetchpriority="high"
                  decoding="async"
                  alt="Portrait of Ines, Taiwanese Mandarin tutor and founder of Bubbly Chinese"
                  class="bc-hero__portrait-img"
                />
              </picture>
              <div class="bc-hero__portrait-caption">
                <div>
                  <p class="bc-hero__portrait-name">{INES_PROFILE.name}</p>
                  <p class="bc-hero__portrait-sub">Born &amp; raised in {INES_PROFILE.origin}</p>
                </div>
                <BobaMascot mood="waving" size={40} />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Meet Ines */}
      <section
        id="about"
        aria-labelledby="meet-ines-heading"
        class="bc-section bc-section--tinted bc-anchor-section"
      >
        <div class="bc-container">
          <div class="bc-meet__grid">
            <div class="bc-meet__left">
              <SectionHeader
                eyebrow="Meet Ines"
                title={INES_PROFILE.headline}
                description={INES_PROFILE.bio}
                headingId="meet-ines-heading"
              />

              <ul class="bc-meet__points">
                <For each={INES_PROFILE.expectations}>
                  {(item) => (
                    <li class="bc-meet__point">
                      <span class="bc-meet__point-title">{item.title}</span>
                      <span class="bc-meet__point-desc"> — {item.description}</span>
                    </li>
                  )}
                </For>
              </ul>

              <div class="bc-meet__links">
                <a
                  id="home-youtube-link"
                  href={SITE_META.youtubeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  class="bc-inline-link"
                >
                  Watch more on YouTube ↗
                </a>
                <a
                  id="home-instagram-link"
                  href={SITE_META.instagramUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  class="bc-inline-link"
                >
                  Instagram ({SITE_META.instagramHandle}) ↗
                </a>
              </div>
            </div>

            <div class="bc-meet__right">
              <YouTubeFacade
                idPrefix="home-intro-video"
                videoId={SITE_META.introVideoId}
                posterSrc={SITE_META.introVideoPoster}
                posterAlt="Ines smiling in her Bubbly Chinese introduction video"
                title="Meet Ines — How 1-on-1 Classes Work"
                subtitle="A quick look at my teaching style and your free 30-minute intro call."
              />
            </div>
          </div>
        </div>
      </section>

      {/* What We Focus On + Companion App */}
      <section
        id="classes"
        aria-labelledby="classes-heading"
        class="bc-container bc-section bc-anchor-section"
      >
        <SectionHeader
          eyebrow="What We Focus On"
          title="Every lesson is tailored to your goals"
          description="Whether you’re starting from zero or preparing for business meetings, we build a custom 1-on-1 plan around what you actually need."
          headingId="classes-heading"
        />

        <ul class="bc-panel bc-topics">
          <For each={CLASS_TOPICS}>
            {(topic) => (
              <li class="bc-topics__item">
                <div class="bc-topics__head">
                  <h3 class="bc-topics__title">{topic.title}</h3>
                  <Badge tone="cream">{topic.levelSummary}</Badge>
                </div>
                <p class="bc-topics__desc">{topic.summary}</p>
              </li>
            )}
          </For>
        </ul>

        <div class="bc-app-strip">
          <picture class="bc-app-strip__media">
            <source type="image/webp" srcset="/images/taipei-tea-story-480.webp" />
            <img
              src="/images/taipei-tea-story.jpg"
              width={96}
              height={72}
              loading="lazy"
              decoding="async"
              alt="Watercolor illustration of a cozy Taiwanese tea shop from the Bubbly Chinese Academy reading app"
              class="bc-app-strip__thumb"
            />
          </picture>
          <div class="bc-app-strip__copy">
            <p class="bc-app-strip__title">
              <span class="bc-eyebrow">{APP_MENTION.eyebrow}</span>
              <span class="bc-app-strip__sep" aria-hidden="true">
                ·
              </span>
              <span>{APP_MENTION.name}</span>
            </p>
            <p class="bc-app-strip__desc">{APP_MENTION.description}</p>
          </div>
          <a
            id="home-app-link"
            href={appUrl}
            target="_blank"
            rel="noopener noreferrer"
            class={buttonClasses({ variant: "secondary", size: "sm", class: "bc-btn--nowrap" })}
          >
            <span>{APP_MENTION.ctaLabel}</span>
            <span aria-hidden="true">↗</span>
          </a>
        </div>
      </section>

      {/* Simple Pricing */}
      <section
        id="pricing"
        aria-labelledby="pricing-heading"
        class="bc-section bc-section--tinted bc-anchor-section"
      >
        <div class="bc-container">
          <SectionHeader
            eyebrow="Simple Pricing"
            title="Start free, then learn at your own pace"
            description="All lessons are 50-minute 1-on-1 sessions on Zoom with shared notes. No subscriptions."
            align="center"
            headingId="pricing-heading"
          />

          <div class="bc-pricing-wrap">
            <PricingGrid idPrefix="home-pricing" />
          </div>
        </div>
      </section>

      {/* Student Stories */}
      <section aria-labelledby="testimonials-heading" class="bc-container bc-section">
        <SectionHeader
          eyebrow="Student Stories"
          title="Trusted by learners worldwide"
          align="center"
          headingId="testimonials-heading"
        />

        <div class="bc-testimonials__grid">
          <For each={TESTIMONIALS}>
            {(item) => (
              <Card variant="elevated" class="bc-testimonials__card">
                <blockquote class="bc-testimonials__quote">“{item.quote}”</blockquote>
                <div class="bc-testimonials__footer">
                  <div>
                    <p class="bc-testimonials__author">{item.author}</p>
                    <p class="bc-testimonials__role">
                      {item.role} · {item.location}
                    </p>
                  </div>
                  <Badge tone="cream">{item.course}</Badge>
                </div>
              </Card>
            )}
          </For>
        </div>

        <p class="bc-testimonials__more">
          <a
            id="home-linkedin-recommendations"
            href={SITE_META.linkedinRecommendationsUrl}
            target="_blank"
            rel="noopener noreferrer"
            class="bc-inline-link"
          >
            Read more recommendations on LinkedIn ↗
          </a>
        </p>
      </section>

      {/* Quick Answers */}
      <section
        aria-labelledby="faq-heading"
        class="bc-container bc-container--narrow bc-faq-section"
      >
        <SectionHeader
          eyebrow="Quick Answers"
          title="Common questions"
          align="center"
          headingId="faq-heading"
        />
        <div class="bc-faq-wrap">
          <Accordion items={FAQS} />
        </div>
      </section>

      {/* Final Booking CTA */}
      <section
        id="book"
        aria-labelledby="book-heading"
        class="bc-container bc-final-cta bc-anchor-section"
      >
        <div class="bc-final-cta__box">
          <div class="bc-final-cta__inner">
            <div class="bc-final-cta__lead">
              <BobaMascot mood="happy" size={88} />
              <div class="bc-final-cta__copy">
                <p class="bc-eyebrow">Get Started</p>
                <h2 id="book-heading" class="bc-final-cta__title">
                  Ready to start speaking Chinese?
                </h2>
                <p class="bc-final-cta__desc">
                  Pick a time for a relaxed 30-minute free intro call on Zoom—no pressure, no
                  payment required.
                </p>
              </div>
            </div>

            <div class="bc-final-cta__action">
              <a
                id="final-cta-book"
                href={calendlyIntroUrl}
                target="_blank"
                rel="noopener noreferrer"
                class={buttonClasses({ variant: "coral", size: "lg" })}
              >
                <span>Book Free 30-Min Call</span>
                <span aria-hidden="true">↗</span>
              </a>
              <a
                id="final-cta-class"
                href={calendlyClassUrl}
                target="_blank"
                rel="noopener noreferrer"
                class="bc-final-cta__secondary"
              >
                Already had an intro call? Book a 1-on-1 class ↗
              </a>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
