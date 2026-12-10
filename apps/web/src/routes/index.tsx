import { buttonClasses } from "@bubblychinese/ui";
import { createFileRoute, Link } from "@tanstack/solid-router";
import { For, Match, Show, Switch } from "solid-js";
import { WaveDivider } from "../components/WaveDivider";
import { HOME_FEATURES, type HomeFeatureItem, SITE_META } from "../data/content";
import {
  heroBobaCupPngUrl,
  heroBobaCupWebpUrl,
  inesHeroModernPngUrl,
  inesHeroModernWebpUrl,
  inesHeroTraditionalPngUrl,
  inesHeroTraditionalWebpUrl,
} from "../lib/assets";
import { getAppUrl, getCalendlyIntroUrl } from "../lib/env";
import { usePageSeo } from "../lib/seo";
import { useSiteOrigin } from "../lib/site-origin";

export const Route = createFileRoute("/")({
  component: HomePage,
});

function FeatureIcon(props: { id: HomeFeatureItem["id"] }) {
  return (
    <Switch>
      <Match when={props.id === "courses"}>
        <svg class="bc-feature-card__svg" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <rect
            x="3"
            y="4.5"
            width="18"
            height="12.5"
            rx="2.2"
            stroke="currentColor"
            stroke-width="1.8"
          />
          <path d="M2 19.5H22" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" />
          <path d="M10.25 8.5L14.75 10.75L10.25 13V8.5Z" fill="currentColor" />
        </svg>
      </Match>
      <Match when={props.id === "reading-app"}>
        <svg class="bc-feature-card__svg" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path
            d="M12 6.5C9.6 4.9 6.6 4.5 3.5 5V18C6.6 17.5 9.6 17.9 12 19.5C14.4 17.9 17.4 17.5 20.5 18V5C17.4 4.5 14.4 4.9 12 6.5Z"
            stroke="currentColor"
            stroke-width="1.8"
            stroke-linejoin="round"
          />
          <path d="M12 6.5V19.5" stroke="currentColor" stroke-width="1.8" />
        </svg>
      </Match>
      <Match when={props.id === "beginner-package"}>
        <svg class="bc-feature-card__svg" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M12 20V11" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" />
          <path
            d="M12 12C12 7.8 8.8 5 4.5 5C4.5 9.2 7.5 12 12 12Z"
            stroke="currentColor"
            stroke-width="1.8"
            stroke-linejoin="round"
          />
          <path
            d="M12 13.5C12 9.5 15.2 6.8 19.5 6.8C19.5 10.8 16.5 13.5 12 13.5Z"
            stroke="currentColor"
            stroke-width="1.8"
            stroke-linejoin="round"
          />
        </svg>
      </Match>
      <Match when={props.id === "resources"}>
        <svg class="bc-feature-card__svg" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path
            d="M12 4L3.5 8.5L12 13L20.5 8.5L12 4Z"
            stroke="currentColor"
            stroke-width="1.8"
            stroke-linejoin="round"
          />
          <path
            d="M3.5 12.5L12 17L20.5 12.5"
            stroke="currentColor"
            stroke-width="1.8"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
          <path
            d="M3.5 16.5L12 21L20.5 16.5"
            stroke="currentColor"
            stroke-width="1.8"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
        </svg>
      </Match>
      <Match when={props.id === "student-login"}>
        <svg class="bc-feature-card__svg" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <circle cx="12" cy="8.5" r="3.75" stroke="currentColor" stroke-width="1.8" />
          <path
            d="M5 19.5C5.9 15.9 8.6 14.2 12 14.2C15.4 14.2 18.1 15.9 19 19.5"
            stroke="currentColor"
            stroke-width="1.8"
            stroke-linecap="round"
          />
        </svg>
      </Match>
    </Switch>
  );
}

function FeatureCardInner(props: { item: HomeFeatureItem }) {
  return (
    <>
      <span
        class={`bc-feature-card__icon-wrap bc-feature-card__icon-wrap--${props.item.tone}`}
        aria-hidden="true"
      >
        <FeatureIcon id={props.item.id} />
      </span>
      <div class="bc-feature-card__copy">
        <div class="bc-feature-card__head">
          <h3 class="bc-feature-card__title">
            {props.item.title}
            <Show when={props.item.externalKind === "app"}>
              <span class="bc-feature-card__ext" aria-hidden="true">
                {"\u00A0"}↗
              </span>
            </Show>
          </h3>
          <Show when={props.item.comingSoon}>
            <span class="bc-feature-card__soon-pill">Soon</span>
          </Show>
        </div>
        <p
          class={
            props.item.subtitleAccent
              ? "bc-feature-card__sub bc-feature-card__sub--accent"
              : "bc-feature-card__sub"
          }
        >
          {props.item.subtitle}
        </p>
      </div>
    </>
  );
}

