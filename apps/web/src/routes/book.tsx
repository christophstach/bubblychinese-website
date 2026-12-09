import { BobaMascot, buttonClasses } from "@bubbly/ui";
import { createFileRoute } from "@tanstack/solid-router";
import { For } from "solid-js";
import { BookingForm } from "../components/BookingForm";
import { BOOKING_STEPS, SITE_META } from "../data/content";
import { getCalendlyClassUrl, getCalendlyIntroUrl, getCalendlyUrl } from "../lib/env";
import { usePageSeo } from "../lib/seo";
import type { InquiryPlan } from "../server/inquiry";

const VALID_PLANS: readonly InquiryPlan[] = [
  "consultation",
  "trial",
  "pack-6",
  "pack-10",
  "pack-24",
];

interface BookSearch {
  plan?: InquiryPlan;
}

function isInquiryPlan(value: unknown): value is InquiryPlan {
  return typeof value === "string" && (VALID_PLANS as readonly string[]).includes(value);
}

export const Route = createFileRoute("/book")({
  validateSearch: (search: Record<string, unknown>): BookSearch => ({
    plan: isInquiryPlan(search.plan) ? search.plan : undefined,
  }),
  component: BookPage,
});

function BookPage() {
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
  });

  return (
    <div class="bc-container bc-page-shell">
      <header class="bc-page-header">
        <p class="bc-eyebrow">Start Your Mandarin Journey</p>
        <h1 class="bc-page-title">Book your free 30-minute consultation.</h1>
        <p class="bc-page-lead">
          Share a few details about where you’re starting from and where you want to go. We’ll meet
          on Zoom, chat through your goals, and design a plan that fits your life.
        </p>
      </header>

      <div class="bc-book-grid">
        <div class="bc-book-grid__main">
          <BookingForm initialPlan={search().plan} />
        </div>

        <aside aria-label="What happens next" class="bc-book-grid__aside">
          <div class="bc-panel bc-calendly">
            <p class="bc-eyebrow">Instant Scheduling</p>
            <h2 class="bc-calendly__title">
              {isClassPlan()
                ? "Book Your 1-on-1 Class on Calendly"
                : "Schedule Directly on Calendly"}
            </h2>
            <p class="bc-calendly__text">
              {isClassPlan()
                ? "Ready to jump straight into a 50-minute 1-on-1 Zoom class? Pick a time directly on Ines’s calendar, or use the form alongside for general questions."
                : "Prefer to pick a time slot right away? Choose a free 30-minute Zoom intro session directly on Ines’s calendar, or use the message form alongside for general questions."}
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

          <div class="bc-panel bc-next-steps">
            <div class="bc-next-steps__head">
              <div>
                <p class="bc-eyebrow">What Happens Next</p>
                <h2 class="bc-next-steps__title">3 steps to your first lesson</h2>
              </div>
              <BobaMascot
                mood="studying"
                size={64}
                label="Studying Bubbly Chinese boba mascot with glasses and flashcard"
              />
            </div>

            <ol class="bc-next-steps__list">
              <For each={BOOKING_STEPS}>
                {(step) => (
                  <li class="bc-next-steps__item">
                    <span class="bc-next-steps__num">{step.step}</span>
                    <div>
                      <h3 class="bc-next-steps__item-title">{step.title}</h3>
                      <p class="bc-next-steps__item-desc">{step.description}</p>
                      {step.step === 1 && (
                        <a
                          id="book-learning-needs-form"
                          href={SITE_META.learningNeedsFormUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          class="bc-steps__link"
                        >
                          Open Google Learning Needs Form ↗
                        </a>
                      )}
                    </div>
                  </li>
                )}
              </For>
            </ol>
          </div>

          <div class="bc-good-to-know">
            <p class="bc-eyebrow">Good to Know</p>
            <ul class="bc-good-to-know__list">
              <li>• All classes are live 1-on-1 sessions on Zoom.</li>
              <li>• Choose Traditional or Simplified Chinese (or both!).</li>
              <li>• PayPal, Wise, and Taiwan bank transfer accepted when you enroll.</li>
            </ul>
          </div>
        </aside>
      </div>
    </div>
  );
}
