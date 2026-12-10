import { Badge, type BadgeTone, BobaMascot, buttonClasses, SectionHeader } from "@bubblychinese/ui";
import { createFileRoute, Link } from "@tanstack/solid-router";
import { For } from "solid-js";
import { BookingCta } from "../components/BookingCta";
import { WaveDivider } from "../components/WaveDivider";
import { HOME_PATHWAYS, INES_PROFILE, SITE_META, TESTIMONIALS } from "../data/content";
import { getCalendlyIntroUrl } from "../lib/env";
import { usePageSeo } from "../lib/seo";
import { useSiteOrigin } from "../lib/site-origin";

export const Route = createFileRoute("/")({
  component: HomePage,
});

const TESTIMONIAL_TONES: readonly BadgeTone[] = ["mango", "coral", "matcha", "caramel"];

function testimonialBadgeTone(index: number): BadgeTone {
  return TESTIMONIAL_TONES[index % TESTIMONIAL_TONES.length] ?? "mango";
}

function HomePage() {
  const origin = useSiteOrigin();
  const calendlyIntroUrl = getCalendlyIntroUrl();

  usePageSeo({
    title: `${SITE_META.name} — ${SITE_META.tagline}`,
    description: SITE_META.description,
    path: "/",
    ogImageAlt: "Bubbly Chinese — Learn real-life Mandarin Chinese 1-on-1 with Ines from Taiwan",
    jsonLdKey: "jsonld:home",
    jsonLd: {
      "@type": "Service",
      name: "1-on-1 Online Mandarin Coaching",
      serviceType: "Mandarin Chinese Language Tutoring",
      url: `${origin}/pricing`,
      provider: {
        "@id": `${origin}/#organization`,
      },
    },
  });

  return (
    <div>
      {/* Hero */}
      <div class="bc-hero-band">
        <section class="bc-container bc-hero">
          <div class="bc-hero__grid">
            <div class="bc-hero__copy">
              <p class="bc-eyebrow">1-on-1 Mandarin Coaching · Live on Zoom</p>
              <h1 class="bc-hero__title">
                Learn real-life Chinese, <span class="bc-highlight">fun and fast</span> with Ines!
              </h1>
              <p class="bc-hero__lead">
                Upbeat, joyful 1-on-1 Zoom lessons with a native tutor from Taiwan—full of laughs,
                real-life Mandarin, and zero textbook boredom.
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
                <Link
                  id="hero-cta-classes"
                  to="/classes"
                  class={buttonClasses({ variant: "secondary", size: "lg" })}
                >
                  Explore Classes
                </Link>
              </div>

              <ul class="bc-hero__meta-list" aria-label="Coaching highlights">
                <li class="bc-hero__meta-item">4+ years teaching</li>
                <li class="bc-hero__meta-item">Students from 15+ countries</li>
                <li class="bc-hero__meta-item">Traditional &amp; Simplified</li>
              </ul>
            </div>

            <div class="bc-hero__visual">
              <span class="bc-bubble bc-bubble--1" aria-hidden="true" />
              <span class="bc-bubble bc-bubble--2" aria-hidden="true" />
              <span class="bc-bubble bc-bubble--3" aria-hidden="true" />

              <div class="bc-panel bc-hero__portrait">
                <div class="bc-hero__portrait-media">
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
                  <div class="bc-hero__greeting">
                    <span lang="zh-Hant" class="bc-font-cjk bc-hero__greeting-zh">
                      你好！
                    </span>
                    <span class="bc-hero__greeting-text">Nǐ hǎo! Let’s chat!</span>
                  </div>
                </div>
                <div class="bc-hero__portrait-caption">
                  <div>
                    <p class="bc-hero__portrait-name">{INES_PROFILE.name}</p>
                    <p class="bc-hero__portrait-sub">Born &amp; raised in {INES_PROFILE.origin}</p>
                  </div>
                  <BobaMascot mood="waving" size={48} class="bc-mascot--bob" />
                </div>
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* Explore */}
      <WaveDivider tone="honey" />
      <section aria-labelledby="home-overview-heading" class="bc-section bc-section--tinted">
        <div class="bc-container">
          <SectionHeader
            eyebrow="How It Works"
            title="How we make Mandarin click (and actually fun!)"
            headingId="home-overview-heading"
          />

          <ol class="bc-pathways">
            <For each={HOME_PATHWAYS}>
              {(item) => (
                <li class="bc-pathways__item">
                  <span class="bc-pathways__index" aria-hidden="true">
                    {item.step}
                  </span>
                  <h3 class="bc-pathways__title">{item.title}</h3>
                  <p class="bc-pathways__desc">{item.description}</p>
                  <Link id={`home-pathway-${item.id}`} to={item.to} class="bc-pathways__link">
                    <span>{item.ctaLabel}</span>
                    <span class="bc-pathways__arrow" aria-hidden="true">
                      →
                    </span>
                  </Link>
                </li>
              )}
            </For>
          </ol>
        </div>
      </section>
      <WaveDivider tone="honey" flip />

      {/* Student Stories */}
      <section aria-labelledby="testimonials-heading" class="bc-container bc-section">
        <SectionHeader
          eyebrow="Student Stories"
          title="Happy learners around the world"
          align="center"
          headingId="testimonials-heading"
        />

        <div class="bc-testimonials__grid">
          <For each={TESTIMONIALS}>
            {(item, index) => (
              <article class="bc-testimonials__card">
                <div>
                  <div class="bc-testimonials__header">
                    <span class="bc-testimonials__quote-mark" aria-hidden="true">
                      “
                    </span>
                    <Badge tone={testimonialBadgeTone(index())}>{item.detail}</Badge>
                  </div>
                  <blockquote class="bc-testimonials__quote">“{item.quote}”</blockquote>
                </div>
                <div class="bc-testimonials__footer">
                  <picture class="bc-testimonials__avatar-wrap">
                    <source type="image/webp" srcset={item.avatarWebp} />
                    <img
                      src={item.avatarJpg}
                      width={52}
                      height={52}
                      loading="lazy"
                      decoding="async"
                      alt={item.avatarAlt}
                      class="bc-testimonials__avatar"
                    />
                  </picture>
                  <div class="bc-testimonials__identity">
                    <p class="bc-testimonials__author">{item.author}</p>
                    <p class="bc-testimonials__meta">{item.role}</p>
                  </div>
                </div>
              </article>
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

      <BookingCta idPrefix="home-cta" />
    </div>
  );
}