function HomePage() {
  const origin = useSiteOrigin();
  const appUrl = getAppUrl();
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
    <div class="bc-home">
      {/* Hero */}
      <div class="bc-hero-band bc-hero-band--stage">
        <span class="bc-bubble bc-bubble--stage-1" aria-hidden="true" />
        <span class="bc-bubble bc-bubble--stage-2" aria-hidden="true" />
        <span class="bc-bubble bc-bubble--stage-3" aria-hidden="true" />
        <span class="bc-bubble bc-bubble--stage-4" aria-hidden="true" />

        <section aria-labelledby="home-hero-heading" class="bc-container bc-hero-stage">
          <div class="bc-hero-stage__copy">
            <h1 id="home-hero-heading" class="bc-hero-stage__title">
              Learn Chinese
              <br />
              with a{" "}
              <span class="bc-hero__accent-wrap">
                <em class="bc-hero__accent">Taiwanese</em>
                <svg
                  class="bc-hero__underline"
                  viewBox="0 0 220 14"
                  fill="none"
                  preserveAspectRatio="none"
                  aria-hidden="true"
                >
                  <path
                    d="M3 10.5C64 4.2 145 3.4 217 8.5"
                    stroke="currentColor"
                    stroke-width="5.5"
                    stroke-linecap="round"
                  />
                </svg>
              </span>{" "}
              Touch
            </h1>

            <p class="bc-hero-stage__tagline">
              Traditional Roots{" "}
              <span class="bc-hero-stage__dot" aria-hidden="true">
                •
              </span>{" "}
              Modern Life{" "}
              <span class="bc-hero-stage__dot" aria-hidden="true">
                •
              </span>{" "}
              Real Chinese
            </p>

            <div class="bc-hero-stage__actions">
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
                id="hero-cta-courses"
                to="/courses"
                class={buttonClasses({ variant: "secondary", size: "lg" })}
              >
                Explore Courses
              </Link>
            </div>
          </div>

          <div class="bc-hero-stage__visual">
            <div class="bc-hero__figure bc-hero__figure--left">
              <picture class="bc-hero__picture">
                <source type="image/webp" srcset={inesHeroTraditionalWebpUrl} />
                <img
                  src={inesHeroTraditionalPngUrl}
                  width={560}
                  height={727}
                  fetchpriority="high"
                  decoding="async"
                  alt="Ines wearing a traditional blue-and-white floral qipao smiling warmly toward the right"
                  class="bc-hero__cutout"
                />
              </picture>
              <div class="bc-hero__cup bc-hero__cup--left" aria-hidden="true">
                <picture class="bc-hero__cup-picture">
                  <source type="image/webp" srcset={heroBobaCupWebpUrl} />
                  <img
                    src={heroBobaCupPngUrl}
                    width={153}
                    height={273}
                    fetchpriority="high"
                    decoding="async"
                    alt=""
                    class="bc-hero__cup-img"
                  />
                </picture>
              </div>
            </div>

            <div class="bc-hero__figure bc-hero__figure--right">
              <picture class="bc-hero__picture">
                <source type="image/webp" srcset={inesHeroModernWebpUrl} />
                <img
                  src={inesHeroModernPngUrl}
                  width={560}
                  height={742}
                  fetchpriority="high"
                  decoding="async"
                  alt="Ines wearing a tailored teal blazer smiling warmly toward the left"
                  class="bc-hero__cutout"
                />
              </picture>
              <div class="bc-hero__cup bc-hero__cup--right" aria-hidden="true">
                <picture class="bc-hero__cup-picture">
                  <source type="image/webp" srcset={heroBobaCupWebpUrl} />
                  <img
                    src={heroBobaCupPngUrl}
                    width={153}
                    height={273}
                    fetchpriority="high"
                    decoding="async"
                    alt=""
                    class="bc-hero__cup-img"
                  />
                </picture>
              </div>
            </div>
          </div>
        </section>

        <div class="bc-hero__desk" aria-hidden="true">
          <div class="bc-hero__desk-top" />
          <div class="bc-hero__desk-front" />
        </div>
      </div>

      {/* 5-Item Feature Strip / Mobile Bubbly Bento Grid */}
      <section aria-labelledby="home-features-heading" class="bc-home-features">
        <div class="bc-container">
          <h2 id="home-features-heading" class="sr-only">
            Explore Bubbly Chinese
          </h2>

          <ul class="bc-feature-grid">
            <For each={HOME_FEATURES}>
              {(item) => (
                <li
                  class={
                    item.id === "student-login"
                      ? "bc-feature-grid__item bc-feature-grid__item--wide"
                      : "bc-feature-grid__item"
                  }
                >
                  <Switch
                    fallback={
                      <div
                        id={`home-feature-${item.id}`}
                        class={`bc-feature-card bc-feature-card--soon bc-feature-card--${item.tone}`}
                      >
                        <FeatureCardInner item={item} />
                      </div>
                    }
                  >
                    <Match when={item.to}>
                      {(routePath) => (
                        <Link
                          id={`home-feature-${item.id}`}
                          to={routePath()}
                          class={`bc-feature-card bc-feature-card--interactive bc-feature-card--${item.tone}`}
                        >
                          <FeatureCardInner item={item} />
                        </Link>
                      )}
                    </Match>
                    <Match when={item.externalKind === "app"}>
                      <a
                        id={`home-feature-${item.id}`}
                        href={appUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        class={`bc-feature-card bc-feature-card--interactive bc-feature-card--${item.tone}`}
                      >
                        <FeatureCardInner item={item} />
                      </a>
                    </Match>
                  </Switch>
                </li>
              )}
            </For>
          </ul>
        </div>
      </section>

      <WaveDivider tone="honey" />
    </div>
  );
}
