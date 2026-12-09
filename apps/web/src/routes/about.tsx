import { BobaMascot, buttonClasses, Card, SectionHeader } from "@bubbly/ui";
import { createFileRoute, Link } from "@tanstack/solid-router";
import { For } from "solid-js";
import { YouTubeFacade } from "../components/YouTubeFacade";
import { INES_PROFILE, SITE_META } from "../data/content";
import { usePageSeo } from "../lib/seo";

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
  usePageSeo({
    title: "About Ines",
    description:
      "Meet Ines from Taiwan—your Mandarin tutor, coach, and friend with 4+ years teaching entrepreneurs and global learners from 15+ countries.",
    path: "/about",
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
            <img
              src="/images/taipei-tea-story.jpg"
              width={960}
              height={720}
              loading="lazy"
              decoding="async"
              alt="Warm Taiwanese old-street tea shop illustration evoking the cultural warmth behind Bubbly Chinese"
              class="bc-story-frame__img"
            />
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
          <div class="bc-stack">
            <YouTubeFacade idPrefix="about-intro-video" videoId={SITE_META.introVideoId} />
            <YouTubeFacade
              idPrefix="about-story-video"
              videoId={SITE_META.storyVideoId}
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
