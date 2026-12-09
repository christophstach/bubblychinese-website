import { Badge, buttonClasses, Card, SectionHeader } from "@bubblychinese/ui";
import { createFileRoute, Link } from "@tanstack/solid-router";
import { For } from "solid-js";
import {
  ALL_COURSES,
  CUSTOMIZED_COURSES,
  GENERAL_COURSES,
  SITE_META,
  type CourseItem,
} from "../data/content";
import { createBreadcrumbJsonLd, usePageSeo } from "../lib/seo";
import { useSiteOrigin } from "../lib/site-origin";

export const Route = createFileRoute("/courses")({
  component: CoursesPage,
});

function renderCourseDetail(course: CourseItem) {
  return (
    <article id={course.id} class="bc-course-detail">
      <Card variant="elevated" class="bc-course-detail__card">
        <div class="bc-course-detail__main">
          <div class="bc-course-card__badges">
            <Badge tone={course.category === "customized" ? "caramel" : "coral"}>
              {course.category === "customized" ? "Customized Coaching" : "General Course"}
            </Badge>
            <Badge tone="cream">{course.levelSummary}</Badge>
          </div>

          <h3 class="bc-course-detail__title">{course.title}</h3>
          <p class="bc-course-detail__subtitle">{course.subtitle}</p>
          <p class="bc-course-detail__desc">{course.description}</p>

          <p class="bc-course-detail__audience">
            <span class="bc-course-detail__audience-label">Best for: </span>
            {course.audience}
          </p>
        </div>

        <div class="bc-course-detail__sidebar">
          <div>
            <p class="bc-eyebrow">What You’ll Practice</p>
            <ul class="bc-course-detail__highlights">
              <For each={course.highlights}>
                {(item) => (
                  <li class="bc-course-detail__highlight">
                    <svg
                      class="bc-course-detail__check"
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

          <div class="bc-course-detail__cta">
            <Link
              id={`course-book-${course.id}`}
              to="/book"
              search={{ plan: "consultation", course: course.id }}
              class={buttonClasses({ variant: "primary", size: "md", class: "bc-btn--full" })}
            >
              Discuss This Course Free
            </Link>
          </div>
        </div>
      </Card>
    </article>
  );
}

function CoursesPage() {
  const origin = useSiteOrigin();

  usePageSeo({
    title: "Mandarin Courses",
    description:
      "Explore 1-on-1 Mandarin courses with Ines: Survival Chinese, General Mandarin, Decode Hanzi, Business Chinese, and Topical Chinese on Zoom.",
    path: "/courses",
    ogImage: "/images/og-courses.jpg?v=2",
    ogImageAlt:
      "Bubbly Chinese 1-on-1 Mandarin courses — Survival Chinese, General Mandarin, Decode Hanzi, Business Chinese, and Topical Chinese",
    jsonLdKey: "jsonld:courses",
    jsonLd: [
      createBreadcrumbJsonLd(origin, [
        { name: "Home", path: "/" },
        { name: "Courses", path: "/courses" },
      ]),
      {
        "@type": "ItemList",
        name: "Bubbly Chinese Courses",
        itemListElement: ALL_COURSES.map((course, index) => ({
          "@type": "ListItem",
          position: index + 1,
          item: {
            "@type": "Course",
            name: course.title,
            description: course.description,
            url: `${origin}/courses#${course.id}`,
            provider: {
              "@type": "EducationalOrganization",
              name: SITE_META.name,
              sameAs: origin,
            },
          },
        })),
      },
    ],
  });

  return (
    <div class="bc-container bc-page-shell">
      <header class="bc-page-header">
        <p class="bc-eyebrow">1-on-1 Online Curriculum</p>
        <h1 class="bc-page-title">Mandarin courses built for real conversations.</h1>
        <p class="bc-page-lead">
          Every course is taught 1-on-1 live on Zoom in your choice of Traditional or Simplified
          Chinese—adapted to your pace, profession, and goals.
        </p>
        <div class="bc-page-actions">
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

      <nav aria-label="Jump to course" class="bc-courses-jump">
        <For each={ALL_COURSES}>
          {(course) => (
            <a
              id={`courses-jump-${course.id}`}
              href={`#${course.id}`}
              class="bc-courses-jump__link"
            >
              {course.title}
            </a>
          )}
        </For>
      </nav>

      <section aria-labelledby="general-courses-heading" class="bc-courses-section">
        <SectionHeader
          eyebrow="Foundational Tracks"
          title="General Courses"
          description="Structured roadmaps for travelers, complete beginners, and visual learners ready to read and speak naturally."
          headingId="general-courses-heading"
        />
        <div class="bc-courses-list">
          <For each={GENERAL_COURSES}>{(course) => renderCourseDetail(course)}</For>
        </div>
      </section>

      <section
        aria-labelledby="customized-courses-heading"
        class="bc-courses-section bc-courses-section--spaced"
      >
        <SectionHeader
          eyebrow="Bespoke 1-on-1 Coaching"
          title="Customized Courses"
          description="Lessons crafted around your exact industry, pitches, news topics, or personal interests."
          headingId="customized-courses-heading"
        />
        <div class="bc-courses-list">
          <For each={CUSTOMIZED_COURSES}>{(course) => renderCourseDetail(course)}</For>
        </div>
      </section>
    </div>
  );
}
