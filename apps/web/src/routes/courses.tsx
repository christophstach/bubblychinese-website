import { Badge, buttonClasses, Card, SectionHeader } from "@bubbly/ui";
import { createFileRoute, Link } from "@tanstack/solid-router";
import { For } from "solid-js";
import { CUSTOMIZED_COURSES, GENERAL_COURSES, SITE_META, type CourseItem } from "../data/content";
import { getSiteOrigin } from "../lib/env";
import { usePageSeo } from "../lib/seo";

export const Route = createFileRoute("/courses")({
  component: CoursesPage,
});

function CoursesPage() {
  const origin = getSiteOrigin();
  const allCourses = [...GENERAL_COURSES, ...CUSTOMIZED_COURSES];

  usePageSeo({
    title: "Mandarin Courses",
    description:
      "Explore 1-on-1 Mandarin courses with Ines: Survival Chinese, General Mandarin, Decode Hanzi, Business Chinese, and Topical Chinese on Zoom.",
    path: "/courses",
    jsonLdKey: "jsonld:courses",
    jsonLd: {
      "@context": "https://schema.org",
      "@type": "ItemList",
      name: "Bubbly Chinese Courses",
      itemListElement: allCourses.map((course, index) => ({
        "@type": "ListItem",
        position: index + 1,
        item: {
          "@type": "Course",
          name: course.title,
          description: course.description,
          provider: {
            "@type": "EducationalOrganization",
            name: SITE_META.name,
            sameAs: origin,
          },
        },
      })),
    },
  });

  const renderCourseDetail = (course: CourseItem) => (
    <article id={course.id} class="scroll-mt-28">
      <Card variant="elevated" class="grid gap-8 lg:grid-cols-12">
        <div class="lg:col-span-7">
          <div class="flex flex-wrap gap-1.5">
            <Badge tone={course.category === "customized" ? "caramel" : "coral"}>
              {course.category === "customized" ? "Customized Coaching" : "General Course"}
            </Badge>
            <For each={course.levels}>{(level) => <Badge tone="cream">{level}</Badge>}</For>
          </div>

          <h3 class="mt-4 font-serif text-2xl font-semibold text-ink sm:text-3xl">
            {course.title}
          </h3>
          <p class="mt-1.5 font-sans text-base font-medium text-caramel-ink">{course.subtitle}</p>
          <p class="mt-4 font-sans text-base leading-relaxed text-ink-secondary">
            {course.description}
          </p>

          <p class="mt-5 font-sans text-sm text-ink-secondary">
            <span class="font-semibold text-ink">Best for: </span>
            {course.audience}
          </p>
        </div>

        <div class="flex flex-col justify-between rounded-2xl border border-border bg-cream/75 p-5 lg:col-span-5">
          <div>
            <p class="editorial-eyebrow">What You’ll Practice</p>
            <ul class="mt-4 space-y-3 font-sans text-sm text-ink-secondary">
              <For each={course.highlights}>
                {(item) => (
                  <li class="flex items-start gap-2.5">
                    <svg
                      class="mt-0.5 h-4 w-4 shrink-0 text-caramel-dark"
                      viewBox="0 0 16 16"
                      fill="none"
                      aria-hidden="true"
                    >
                      <path
                        d="M3.5 8.5L6.5 11.5L12.5 5"
                        stroke="currentColor"
                        stroke-width="2"
                        stroke-linecap="round"
                        stroke-linejoin="round"
                      />
                    </svg>
                    <span>{item}</span>
                  </li>
                )}
              </For>
            </ul>
          </div>

          <div class="mt-6 pt-2">
            <Link
              id={`course-book-${course.id}`}
              to="/book"
              search={{ plan: "consultation" }}
              class={buttonClasses({ variant: "primary", size: "md", class: "w-full" })}
            >
              Discuss This Course Free
            </Link>
          </div>
        </div>
      </Card>
    </article>
  );

  return (
    <div class="mx-auto max-w-6xl px-5 py-12 sm:px-6 sm:py-16 lg:px-8 lg:py-20">
      <header class="max-w-3xl">
        <p class="editorial-eyebrow">1-on-1 Online Curriculum</p>
        <h1 class="mt-3 font-serif text-4xl font-semibold leading-tight text-ink sm:text-5xl">
          Mandarin courses built for real conversations.
        </h1>
        <p class="mt-4 font-sans text-base leading-relaxed text-ink-secondary sm:text-lg">
          Every course is taught 1-on-1 live on Zoom in your choice of Traditional or Simplified
          Chinese—adapted to your pace, profession, and goals.
        </p>
        <div class="mt-6 flex flex-wrap gap-3">
          <Link
            id="courses-hero-book"
            to="/book"
            class={buttonClasses({ variant: "coral", size: "md" })}
          >
            Book Free 30-Min Consultation
          </Link>
          <Link
            id="courses-hero-pricing"
            to="/pricing"
            class={buttonClasses({ variant: "secondary", size: "md" })}
          >
            View Pricing &amp; Packages
          </Link>
        </div>
      </header>

      <section aria-labelledby="general-courses-heading" class="mt-16">
        <SectionHeader
          eyebrow="Foundational Tracks"
          title="General Courses"
          description="Structured roadmaps for travelers, complete beginners, and visual learners ready to read and speak naturally."
          headingId="general-courses-heading"
        />
        <div class="mt-8 space-y-6">
          <For each={GENERAL_COURSES}>{(course) => renderCourseDetail(course)}</For>
        </div>
      </section>

      <section aria-labelledby="customized-courses-heading" class="mt-20">
        <SectionHeader
          eyebrow="Bespoke 1-on-1 Coaching"
          title="Customized Courses"
          description="Lessons crafted around your exact industry, pitches, news topics, or personal interests."
          headingId="customized-courses-heading"
        />
        <div class="mt-8 space-y-6">
          <For each={CUSTOMIZED_COURSES}>{(course) => renderCourseDetail(course)}</For>
        </div>
      </section>
    </div>
  );
}
