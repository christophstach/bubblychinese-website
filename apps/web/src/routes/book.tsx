import { BobaMascot, buttonClasses } from "@bubbly/ui";
import { createFileRoute } from "@tanstack/solid-router";
import { For, Show } from "solid-js";
import { BookingForm } from "../components/BookingForm";
import { BOOKING_STEPS } from "../data/content";
import { getCalendlyUrl } from "../lib/env";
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
  const calendlyUrl = getCalendlyUrl();

  usePageSeo({
    title: "Book a Free Consultation",
    description:
      "Book your free 30-minute Mandarin learning consultation or 1-on-1 trial class with Ines on Zoom. Reply within 24 hours.",
    path: "/book",
  });

  return (
    <div class="mx-auto max-w-6xl px-5 py-12 sm:px-6 sm:py-16 lg:px-8 lg:py-20">
      <header class="max-w-3xl">
        <p class="editorial-eyebrow">Start Your Mandarin Journey</p>
        <h1 class="mt-3 font-serif text-4xl font-semibold leading-tight text-ink sm:text-5xl">
          Book your free 30-minute consultation.
        </h1>
        <p class="mt-4 font-sans text-base leading-relaxed text-ink-secondary sm:text-lg">
          Share a few details about where you’re starting from and where you want to go. We’ll meet
          on Zoom, chat through your goals, and design a plan that fits your life.
        </p>
      </header>

      <div class="mt-10 grid items-start gap-10 lg:grid-cols-12">
        <div class="lg:col-span-7">
          <BookingForm initialPlan={search().plan} />
        </div>

        <aside aria-label="What happens next" class="space-y-6 lg:col-span-5">
          <Show when={calendlyUrl}>
            {(url) => (
              <div class="warm-panel rounded-3xl border-caramel/35 bg-gradient-to-br from-surface to-cream-muted/70 p-6 sm:p-7">
                <p class="editorial-eyebrow">Instant Scheduling</p>
                <h2 class="mt-1 font-serif text-xl font-semibold text-ink">
                  Schedule Directly on Calendly
                </h2>
                <p class="mt-2 font-sans text-sm leading-relaxed text-ink-secondary">
                  Prefer to pick a time slot right away? Choose a 30-minute Zoom slot directly on
                  Ines’s calendar, or use the message form alongside for general questions.
                </p>
                <div class="mt-5">
                  <a
                    id="book-calendly-cta"
                    href={url()}
                    target="_blank"
                    rel="noopener noreferrer"
                    class={buttonClasses({
                      variant: "coral",
                      size: "md",
                      class: "w-full",
                    })}
                  >
                    Open Calendly Schedule
                    <svg class="h-4 w-4" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                      <path
                        d="M5 11L11 5M11 5H6.5M11 5V9.5"
                        stroke="currentColor"
                        stroke-width="1.8"
                        stroke-linecap="round"
                        stroke-linejoin="round"
                      />
                    </svg>
                  </a>
                </div>
              </div>
            )}
          </Show>

          <div class="warm-panel rounded-3xl p-6 sm:p-7">
            <div class="flex items-center justify-between gap-4 border-b border-border pb-4">
              <div>
                <p class="editorial-eyebrow">What Happens Next</p>
                <h2 class="mt-1 font-serif text-xl font-semibold text-ink">
                  3 steps to your first lesson
                </h2>
              </div>
              <BobaMascot
                mood="studying"
                size={64}
                label="Studying Bubbly Chinese boba mascot with glasses and flashcard"
              />
            </div>

            <ol class="mt-5 space-y-5">
              <For each={BOOKING_STEPS}>
                {(step) => (
                  <li class="flex items-start gap-3.5">
                    <span class="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-caramel-soft font-serif text-sm font-semibold text-caramel-ink">
                      {step.step}
                    </span>
                    <div>
                      <h3 class="font-serif text-base font-semibold text-ink">{step.title}</h3>
                      <p class="mt-1 font-sans text-sm leading-relaxed text-ink-secondary">
                        {step.description}
                      </p>
                    </div>
                  </li>
                )}
              </For>
            </ol>
          </div>

          <div class="rounded-3xl border border-border bg-cream-muted/80 p-6">
            <p class="editorial-eyebrow">Good to Know</p>
            <ul class="mt-3 space-y-2 font-sans text-sm text-ink-secondary">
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
