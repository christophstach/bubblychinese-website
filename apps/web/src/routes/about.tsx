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
      <span lang="zh-Hant" class="font-cjk">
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
    <div class="mx-auto max-w-6xl px-5 py-12 sm:px-6 sm:py-16 lg:px-8 lg:py-20">
      {/* Intro */}
      <section class="grid items-center gap-12 lg:grid-cols-12">
        <div class="lg:col-span-7">
          <p class="editorial-eyebrow">About Your Tutor</p>
          <h1 class="mt-3 font-serif text-4xl font-semibold leading-tight text-ink sm:text-5xl">
            {INES_PROFILE.headline}.
          </h1>
          <p class="mt-5 font-sans text-base leading-relaxed text-ink-secondary sm:text-lg">
            {INES_PROFILE.bio}
          </p>
          <p class="mt-4 font-sans text-base leading-relaxed text-ink-secondary">
            {INES_PROFILE.philosophy}
          </p>

          <div class="mt-7 flex flex-wrap items-center gap-3.5">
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

        <div class="lg:col-span-5">
          <div class="warm-panel overflow-hidden rounded-3xl p-3">
            <img
              src="/images/taipei-tea-story.jpg"
              width={960}
              height={720}
              loading="lazy"
              decoding="async"
              alt="Warm Taiwanese old-street tea shop illustration evoking the cultural warmth behind Bubbly Chinese"
              class="aspect-[4/3] w-full rounded-2xl object-cover"
            />
            <div class="flex items-center justify-between gap-3 px-3 pb-2 pt-3">
              <div>
                <p class="font-serif text-base font-semibold text-ink">
                  Born &amp; raised in Taiwan
                </p>
                <p class="font-sans text-xs text-ink-secondary">{INES_PROFILE.experience}</p>
              </div>
              <BobaMascot mood="waving" size={50} />
            </div>
          </div>
        </div>
      </section>

      {/* What You Can Expect */}
      <section aria-labelledby="expectations-heading" class="mt-20 border-t border-border pt-16">
        <SectionHeader
          eyebrow="Teaching Philosophy"
          title="What you can expect in every lesson"
          headingId="expectations-heading"
        />
        <div class="mt-8 grid gap-6 md:grid-cols-3">
          <For each={INES_PROFILE.expectations}>
            {(item) => (
              <Card variant="elevated">
                <h3 class="font-serif text-xl font-semibold text-ink">{item.title}</h3>
                <p class="mt-2.5 font-sans text-sm leading-relaxed text-ink-secondary">
                  {item.description}
                </p>
              </Card>
            )}
          </For>
        </div>
      </section>

      {/* Intro Video & Fun Facts */}
      <section
        aria-labelledby="fun-facts-heading"
        class="mt-20 grid items-start gap-10 lg:grid-cols-12"
      >
        <div class="lg:col-span-6">
          <YouTubeFacade idPrefix="about-intro-video" />
          <div class="mt-5 flex flex-wrap gap-3">
            <a
              id="about-youtube-channel"
              href={SITE_META.youtubeUrl}
              target="_blank"
              rel="noopener noreferrer"
              class="font-sans text-sm font-semibold text-coral-ink transition-colors hover:text-coral-hover"
            >
              Visit Bubbly Chinese on YouTube ↗
            </a>
          </div>
        </div>

        <div class="warm-panel rounded-3xl p-6 sm:p-8 lg:col-span-6">
          <p class="editorial-eyebrow">Beyond the Classroom</p>
          <h2
            id="fun-facts-heading"
            class="mt-2 font-serif text-2xl font-semibold text-ink sm:text-3xl"
          >
            5 fun facts about Ines
          </h2>
          <ol class="mt-6 space-y-4">
            <For each={INES_PROFILE.funFacts}>
              {(fact, index) => (
                <li class="flex items-start gap-3.5 border-b border-border/70 pb-4 last:border-b-0 last:pb-0">
                  <span class="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-caramel-soft font-serif text-sm font-semibold text-caramel-ink">
                    {index() + 1}
                  </span>
                  <span class="font-sans text-sm leading-relaxed text-ink-secondary sm:text-base">
                    {renderFunFact(fact)}
                  </span>
                </li>
              )}
            </For>
          </ol>
        </div>
      </section>
    </div>
  );
}
