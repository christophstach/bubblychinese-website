import { SectionHeader } from "@bubblychinese/ui";
import { createFileRoute } from "@tanstack/solid-router";
import { For } from "solid-js";
import { BookingCta } from "../components/BookingCta";
import { YouTubeFacade } from "../components/YouTubeFacade";
import { INES_PROFILE, SITE_META } from "../data/content";
import { createBreadcrumbJsonLd, usePageSeo } from "../lib/seo";
import { useSiteOrigin } from "../lib/site-origin";

export const Route = createFileRoute("/about")({
  component: AboutPage,
});

function AboutPage() {
  const origin = useSiteOrigin();

  usePageSeo({
    title: "About Ines",
    description:
      "Meet Ines from Taiwan—your 1-on-1 Mandarin tutor, coach, and friend with 4+ years teaching learners from 15+ countries on Zoom.",
    path: "/about",
    ogImage: "/images/og-about.jpg?v=2",
    ogImageAlt:
      "Meet Ines from Taiwan — 1-on-1 Mandarin tutor, coach, and founder of Bubbly Chinese",
    jsonLdKey: "jsonld:about",
    jsonLd: [
      createBreadcrumbJsonLd(origin, [
        { name: "Home", path: "/" },
        { name: "About Ines", path: "/about" },
      ]),
      {
        "@type": "VideoObject",
        name: "Meet Ines — How 1-on-1 Classes Work",
        description:
          "A quick look at Ines's teaching style, Taiwanese Mandarin nuances, and your free 30-minute intro call.",
        thumbnailUrl: `${origin}${SITE_META.introVideoPoster}`,
        embedUrl: `https://www.youtube-nocookie.com/embed/${SITE_META.introVideoId}`,
        url: `https://www.youtube.com/watch?v=${SITE_META.introVideoId}`,
      },
    ],
  });

  return (
    <div>
      <section class="bc-container bc-about-hero">
        <div class="bc-about-hero__grid">
          <div class="bc-about-hero__copy">
            <p class="bc-eyebrow">Meet Ines</p>
            <h1 class="bc-page-title">{INES_PROFILE.headline}.</h1>
            <p class="bc-page-lead">{INES_PROFILE.bio}</p>
            <p class="bc-about-hero__body">{INES_PROFILE.approach}</p>
            <p class="bc-about-hero__meta">
              {INES_PROFILE.experience} · Born &amp; raised in {INES_PROFILE.origin}
            </p>

            <div class="bc-about-hero__links">
              <a
                id="about-youtube-link"
                href={SITE_META.youtubeUrl}
                target="_blank"
                rel="noopener noreferrer"
                class="bc-inline-link"
              >
                Watch on YouTube ↗
              </a>
              <a
                id="about-instagram-link"
                href={SITE_META.instagramUrl}
                target="_blank"
                rel="noopener noreferrer"
                class="bc-inline-link"
              >
                Instagram ({SITE_META.instagramHandle}) ↗
              </a>
              <a
                id="about-linkedin-link"
                href={SITE_META.linkedinRecommendationsUrl}
                target="_blank"
                rel="noopener noreferrer"
                class="bc-inline-link"
              >
                LinkedIn recommendations ↗
              </a>
            </div>
          </div>

          <div class="bc-about-hero__media">
            <div class="bc-panel bc-about-hero__frame">
              <picture>
                <source type="image/webp" srcset="/images/ines-portrait.webp" />
                <img
                  src="/images/ines-portrait.jpg"
                  width={547}
                  height={720}
                  fetchpriority="high"
                  decoding="async"
                  alt="Portrait of Ines, Taiwanese Mandarin tutor and founder of Bubbly Chinese"
                  class="bc-about-hero__img"
                />
              </picture>
            </div>
          </div>
        </div>
      </section>

      <section aria-labelledby="about-style-heading" class="bc-section bc-section--tinted">
        <div class="bc-container">
          <SectionHeader
            eyebrow="Teaching Style"
            title="What every lesson feels like"
            headingId="about-style-heading"
          />

          <ol class="bc-pillars">
            <For each={INES_PROFILE.expectations}>
              {(item, index) => (
                <li class="bc-pillars__item">
                  <span class="bc-pillars__index" aria-hidden="true">
                    {String(index() + 1).padStart(2, "0")}
                  </span>
                  <h3 class="bc-pillars__title">{item.title}</h3>
                  <p class="bc-pillars__desc">{item.description}</p>
                </li>
              )}
            </For>
          </ol>
        </div>
      </section>

      <section
        aria-labelledby="about-video-heading"
        class="bc-container bc-container--reading bc-section"
      >
        <SectionHeader
          eyebrow="Watch Ines Teach"
          title="A quick look at 1-on-1 classes"
          align="center"
          headingId="about-video-heading"
        />
        <div class="bc-about-video-wrap">
          <YouTubeFacade
            idPrefix="about-intro-video"
            videoId={SITE_META.introVideoId}
            posterSrc={SITE_META.introVideoPoster}
            posterAlt="Ines smiling in her Bubbly Chinese introduction video"
            title="Meet Ines — How 1-on-1 Classes Work"
            subtitle="A quick look at my teaching style and your free 30-minute intro call."
          />
        </div>
      </section>

      <BookingCta
        idPrefix="about-cta"
        title="Come say hi on a free intro call"
        description="Spend 30 relaxed minutes on Zoom with Ines to talk through your goals—no pressure."
      />
    </div>
  );
}
