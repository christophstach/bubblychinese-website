import {
  Accordion,
  Badge,
  BobaMascot,
  buttonClasses,
  Card,
  SectionHeader,
} from "@bubblychinese/ui";
import { createFileRoute, Link } from "@tanstack/solid-router";
import { For } from "solid-js";
import { InteractiveChinesePreview } from "../components/InteractiveChinesePreview";
import { YouTubeFacade } from "../components/YouTubeFacade";
import {
  APP_SHOWCASE,
  CUSTOMIZED_COURSES,
  GENERAL_COURSES,
  HOME_FAQS,
  INES_PROFILE,
  SITE_META,
  TESTIMONIALS,
} from "../data/content";
import { getAppHostname, getAppUrl } from "../lib/env";
import { usePageSeo } from "../lib/seo";
import { useSiteOrigin } from "../lib/site-origin";

export const Route = createFileRoute("/")({
  component: HomePage,
});

function HomePage() {
  const origin = useSiteOrigin();
  const appUrl = getAppUrl();
  const appHostname = getAppHostname();

  usePageSeo({
    title: `${SITE_META.name} — ${SITE_META.tagline}`,
    description: SITE_META.description,
    path: "/",
    ogImageAlt: "Bubbly Chinese — Learn real-life Mandarin Chinese 1-on-1 with Ines from Taiwan",
    jsonLdKey: "jsonld:home",
    jsonLd: [
      {
        "@type": "FAQPage",
        mainEntity: HOME_FAQS.map((faq) => ({
          "@type": "Question",
          name: faq.question,
          acceptedAnswer: {
            "@type": "Answer",
            text: faq.answer,
          },
        })),
      },
      {
        "@type": "VideoObject",
        name: "Meet Ines — How 1-on-1 Mandarin Classes Work",
        description:
          "A warm introduction to Ines's teaching style, Taiwanese Mandarin nuances, and what your first 30-minute consultation feels like.",
        thumbnailUrl: `${origin}${SITE_META.introVideoPoster}`,
        embedUrl: `https://www.youtube-nocookie.com/embed/${SITE_META.introVideoId}`,
        url: `https://www.youtube.com/watch?v=${SITE_META.introVideoId}`,
      },
    ],
  });

  return (
    <div>
      {/* Hero Section */}
      <section class="bc-container bc-hero">
        <div class="bc-hero__grid">
          <div class="bc-hero__copy">
            <p class="bc-eyebrow">1-on-1 Mandarin Coaching · From Taiwan</p>
            <h1 class="bc-hero__title">Learn real-life Chinese, fun and fast with Ines.</h1>
            <p class="bc-hero__lead">
              Move beyond stiff textbook dialogues. Build lasting confidence through warm 1-on-1
              Zoom sessions with a Taiwanese tutor—paired with our calm story-driven reading app.
            </p>

            <div class="bc-hero__actions">
              <Link
                id="hero-cta-book"
                to="/book"
                class={buttonClasses({ variant: "coral", size: "lg" })}
              >
                Book Free 30-Min Call
              </Link>
              <Link
                id="hero-cta-courses"
                to="/courses"
                class={buttonClasses({ variant: "secondary", size: "lg" })}
              >
                Explore Courses
              </Link>
            </div>

            <div class="bc-hero__trust">
              <BobaMascot mood="waving" size={56} />
              <div class="bc-hero__trust-text">
                <p class="bc-hero__trust-title">Traditional &amp; Simplified Chinese</p>
                <p class="bc-hero__trust-sub">{INES_PROFILE.experience}</p>
              </div>
            </div>
          </div>

          <div class="bc-hero__visual">
            <InteractiveChinesePreview />
          </div>
        </div>
      </section>

      {/* Meet Ines */}
      <section aria-labelledby="meet-ines-heading" class="bc-section bc-section--tinted">
        <div class="bc-container">
          <div class="bc-meet__grid">
            <div class="bc-meet__left">
              <SectionHeader
                eyebrow="Meet Your Tutor"
                title={INES_PROFILE.headline}
                description={INES_PROFILE.bio}
                headingId="meet-ines-heading"
              />

              <div class="bc-meet__cta">
                <Link
                  id="home-about-link"
                  to="/about"
                  class={buttonClasses({ variant: "secondary", size: "md" })}
                >
                  Read Ines’s Full Story
                </Link>
              </div>
            </div>

            <div class="bc-meet__right">
              <YouTubeFacade
                idPrefix="home-intro-video"
                videoId={SITE_META.introVideoId}
                posterSrc={SITE_META.introVideoPoster}
                posterAlt="Ines smiling in her Bubbly Chinese introduction video"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Courses Overview */}
      <section aria-labelledby="courses-heading" class="bc-container bc-section">
        <div class="bc-courses-head">
          <SectionHeader
            eyebrow="Curriculum"
            title="Structured courses tailored to how you actually live and work"
            description="Choose a clear foundational track or customize every session around your career, travels, and personal curiosities."
            headingId="courses-heading"
          />
          <Link
            id="home-courses-all-link"
            to="/courses"
            class={buttonClasses({
              variant: "secondary",
              size: "md",
              class: "bc-courses-head__cta",
            })}
          >
            View Full Course Catalog
          </Link>
        </div>

        <div class="bc-courses-group">
          <p class="bc-eyebrow bc-courses-group__eyebrow">General Courses</p>
          <div class="bc-courses-grid--3">
            <For each={GENERAL_COURSES}>
              {(course) => (
                <Card variant="elevated" interactive class="bc-course-card">
                  <div>
                    <div class="bc-course-card__badges">
                      <Badge tone="cream">{course.levelSummary}</Badge>
                    </div>
                    <h3 class="bc-course-card__title">{course.title}</h3>
                    <p class="bc-course-card__subtitle">{course.subtitle}</p>
                  </div>
                  <div class="bc-course-card__footer">
                    <Link
                      id={`home-course-link-${course.id}`}
                      to="/courses"
                      hash={course.id}
                      class="bc-course-card__link"
                    >
                      <span>Course details</span>
                      <span aria-hidden="true">→</span>
                    </Link>
                  </div>
                </Card>
              )}
            </For>
          </div>
        </div>

        <div class="bc-courses-group">
          <p class="bc-eyebrow bc-courses-group__eyebrow">Customized Coaching</p>
          <div class="bc-courses-grid--2">
            <For each={CUSTOMIZED_COURSES}>
              {(course) => (
                <Card variant="default" interactive class="bc-course-card">
                  <div>
                    <div class="bc-course-card__badges">
                      <Badge tone="caramel">Customized 1-on-1</Badge>
                      <Badge tone="cream">{course.levelSummary}</Badge>
                    </div>
                    <h3 class="bc-course-card__title">{course.title}</h3>
                    <p class="bc-course-card__subtitle">{course.subtitle}</p>
                  </div>
                  <div class="bc-course-card__footer">
                    <Link
                      id={`home-course-link-${course.id}`}
                      to="/courses"
                      hash={course.id}
                      class="bc-course-card__link"
                    >
                      <span>Explore custom syllabus</span>
                      <span aria-hidden="true">→</span>
                    </Link>
                  </div>
                </Card>
              )}
            </For>
          </div>
        </div>
      </section>

      {/* Learning App Showcase */}
      <section aria-labelledby="app-showcase-heading" class="bc-section bc-section--tinted">
        <div class="bc-container">
          <div class="bc-showcase__grid">
            <div class="bc-showcase__media">
              <div class="bc-panel bc-story-frame">
                <picture>
                  <source
                    type="image/webp"
                    srcset="/images/taipei-tea-story-480.webp 480w, /images/taipei-tea-story-960.webp 960w"
                    sizes="(min-width: 1024px) 440px, 100vw"
                  />
                  <img
                    src="/images/taipei-tea-story.jpg"
                    width={960}
                    height={720}
                    loading="lazy"
                    decoding="async"
                    alt="Warm watercolor storybook illustration of a Taiwanese old-street tea shop with a cozy cat resting beside glowing lanterns"
                    class="bc-story-frame__img"
                  />
                </picture>
                <div class="bc-story-frame__caption">
                  <div>
                    <p class="bc-story-frame__title">{APP_SHOWCASE.name}</p>
                    <p class="bc-story-frame__sub">
                      Graded Taiwanese stories · Audio · Tap-to-translate
                    </p>
                  </div>
                  <BobaMascot mood="curious" size={54} />
                </div>
              </div>
            </div>

            <div class="bc-showcase__content">
              <SectionHeader
                eyebrow="Companion Reading App"
                title={APP_SHOWCASE.headline}
                description={APP_SHOWCASE.subheadline}
                headingId="app-showcase-heading"
              />

              <dl class="bc-showcase__features">
                <For each={APP_SHOWCASE.features}>
                  {(feature) => (
                    <div class="bc-showcase__feature">
                      <dt class="bc-showcase__feature-title">{feature.title}</dt>
                      <dd class="bc-showcase__feature-desc">{feature.description}</dd>
                    </div>
                  )}
                </For>
              </dl>

              <div class="bc-showcase__actions">
                <a
                  id="home-app-showcase-cta"
                  href={appUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  class={buttonClasses({ variant: "primary", size: "lg" })}
                >
                  <span>{APP_SHOWCASE.ctaLabel}</span>
                  <span aria-hidden="true">↗</span>
                </a>
                <span class="bc-showcase__note">Opens {appHostname} in a new tab</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Testimonials */}
      <section aria-labelledby="testimonials-heading" class="bc-container bc-section">
        <SectionHeader
          eyebrow="Student Stories"
          title="Trusted by founders, designers, and global learners"
          description="From closing client projects in Mandarin to chatting warmly with family at a Taiwanese night market."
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

        <div class="bc-testimonials__more">
          <a
            id="home-linkedin-recommendations"
            href={SITE_META.linkedinRecommendationsUrl}
            target="_blank"
            rel="noopener noreferrer"
            class={buttonClasses({ variant: "secondary", size: "md" })}
          >
            <span>Read More Recommendations on LinkedIn</span>
            <span aria-hidden="true">↗</span>
          </a>
        </div>
      </section>

      {/* Compact Pricing Teaser */}
      <section aria-labelledby="pricing-heading" class="bc-section bc-section--tinted">
        <div class="bc-container">
          <SectionHeader
            eyebrow="Transparent Pricing"
            title="Start free, then learn at your own pace"
            description="Live 50-minute 1-on-1 Zoom classes with shared notes. No subscriptions."
            align="center"
            headingId="pricing-heading"
          />

          <div class="bc-pricing-teaser">
            <div class="bc-pricing-teaser__grid">
              <div class="bc-pricing-teaser__item">
                <p class="bc-pricing-teaser__price">Free</p>
                <h3 class="bc-pricing-teaser__title">30-Min Intro Call</h3>
                <p class="bc-pricing-teaser__desc">
                  Chat about your goals and map out a study plan.
                </p>
              </div>
              <div class="bc-pricing-teaser__item">
                <p class="bc-pricing-teaser__price">$20</p>
                <h3 class="bc-pricing-teaser__title">50-Min Trial Class</h3>
                <p class="bc-pricing-teaser__desc">
                  Try one full 1-on-1 lesson before choosing a package.
                </p>
              </div>
              <div class="bc-pricing-teaser__item">
                <p class="bc-pricing-teaser__price">From $30</p>
                <h3 class="bc-pricing-teaser__title">Lesson Packages</h3>
                <p class="bc-pricing-teaser__desc">
                  6, 10, or 24 classes · PayPal, Wise &amp; bank transfer.
                </p>
              </div>
            </div>

            <div class="bc-pricing-teaser__actions">
              <Link
                id="home-pricing-book"
                to="/book"
                class={buttonClasses({ variant: "coral", size: "md" })}
              >
                Book Free 30-Min Call
              </Link>
              <Link
                id="home-pricing-compare"
                to="/pricing"
                class={buttonClasses({ variant: "secondary", size: "md" })}
              >
                Compare All Packages →
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Quick Answers (General FAQs) */}
      <section aria-labelledby="faq-heading" class="bc-container bc-container--narrow bc-section">
        <SectionHeader
          eyebrow="Quick Answers"
          title="Everything you’d like to know before we start"
          align="center"
          headingId="faq-heading"
        />
        <div class="bc-faq-wrap">
          <Accordion items={HOME_FAQS} defaultOpenId={HOME_FAQS[0]?.id} />
        </div>
        <p class="bc-faq-more">
          Questions about packages, payments, or scheduling?{" "}
          <Link
            id="home-faq-pricing-link"
            to="/pricing"
            hash="pricing-faq-heading"
            class="bc-inline-link"
          >
            See Pricing FAQs →
          </Link>
        </p>
      </section>

      {/* Final CTA */}
      <section class="bc-container bc-final-cta">
        <div class="bc-final-cta__box">
          <div class="bc-final-cta__inner">
            <div class="bc-final-cta__lead">
              <BobaMascot mood="happy" size={104} />
              <div class="bc-final-cta__copy">
                <p class="bc-eyebrow">Ready When You Are</p>
                <h2 class="bc-final-cta__title">Let’s map out your Chinese journey together.</h2>
                <p class="bc-final-cta__desc">
                  Book a relaxed 30-minute free consultation on Zoom—zero pressure, just clear next
                  steps tailored to your goals.
                </p>
              </div>
            </div>

            <div class="bc-final-cta__action">
              <Link
                id="final-cta-book"
                to="/book"
                class={buttonClasses({ variant: "coral", size: "lg" })}
              >
                Book Free Consultation
              </Link>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
