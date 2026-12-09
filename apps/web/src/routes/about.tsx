import { BobaMascot, buttonClasses, Card, SectionHeader } from "@bubblychinese/ui";
import { createFileRoute, Link } from "@tanstack/solid-router";
import { For } from "solid-js";
import { YouTubeFacade } from "../components/YouTubeFacade";
import { INES_PROFILE, SITE_META } from "../data/content";
import { getSiteOrigin } from "../lib/env";
import { createBreadcrumbJsonLd, usePageSeo } from "../lib/seo";

export const Route = createFileRoute("/about")({
  component: AboutPage,
});

const CJK_FUN_FACT_PHRASE = "仙草奶茶半糖半冰";

function renderFunFact(fact: string) {
  const phraseIndex = fact.indexOf(CJK_FUN_FACT_PHRASE);
  if (phraseIndex === -1) {
    return fact;
  }
  const before = fact.slice(0, phraseIndex);
  const after = fact.slice(phraseIndex + CJK_FUN_FACT_PHRASE.length);
  return (
    <>
      {before}
      <span lang="zh-Hant" class="bc-font-cjk">
        {CJK_FUN_FACT_PHRASE}
      </span>
      {after}
    </>
  );
}

function AboutPage() {
  const origin = getSiteOrigin();

  usePageSeo({
    title: "About Ines",
    description:
      "Meet Ines from Taiwan—your Mandarin tutor, coach, and friend with 4+ years teaching entrepreneurs and global learners from 15+ countries.",
    path: "/about",
    jsonLdKey: "jsonld:about",
    jsonLd: [
      createBreadcrumbJsonLd(origin, [
        { name: "Home", path: "/" },
        { name: "About Ines", path: "/about" },
      ]),
      {
        "@type": "VideoObject",
        name: "Meet Ines — How 1-on-1 Mandarin Classes Work",
        description:
          "A warm introduction to Ines's teaching style, Taiwanese Mandarin nuances, and what your first 30-minute consultation feels like.",
        thumbnailUrl: `${origin}${SITE_META.introVideoPoster}`,
        embedUrl: `https://www.youtube-nocookie.com/embed/${SITE_META.introVideoId}`,
        url: `https://www.youtube.com/watch?v=${SITE_META.introVideoId}`,
      },
      {
        "@type": "VideoObject",
        name: "My Story — How I Became a Chinese Teacher",
        description:
          "Ines shares her journey from Taiwan to teaching entrepreneurs, travelers, and curious learners around the world.",
        thumbnailUrl: `${origin}${SITE_META.storyVideoPoster}`,
        embedUrl: `https://www.youtube-nocookie.com/embed/${SITE_META.storyVideoId}`,
        url: `https://www.youtube.com/watch?v=${SITE_META.storyVideoId}`,
      },
    ],
  });

  return (
    <div class="bc-container bc-page-shell">
      {/* Intro */}
      <section class="bc-about-intro">
        <div class="bc-about-intro__copy">
          <p class="bc-eyebrow">About Your Tutor</p>
          <h1 class="bc-page-title">{INES_PROFILE.headline}.</h1>
          <p class="bc-page-lead">{INES_PROFILE.bio}</p>
          <p class="bc-about-intro__body">{INES_PROFILE.philosophy}</p>

          <div class="bc-about-intro__actions">
            <Link
              id="about-cta-book"
              to="/book"
              class={buttonClasses({ variant: "coral", size: "md" })}
            >
              Book a Free Call with Ines
            </Link>
            <a
              id="about-instagram-link"
              href={SITE_META.instagramUrl}
              target="_blank"
              rel="noopener noreferrer"
              class={buttonClasses({ variant: "secondary", size: "md" })}
            >
              Follow {SITE_META.instagramHandle}
            </a>
          </div>
        </div>

        <div class="bc-about-intro__media">
          <div class="bc-panel bc-story-frame">
            <picture>
              <source type="image/webp" srcset="/images/ines-portrait.webp" />
              <img
                src="/images/ines-portrait.jpg"
                width={547}
                height={720}
                fetchpriority="high"
                decoding="async"
                alt="Portrait of Ines, Taiwanese Mandarin tutor and founder of Bubbly Chinese"
                class="bc-story-frame__img bc-story-frame__img--portrait"
              />
            </picture>
            <div class="bc-story-frame__caption">
              <div>
                <p class="bc-story-frame__title">Born &amp; raised in Taiwan</p>
                <p class="bc-story-frame__sub">{INES_PROFILE.experience}</p>
              </div>
              <BobaMascot mood="waving" size={50} />
            </div>
          </div>
        </div>
      </section>

      {/* What You Can Expect */}
      <section aria-labelledby="expectations-heading" class="bc-section--divided">
        <SectionHeader
          eyebrow="Teaching Philosophy"
          title="What you can expect in every lesson"
          headingId="expectations-heading"
        />
        <div class="bc-expectations-grid">
          <For each={INES_PROFILE.expectations}>
            {(item) => (
              <Card variant="elevated">
                <h3 class="bc-expectation__title">{item.title}</h3>
                <p class="bc-expectation__desc">{item.description}</p>
              </Card>
            )}
          </For>
        </div>
      </section>

      {/* Intro Video & Fun Facts */}
      <section aria-labelledby="fun-facts-heading" class="bc-funfacts-grid">
        <div class="bc-funfacts-grid__video">
          <h2 class="sr-only">Introduction &amp; Story Videos</h2>
          <div class="bc-stack">
            <YouTubeFacade
              idPrefix="about-intro-video"
              videoId={SITE_META.introVideoId}
              posterSrc={SITE_META.introVideoPoster}
              posterAlt="Ines smiling in her Bubbly Chinese introduction video"
            />
            <YouTubeFacade
              idPrefix="about-story-video"
              videoId={SITE_META.storyVideoId}
              posterSrc={SITE_META.storyVideoPoster}
              posterAlt="Portrait of Ines in her My Story YouTube video"
              title="My Story — How I Became a Chinese Teacher"
              subtitle="Ines shares her journey from Taiwan to teaching entrepreneurs, travelers, and curious learners around the world."
              duration="My Story · YouTube"
            />
          </div>
          <div class="bc-funfacts-grid__yt-wrap">
            <a
              id="about-youtube-channel"
              href={SITE_META.youtubeUrl}
              target="_blank"
              rel="noopener noreferrer"
              class="bc-funfacts-grid__yt-link"
            >
              Visit Bubbly Chinese on YouTube ↗
            </a>
          </div>
        </div>

        <div class="bc-panel bc-funfacts-card bc-funfacts-grid__card">
          <p class="bc-eyebrow">Beyond the Classroom</p>
          <h2 id="fun-facts-heading" class="bc-funfacts-card__title">
            5 fun facts about Ines
          </h2>
          <ol class="bc-funfacts-card__list">
            <For each={INES_PROFILE.funFacts}>
              {(fact, index) => (
                <li class="bc-funfacts-card__item">
                  <span class="bc-funfacts-card__num">{index() + 1}</span>
                  <span class="bc-funfacts-card__text">{renderFunFact(fact)}</span>
                </li>
              )}
            </For>
          </ol>
        </div>
      </section>
    </div>
  );
}
