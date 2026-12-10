import { Badge, type BadgeTone, BobaMascot, buttonClasses, SectionHeader } from "@bubblychinese/ui";
import { createFileRoute, Link } from "@tanstack/solid-router";
import { For } from "solid-js";
import { BookingCta } from "../components/BookingCta";
import { WaveDivider } from "../components/WaveDivider";
import { APP_MENTION, CLASS_TOPICS } from "../data/content";
import { ogClassesUrl, taipeiTeaStory480WebpUrl, taipeiTeaStoryJpgUrl } from "../lib/assets";
import { getAppUrl, getCalendlyIntroUrl } from "../lib/env";
import { createBreadcrumbJsonLd, usePageSeo } from "../lib/seo";
import { useSiteOrigin } from "../lib/site-origin";

export const Route = createFileRoute("/classes")({
  component: ClassesPage,
});

const TOPIC_TONES: readonly BadgeTone[] = ["mango", "coral", "matcha", "caramel", "mango"];

function topicBadgeTone(index: number): BadgeTone {
  return TOPIC_TONES[index % TOPIC_TONES.length] ?? "mango";
}

function ClassesPage() {
  const origin = useSiteOrigin();
  const appUrl = getAppUrl();
  const calendlyIntroUrl = getCalendlyIntroUrl();

  usePageSeo({
    title: "1-on-1 Mandarin Classes",
    description:
      "Tailored 50-minute 1-on-1 Mandarin classes on Zoom with Ines: Survival Chinese, General Mandarin, Decode Hanzi, Business Chinese, and Topical Chinese.",
    path: "/classes",
    ogImage: ogClassesUrl,
    ogImageAlt:
      "Bubbly Chinese 1-on-1 Mandarin classes — Survival Chinese, General Mandarin, Decode Hanzi, Business Chinese, and Topical Chinese",
    jsonLdKey: "jsonld:classes",
    jsonLd: [
      createBreadcrumbJsonLd(origin, [
        { name: "Home", path: "/" },
        { name: "Classes", path: "/classes" },
      ]),
      {
        "@type": "ItemList",
        name: "Bubbly Chinese 1-on-1 Classes",
        itemListElement: CLASS_TOPICS.map((topic, index) => ({
          "@type": "ListItem",
          position: index + 1,
          item: {
            "@type": "Course",
            name: topic.title,
            description: topic.summary,
            url: `${origin}/classes#${topic.id}`,
            provider: {
              "@id": `${origin}/#organization`,
            },
          },
        })),
      },
    ],
  });

  return (
    <div>
      <section class="bc-page-header-wrap bc-page-header-wrap--sunny">
        <div class="bc-container">
          <div class="bc-page-header">
            <p class="bc-eyebrow">1-on-1 Online Classes</p>
            <h1 class="bc-page-title">
              Every lesson is <span class="bc-highlight">tailored to you!</span>
            </h1>
            <p class="bc-page-lead">
              Choose Traditional or Simplified Chinese, learn live on Zoom with shared notes, and
              mix any focus areas as your Mandarin grows.
            </p>
            <div class="bc-page-actions">
              <a
                id="classes-header-book"
                href={calendlyIntroUrl}
                target="_blank"
                rel="noopener noreferrer"
                class={buttonClasses({ variant: "coral", size: "md" })}
              >
                <span>Book Free 30-Min Call</span>
                <span aria-hidden="true">↗</span>
              </a>
              <Link
                id="classes-header-pricing"
                to="/pricing"
                class={buttonClasses({ variant: "secondary", size: "md" })}
              >
                See Pricing
              </Link>
            </div>
          </div>
        </div>
      </section>

      <WaveDivider tone="honey" />
      <section aria-labelledby="classes-topics-heading" class="bc-section bc-section--tinted">
        <div class="bc-container">
          <SectionHeader
            eyebrow="Focus Areas"
            title="Five ways we can work together"
            description="Every 50-minute Zoom lesson adapts to your pace—you can follow one structured track or blend topics week by week."
            headingId="classes-topics-heading"
          />

          <ul class="bc-topics-editorial">
            <For each={CLASS_TOPICS}>
              {(topic, index) => (
                <li id={topic.id} class="bc-topics-editorial__row">
                  <picture class="bc-topics-editorial__thumb">
                    <source type="image/webp" srcset={topic.imageWebp} />
                    <img
                      src={topic.imageJpg}
                      width={640}
                      height={480}
                      loading="lazy"
                      decoding="async"
                      alt={topic.imageAlt}
                      class="bc-topics-editorial__img"
                    />
                  </picture>
                  <div class="bc-topics-editorial__body">
                    <Badge tone={topicBadgeTone(index())}>{topic.levelSummary}</Badge>
                    <h3 class="bc-topics-editorial__title">{topic.title}</h3>
                    <p class="bc-topics-editorial__desc">{topic.summary}</p>
                  </div>
                </li>
              )}
            </For>
          </ul>
        </div>
      </section>
      <WaveDivider tone="honey" flip />

      <section aria-labelledby="classes-app-heading" class="bc-container bc-section">
        <div class="bc-app-strip">
          <picture class="bc-app-strip__media">
            <source type="image/webp" srcset={taipeiTeaStory480WebpUrl} />
            <img
              src={taipeiTeaStoryJpgUrl}
              width={96}
              height={72}
              loading="lazy"
              decoding="async"
              alt="Bright editorial gouache illustration of a sunny coral-and-mango striped Taiwanese bubble tea and story shop with an orange tabby cat, iced boba milk teas, pineapple cakes, and an open storybook"
              class="bc-app-strip__thumb"
            />
          </picture>
          <div class="bc-app-strip__copy">
            <p class="bc-eyebrow">{APP_MENTION.eyebrow}</p>
            <h2 id="classes-app-heading" class="bc-app-strip__name">
              {APP_MENTION.name}
            </h2>
            <p class="bc-app-strip__desc">{APP_MENTION.description}</p>
          </div>
          <BobaMascot mood="studying" size={56} class="bc-mascot--bob bc-app-strip__mascot" />
          <a
            id="classes-app-link"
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

      <BookingCta
        idPrefix="classes-cta"
        title="Not sure where to start?"
        description="Let’s chat! We’ll pick the right focus together on a fun, zero-pressure 30-minute free intro call on Zoom."
      />
    </div>
  );
}
