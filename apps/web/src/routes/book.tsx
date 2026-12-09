import { BobaMascot, buttonClasses } from "@bubblychinese/ui";
import { createFileRoute } from "@tanstack/solid-router";
import { BookingForm } from "../components/BookingForm";
import { isCourseId } from "../data/content";
import { getCalendlyClassUrl, getCalendlyIntroUrl, getCalendlyUrl } from "../lib/env";
import { isInquiryPlan, type InquiryPlan } from "../lib/inquiry-schema";
import { createBreadcrumbJsonLd, usePageSeo } from "../lib/seo";
import { useSiteOrigin } from "../lib/site-origin";

interface BookSearch {
  plan?: InquiryPlan;
  course?: string;
}

export const Route = createFileRoute("/book")({
  validateSearch: (search: Record<string, unknown>): BookSearch => {
    const result: BookSearch = {};
    if (isInquiryPlan(search.plan)) {
      result.plan = search.plan;
    }
    if (isCourseId(search.course)) {
      result.course = search.course;
    }
    return result;
  },
  component: BookPage,
});

function BookPage() {
  const origin = useSiteOrigin();
  const search = Route.useSearch();
  const isClassPlan = () => {
    const selected = search().plan;
    return selected !== undefined && selected !== "consultation";
  };
  const primaryCalendlyUrl = () => getCalendlyUrl(search().plan);
  const secondaryCalendlyUrl = () =>
    isClassPlan() ? getCalendlyIntroUrl() : getCalendlyClassUrl();

  usePageSeo({
    title: "Book a Free Consultation",
    description:
      "Book your free 30-minute Mandarin learning consultation or 1-on-1 trial class with Ines on Zoom. Reply within 24 hours.",
    path: "/book",
    ogImage: "/images/og-book.jpg?v=2",
    ogImageAlt:
      "Book a free 30-minute Mandarin consultation or 1-on-1 trial class with Ines on Zoom",
    jsonLdKey: "jsonld:book",
    jsonLd: createBreadcrumbJsonLd(origin, [
      { name: "Home", path: "/" },
      { name: "Book a Call", path: "/book" },
    ]),
  });

  return (
    <div class="bc-container bc-page-shell">
      <header class="bc-page-header">
        <p class="bc-eyebrow">Start Your Mandarin Journey</p>
        <h1 class="bc-page-title">
          {isClassPlan()
            ? "Book your 1-on-1 Mandarin class."
            : "Book your free 30-minute consultation."}
        </h1>
        <p class="bc-page-lead">
          Pick a time on Calendly to meet on Zoom—or send a quick message below if you have
          questions first.
        </p>
      </header>

      <div class="bc-book-grid">
        <aside aria-label="Direct scheduling and session info" class="bc-book-grid__primary">
          <div class="bc-panel bc-calendly">
            <div class="bc-calendly__head">
              <div>
                <p class="bc-eyebrow">Instant Scheduling</p>
                <h2 class="bc-calendly__title">
                  {isClassPlan()
                    ? "Book Your 1-on-1 Class on Calendly"
                    : "Schedule Directly on Calendly"}
                </h2>
              </div>
              <BobaMascot mood="studying" size={48} />
            </div>

            <p class="bc-calendly__text">
              {isClassPlan()
                ? "Ready to jump straight into a 50-minute 1-on-1 Zoom class? Pick a time directly on Ines’s calendar."
                : "Prefer to pick a time slot right away? Choose a free 30-minute Zoom intro session directly on Ines’s calendar."}
            </p>
            <div class="bc-calendly__action">
              <a
                id="book-calendly-cta"
                href={primaryCalendlyUrl()}
                target="_blank"
                rel="noopener noreferrer"
                class={buttonClasses({
                  variant: "coral",
                  size: "md",
                  class: "bc-btn--full",
                })}
              >
                {isClassPlan()
                  ? "Book 1-on-1 Class on Calendly"
                  : "Book Free Intro Call on Calendly"}
                <svg class="bc-calendly__icon" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                  <path
                    d="M5 11L11 5M11 5H6.5M11 5V9.5"
                    stroke="currentColor"
                    stroke-width="1.8"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                  />
                </svg>
              </a>
              <a
                id="book-calendly-secondary"
                href={secondaryCalendlyUrl()}
                target="_blank"
                rel="noopener noreferrer"
                class="bc-calendly__secondary"
              >
                {isClassPlan()
                  ? "Or book a Free 30-Min Intro Call instead ↗"
                  : "Already had an intro call? Book a 1-on-1 Class ↗"}
              </a>
            </div>
          </div>

          <div class="bc-good-to-know">
            <p class="bc-eyebrow">Good to Know</p>
            <ul class="bc-good-to-know__list">
              <li>All classes are live 1-on-1 sessions on Zoom.</li>
              <li>Choose Traditional or Simplified Chinese (or both!).</li>
              <li>PayPal, Wise, and Taiwan bank transfer accepted after scheduling.</li>
            </ul>
          </div>
        </aside>

        <div class="bc-book-grid__form">
          <BookingForm
            initialPlan={search().plan}
            initialCourse={search().course}
            submitVariant="secondary"
          />
        </div>
      </div>
    </div>
  );
}
