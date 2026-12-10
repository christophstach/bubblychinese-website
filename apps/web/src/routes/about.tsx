import { Badge, type BadgeTone, BobaMascot, type BobaMood, SectionHeader } from "@bubblychinese/ui";
import { createFileRoute } from "@tanstack/solid-router";
import { For } from "solid-js";
import { BookingCta } from "../components/BookingCta";
import { WaveDivider } from "../components/WaveDivider";
import { YouTubeFacade } from "../components/YouTubeFacade";
import { INES_PROFILE, SITE_META, TESTIMONIALS } from "../data/content";
import { inesPortraitJpgUrl, inesPortraitWebpUrl, ogAboutUrl } from "../lib/assets";
import { createBreadcrumbJsonLd, usePageSeo } from "../lib/seo";
import { useSiteOrigin } from "../lib/site-origin";

export const Route = createFileRoute("/about")({
  component: AboutPage,
});

const PILLAR_MOODS: readonly BobaMood[] = ["waving", "studying", "happy"];
const TESTIMONIAL_TONES: readonly BadgeTone[] = ["mango", "coral", "matcha", "caramel"];

function pillarMascotMood(index: number): BobaMood {
  return PILLAR_MOODS[index % PILLAR_MOODS.length] ?? "happy";
}

function testimonialBadgeTone(index: number): BadgeTone {
  return TESTIMONIAL_TONES[index % TESTIMONIAL_TONES.length] ?? "mango";
}

function AboutPage() {
  const origin = useSiteOrigin();

  usePageSeo({
    title: "About Ines",
    description:
      "Meet Ines from Taiwan—your 1-on-1 Mandarin tutor, coach, and friend with 4+ years teaching learners from 15+ countries on Zoom.",
    path: "/about",
    ogImage: ogAboutUrl,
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
      <div class="bc-hero-band">
        <section class="bc-container bc-about-hero">
          <div class="bc-about-hero__grid">
            <div class="bc-about-hero__copy">
              <p class="bc-eyebrow">Meet Ines</p>
              <h1 class="bc-page-title">
                Your tutor, coach, and <span class="bc-highlight">friend from Taiwan!</span>
              </h1>
              <p class="bc-page-lead">{INES_PROFILE.bio}</p>
              <p class="bc-about-hero__body">{INES_PROFILE.approach}</p>

              <ul class="bc-about-hero__meta" aria-label="Teaching credentials">
                <li class="bc-hero__meta-item">{INES_PROFILE.experience}</li>
                <li class="bc-hero__meta-item">Born &amp; raised in {INES_PROFILE.origin}</li>
              </ul>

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
              <span class="bc-bubble bc-bubble--1" aria-hidden="true" />
              <span class="bc-bubble bc-bubble--2" aria-hidden="true" />
              <span class="bc-bubble bc-bubble--3" aria-hidden="true" />

              <div class="bc-panel bc-about-hero__frame">
                <div class="bc-about-hero__frame-media">
                  <picture>
                    <source type="image/webp" srcset={inesPortraitWebpUrl} />
                    <img
                      src={inesPortraitJpgUrl}
                      width={547}
                      height={720}
                      fetchpriority="high"
                      decoding="async"
                      alt="Portrait of Ines, Taiwanese Mandarin tutor and founder of Bubbly Chinese"
                      class="bc-about-hero__img"
                    />
                  </picture>
                  <div class="bc-hero__greeting">
                    <span lang="zh-Hant" class="bc-font-cjk bc-hero__greeting-zh">
                      嗨！我是 Ines
                    </span>
                    <span class="bc-hero__greeting-text">Hi, I’m Ines!</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>
      </div>

      <WaveDivider tone="honey" />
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
                  <div class="bc-pathways__top">
                    <span class="bc-pillars__index" aria-hidden="true">
                      {String(index() + 1).padStart(2, "0")}
                    </span>
                    <BobaMascot mood={pillarMascotMood(index())} size={50} />
                  </div>
                  <h3 class="bc-pillars__title">{item.title}</h3>
                  <p class="bc-pillars__desc">{item.description}</p>
                </li>
              )}
            </For>
          </ol>
        </div>
      </section>
      <WaveDivider tone="honey" flip />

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

      {/* Student Stories */}
      <WaveDivider tone="honey" />
      <section aria-labelledby="testimonials-heading" class="bc-section bc-section--tinted">
        <div class="bc-container">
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
              id="about-linkedin-recommendations"
              href={SITE_META.linkedinRecommendationsUrl}
              target="_blank"
              rel="noopener noreferrer"
              class="bc-inline-link"
            >
              Read more recommendations on LinkedIn ↗
            </a>
          </p>
        </div>
      </section>
      <WaveDivider tone="honey" flip />

      <BookingCta
        idPrefix="about-cta"
        title="Come say hi on a free intro call"
        description="Hop on a friendly 30-minute Zoom chat with Ines—share your goals, try a few phrases, and see how fun Mandarin can be!"
      />
    </div>
  );
}
