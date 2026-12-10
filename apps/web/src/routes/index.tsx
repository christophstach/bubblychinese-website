import { BobaMascot, buttonClasses, SectionHeader } from "@bubblychinese/ui";
import { createFileRoute, Link } from "@tanstack/solid-router";
import { For } from "solid-js";
import { BookingCta } from "../components/BookingCta";
import { HOME_PATHWAYS, INES_PROFILE, SITE_META, TESTIMONIALS } from "../data/content";
import { getCalendlyIntroUrl } from "../lib/env";
import { usePageSeo } from "../lib/seo";
import { useSiteOrigin } from "../lib/site-origin";

export const Route = createFileRoute("/")({
  component: HomePage,
});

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
              <Link
                id="hero-cta-classes"
                to="/classes"
                class={buttonClasses({ variant: "secondary", size: "lg" })}
              >
                Explore Classes
              </Link>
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
                <BobaMascot mood="waving" size={36} />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Explore */}
      <section aria-labelledby="home-overview-heading" class="bc-section bc-section--tinted">
        <div class="bc-container">
          <SectionHeader
            eyebrow="How It Works"
            title="Personal coaching, kept refreshingly simple"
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
              <article class="bc-testimonials__card">
                <blockquote class="bc-testimonials__quote">“{item.quote}”</blockquote>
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
                    <p class="bc-testimonials__meta">
                      {item.role} · {item.detail}
                    </p>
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
