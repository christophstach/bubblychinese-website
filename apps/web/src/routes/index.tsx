import { Accordion, Badge, BobaMascot, buttonClasses, Card, SectionHeader } from "@bubbly/ui";
import { createFileRoute, Link } from "@tanstack/solid-router";
import { For } from "solid-js";
import { InteractiveChinesePreview } from "../components/InteractiveChinesePreview";
import { PricingGrid } from "../components/PricingGrid";
import { YouTubeFacade } from "../components/YouTubeFacade";
import {
  APP_SHOWCASE,
  BOOKING_STEPS,
  CUSTOMIZED_COURSES,
  FAQS,
  GENERAL_COURSES,
  INES_PROFILE,
  SITE_META,
  TESTIMONIALS,
} from "../data/content";
import { getAppUrl } from "../lib/env";
import { usePageSeo } from "../lib/seo";

export const Route = createFileRoute("/")({
  component: HomePage,
});

function HomePage() {
  const appUrl = getAppUrl();

  usePageSeo({
    title: `${SITE_META.name} — ${SITE_META.tagline}`,
    description: SITE_META.description,
    path: "/",
    jsonLdKey: "jsonld:home-faq",
    jsonLd: {
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: FAQS.map((faq) => ({
        "@type": "Question",
        name: faq.question,
        acceptedAnswer: {
          "@type": "Answer",
          text: faq.answer,
        },
      })),
    },
  });

  return (
    <div>
      {/* Hero Section */}
      <section class="mx-auto max-w-6xl px-5 pb-16 pt-12 sm:px-6 sm:pt-16 lg:px-8 lg:pb-24 lg:pt-20">
        <div class="grid items-center gap-12 lg:grid-cols-12 lg:gap-10">
          <div class="lg:col-span-6">
            <p class="editorial-eyebrow">1-on-1 Mandarin Coaching · From Taiwan</p>
            <h1 class="mt-4 font-serif text-4xl font-semibold leading-[1.1] text-ink sm:text-5xl lg:text-[3.35rem]">
              Learn real-life Chinese, fun and fast with Ines.
            </h1>
            <p class="mt-5 max-w-xl font-sans text-base leading-relaxed text-ink-secondary sm:text-lg">
              Move beyond stiff textbook dialogues. Build lasting confidence through warm 1-on-1
              Zoom sessions with a Taiwanese tutor—paired with our calm story-driven reading app.
            </p>

            <div class="mt-8 flex flex-wrap items-center gap-3.5">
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

            <div class="mt-8 flex items-center gap-4 border-t border-border/80 pt-6">
              <BobaMascot mood="waving" size={56} label="Waving Bubbly Chinese boba tea mascot" />
              <div class="font-sans text-sm text-ink-secondary">
                <p class="font-semibold text-ink">Traditional &amp; Simplified Chinese</p>
                <p class="mt-0.5">{INES_PROFILE.experience}</p>
              </div>
            </div>
          </div>

          <div class="lg:col-span-6">
            <InteractiveChinesePreview />
          </div>
        </div>
      </section>

      {/* Meet Ines & Student Milestones */}
      <section
        aria-labelledby="meet-ines-heading"
        class="border-y border-border bg-surface/75 py-16 sm:py-20 lg:py-24"
      >
        <div class="mx-auto max-w-6xl px-5 sm:px-6 lg:px-8">
          <div class="grid items-start gap-12 lg:grid-cols-12">
            <div class="lg:col-span-6">
              <SectionHeader
                eyebrow="Meet Your Tutor"
                title={INES_PROFILE.headline}
                description={INES_PROFILE.bio}
                headingId="meet-ines-heading"
              />
              <p class="mt-4 max-w-xl font-sans text-base leading-relaxed text-ink-secondary">
                {INES_PROFILE.philosophy}
              </p>

              <div class="mt-8 border-t border-border pt-7">
                <p class="editorial-eyebrow">Real Student Milestones</p>
                <ol class="mt-4 divide-y divide-border/80">
                  <For each={INES_PROFILE.milestones}>
                    {(milestone) => (
                      <li class="py-4 first:pt-0 last:pb-0">
                        <div class="flex flex-wrap items-baseline justify-between gap-2">
                          <span class="font-serif text-lg font-semibold text-ink">
                            {milestone.label}
                          </span>
                          <span class="font-sans text-xs font-semibold uppercase tracking-[0.12em] text-caramel-dark">
                            {milestone.timeframe}
                          </span>
                        </div>
                        <p class="mt-1.5 font-sans text-sm leading-relaxed text-ink-secondary">
                          {milestone.achievement}
                        </p>
                      </li>
                    )}
                  </For>
                </ol>
              </div>

              <div class="mt-7">
                <Link
                  id="home-about-link"
                  to="/about"
                  class={buttonClasses({ variant: "secondary", size: "md" })}
                >
                  Read Ines’s Full Story
                </Link>
              </div>
            </div>

            <div class="lg:col-span-6">
              <YouTubeFacade idPrefix="home-intro-video" />
              <div class="mt-6 grid gap-4 sm:grid-cols-3">
                <For each={INES_PROFILE.expectations}>
                  {(item) => (
                    <div class="rounded-2xl border border-border bg-cream/80 p-4">
                      <h3 class="font-serif text-base font-semibold text-ink">{item.title}</h3>
                      <p class="mt-1.5 font-sans text-xs leading-relaxed text-ink-secondary">
                        {item.description}
                      </p>
                    </div>
                  )}
                </For>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Courses Overview */}
      <section
        aria-labelledby="courses-heading"
        class="mx-auto max-w-6xl px-5 py-16 sm:px-6 sm:py-20 lg:px-8 lg:py-24"
      >
        <div class="flex flex-col justify-between gap-6 md:flex-row md:items-end">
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
              class: "self-start md:self-auto",
            })}
          >
            View Full Course Catalog
          </Link>
        </div>

        <div class="mt-10">
          <p class="editorial-eyebrow mb-4">General Courses</p>
          <div class="grid gap-6 md:grid-cols-3">
            <For each={GENERAL_COURSES}>
              {(course) => (
                <Card variant="elevated" interactive class="flex h-full flex-col justify-between">
                  <div>
                    <div class="flex flex-wrap gap-1.5">
                      <For each={course.levels}>
                        {(level) => <Badge tone="cream">{level}</Badge>}
                      </For>
                    </div>
                    <h3 class="mt-4 font-serif text-2xl font-semibold text-ink">{course.title}</h3>
                    <p class="mt-1.5 font-sans text-sm font-medium text-caramel-ink">
                      {course.subtitle}
                    </p>
                    <p class="mt-3 font-sans text-sm leading-relaxed text-ink-secondary">
                      {course.description}
                    </p>
                  </div>
                  <div class="mt-6 border-t border-border/80 pt-4">
                    <Link
                      id={`home-course-link-${course.id}`}
                      to="/courses"
                      hash={course.id}
                      class="inline-flex items-center gap-1.5 font-sans text-sm font-semibold text-coral-ink transition-colors hover:text-coral-hover"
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

        <div class="mt-10">
          <p class="editorial-eyebrow mb-4">Customized Coaching</p>
          <div class="grid gap-6 md:grid-cols-2">
            <For each={CUSTOMIZED_COURSES}>
              {(course) => (
                <Card variant="default" interactive class="flex h-full flex-col justify-between">
                  <div>
                    <div class="flex flex-wrap gap-1.5">
                      <Badge tone="caramel">Customized 1-on-1</Badge>
                      <For each={course.levels}>
                        {(level) => <Badge tone="cream">{level}</Badge>}
                      </For>
                    </div>
                    <h3 class="mt-4 font-serif text-2xl font-semibold text-ink">{course.title}</h3>
                    <p class="mt-1.5 font-sans text-sm font-medium text-caramel-ink">
                      {course.subtitle}
                    </p>
                    <p class="mt-3 font-sans text-sm leading-relaxed text-ink-secondary">
                      {course.description}
                    </p>
                  </div>
                  <div class="mt-6 border-t border-border/80 pt-4">
                    <Link
                      id={`home-course-link-${course.id}`}
                      to="/courses"
                      hash={course.id}
                      class="inline-flex items-center gap-1.5 font-sans text-sm font-semibold text-coral-ink transition-colors hover:text-coral-hover"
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
      <section
        aria-labelledby="app-showcase-heading"
        class="border-y border-border bg-surface/80 py-16 sm:py-20 lg:py-24"
      >
        <div class="mx-auto max-w-6xl px-5 sm:px-6 lg:px-8">
          <div class="grid items-center gap-12 lg:grid-cols-12">
            <div class="lg:col-span-5">
              <div class="warm-panel overflow-hidden rounded-3xl p-3">
                <img
                  src="/images/taipei-tea-story.jpg"
                  width={1200}
                  height={900}
                  loading="lazy"
                  decoding="async"
                  alt="Warm watercolor storybook illustration of a Taiwanese old-street tea shop with a cozy cat resting beside glowing lanterns"
                  class="aspect-[4/3] w-full rounded-2xl object-cover"
                />
                <div class="flex items-center justify-between gap-3 px-3 pb-2 pt-3">
                  <div>
                    <p class="font-serif text-base font-semibold text-ink">{APP_SHOWCASE.name}</p>
                    <p class="font-sans text-xs text-ink-secondary">
                      Graded Taiwanese stories · Audio · Tap-to-translate
                    </p>
                  </div>
                  <BobaMascot
                    mood="curious"
                    size={54}
                    label="Curious Bubbly Chinese boba mascot exploring a story"
                  />
                </div>
              </div>
            </div>

            <div class="lg:col-span-7">
              <SectionHeader
                eyebrow="Companion Reading App"
                title={APP_SHOWCASE.headline}
                description={APP_SHOWCASE.subheadline}
                headingId="app-showcase-heading"
              />

              <dl class="mt-8 grid gap-x-8 gap-y-6 sm:grid-cols-2">
                <For each={APP_SHOWCASE.features}>
                  {(feature) => (
                    <div class="border-t border-border/80 pt-4">
                      <dt class="font-serif text-lg font-semibold text-ink">{feature.title}</dt>
                      <dd class="mt-1.5 font-sans text-sm leading-relaxed text-ink-secondary">
                        {feature.description}
                      </dd>
                    </div>
                  )}
                </For>
              </dl>

              <div class="mt-9 flex flex-wrap items-center gap-4">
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
                <span class="font-sans text-xs font-medium text-ink-muted">
                  Opens bubblychinese.academy in a new tab
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Testimonials */}
      <section
        aria-labelledby="testimonials-heading"
        class="mx-auto max-w-6xl px-5 py-16 sm:px-6 sm:py-20 lg:px-8 lg:py-24"
      >
        <SectionHeader
          eyebrow="Student Stories"
          title="Trusted by founders, designers, and global learners"
          description="From closing client projects in Mandarin to chatting warmly with family at a Taiwanese night market."
          align="center"
          headingId="testimonials-heading"
        />

        <div class="mt-12 grid gap-6 md:grid-cols-2">
          <For each={TESTIMONIALS}>
            {(item) => (
              <Card variant="elevated" class="flex flex-col justify-between">
                <blockquote class="font-serif text-lg leading-relaxed text-ink sm:text-xl">
                  “{item.quote}”
                </blockquote>
                <div class="mt-6 flex items-center justify-between gap-3 border-t border-border/80 pt-4">
                  <div>
                    <p class="font-sans text-sm font-semibold text-ink">{item.author}</p>
                    <p class="font-sans text-xs text-ink-secondary">
                      {item.role} · {item.location}
                    </p>
                  </div>
                  <Badge tone="cream">{item.course}</Badge>
                </div>
              </Card>
            )}
          </For>
        </div>
      </section>

      {/* Pricing & 3-Step Booking Flow */}
      <section
        aria-labelledby="pricing-heading"
        class="border-y border-border bg-surface/75 py-16 sm:py-20 lg:py-24"
      >
        <div class="mx-auto max-w-6xl px-5 sm:px-6 lg:px-8">
          <SectionHeader
            eyebrow="Transparent Pricing"
            title="Start with a free call, then learn at your own pace"
            description="Every lesson is a live 50-minute 1-on-1 session on Zoom with shared review notes. Pay via PayPal, Wise, or Taiwan bank transfer."
            align="center"
            headingId="pricing-heading"
          />

          <div class="mt-12">
            <PricingGrid idPrefix="home-pricing" />
          </div>

          <div class="mt-16 border-t border-border pt-12">
            <p class="editorial-eyebrow text-center">How Booking Works</p>
            <h3 class="mt-2 text-center font-serif text-2xl font-semibold text-ink sm:text-3xl">
              Three calm steps to your first lesson
            </h3>

            <ol class="mt-8 grid gap-6 md:grid-cols-3">
              <For each={BOOKING_STEPS}>
                {(step) => (
                  <li class="rounded-3xl border border-border bg-cream/85 p-6">
                    <span class="inline-flex h-9 w-9 items-center justify-center rounded-full bg-caramel-soft font-serif text-base font-semibold text-caramel-ink">
                      {step.step}
                    </span>
                    <h4 class="mt-4 font-serif text-xl font-semibold text-ink">{step.title}</h4>
                    <p class="mt-2 font-sans text-sm leading-relaxed text-ink-secondary">
                      {step.description}
                    </p>
                    <p class="mt-2 font-sans text-xs font-medium text-ink-muted">{step.detail}</p>
                  </li>
                )}
              </For>
            </ol>
          </div>
        </div>
      </section>

      {/* FAQ Section */}
      <section
        aria-labelledby="faq-heading"
        class="mx-auto max-w-3xl px-5 py-16 sm:px-6 sm:py-20 lg:px-8 lg:py-24"
      >
        <SectionHeader
          eyebrow="Questions & Answers"
          title="Everything you’d like to know before we start"
          align="center"
          headingId="faq-heading"
        />
        <div class="mt-10">
          <Accordion items={FAQS} defaultOpenId={FAQS[0]?.id} />
        </div>
      </section>

      {/* Final CTA */}
      <section class="mx-auto max-w-6xl px-5 pb-4 sm:px-6 lg:px-8">
        <div class="rounded-3xl border border-caramel/35 bg-caramel-soft/75 px-6 py-12 sm:px-10 sm:py-14 lg:px-14">
          <div class="flex flex-col items-center justify-between gap-8 text-center lg:flex-row lg:text-left">
            <div class="flex flex-col items-center gap-5 sm:flex-row">
              <BobaMascot
                mood="happy"
                size={104}
                label="Happy celebrating Bubbly Chinese boba mascot"
              />
              <div class="max-w-xl">
                <p class="editorial-eyebrow">Ready When You Are</p>
                <h2 class="mt-2 font-serif text-3xl font-semibold text-ink sm:text-4xl">
                  Let’s map out your Chinese journey together.
                </h2>
                <p class="mt-2.5 font-sans text-base leading-relaxed text-ink-secondary">
                  Book a relaxed 30-minute free consultation on Zoom—zero pressure, just clear next
                  steps tailored to your goals.
                </p>
              </div>
            </div>

            <div class="shrink-0">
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
