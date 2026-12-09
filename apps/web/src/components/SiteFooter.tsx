import { BobaMascot } from "@bubbly/ui";
import { Link } from "@tanstack/solid-router";
import { For } from "solid-js";
import { CUSTOMIZED_COURSES, GENERAL_COURSES, SITE_META } from "../data/content";
import { getAppUrl } from "../lib/env";

const ALL_COURSES = [...GENERAL_COURSES, ...CUSTOMIZED_COURSES] as const;

export function SiteFooter() {
  const appUrl = getAppUrl();

  return (
    <footer class="mt-20 border-t border-border bg-cream-muted/70">
      <div class="mx-auto max-w-6xl px-5 py-14 sm:px-6 lg:px-8 lg:py-16">
        <div class="grid gap-10 md:grid-cols-2 lg:grid-cols-12">
          <div class="lg:col-span-4">
            <Link
              id="footer-brand-link"
              to="/"
              class="inline-flex items-center gap-3 rounded-full pr-2"
            >
              <span class="flex h-12 w-12 items-center justify-center rounded-full bg-surface shadow-xs ring-1 ring-border">
                <BobaMascot mood="happy" size={38} />
              </span>
              <span class="font-serif text-xl font-semibold tracking-tight text-ink">
                {SITE_META.name}
              </span>
            </Link>
            <p class="mt-4 max-w-xs font-sans text-sm leading-relaxed text-ink-secondary">
              {SITE_META.tagline}. {SITE_META.teachingFormat}.
            </p>
            <p class="mt-3 font-sans text-xs font-medium tracking-wide text-ink-muted">
              Rooted in Taiwan · Taught worldwide
            </p>
          </div>

          <div class="lg:col-span-2">
            <h2 class="font-sans text-xs font-bold uppercase tracking-[0.14em] text-caramel-dark">
              Navigation
            </h2>
            <ul class="mt-4 space-y-2.5 font-sans text-sm">
              <li>
                <Link
                  id="footer-nav-home"
                  to="/"
                  class="text-ink-secondary transition-colors hover:text-ink"
                >
                  Home
                </Link>
              </li>
              <li>
                <Link
                  id="footer-nav-courses"
                  to="/courses"
                  class="text-ink-secondary transition-colors hover:text-ink"
                >
                  Courses
                </Link>
              </li>
              <li>
                <Link
                  id="footer-nav-about"
                  to="/about"
                  class="text-ink-secondary transition-colors hover:text-ink"
                >
                  About Ines
                </Link>
              </li>
              <li>
                <Link
                  id="footer-nav-pricing"
                  to="/pricing"
                  class="text-ink-secondary transition-colors hover:text-ink"
                >
                  Pricing
                </Link>
              </li>
              <li>
                <Link
                  id="footer-nav-book"
                  to="/book"
                  class="font-medium text-coral-ink transition-colors hover:text-coral-hover"
                >
                  Book Free Call
                </Link>
              </li>
            </ul>
          </div>

          <div class="lg:col-span-3">
            <h2 class="font-sans text-xs font-bold uppercase tracking-[0.14em] text-caramel-dark">
              Courses
            </h2>
            <ul class="mt-4 space-y-2.5 font-sans text-sm">
              <For each={ALL_COURSES}>
                {(course) => (
                  <li>
                    <Link
                      id={`footer-course-${course.id}`}
                      to="/courses"
                      hash={course.id}
                      class="text-ink-secondary transition-colors hover:text-ink"
                    >
                      {course.title}
                    </Link>
                  </li>
                )}
              </For>
            </ul>
          </div>

          <div class="lg:col-span-3">
            <h2 class="font-sans text-xs font-bold uppercase tracking-[0.14em] text-caramel-dark">
              Connect &amp; Legal
            </h2>
            <ul class="mt-4 space-y-2.5 font-sans text-sm">
              <li>
                <a
                  id="footer-link-instagram"
                  href={SITE_META.instagramUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  class="text-ink-secondary transition-colors hover:text-ink"
                >
                  Instagram ({SITE_META.instagramHandle})
                </a>
              </li>
              <li>
                <a
                  id="footer-link-youtube"
                  href={SITE_META.youtubeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  class="text-ink-secondary transition-colors hover:text-ink"
                >
                  YouTube Channel
                </a>
              </li>
              <li>
                <a
                  id="footer-link-app"
                  href={appUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  class="text-ink-secondary transition-colors hover:text-ink"
                >
                  Bubbly Chinese Academy App
                </a>
              </li>
              <li class="pt-2">
                <Link
                  id="footer-link-privacy"
                  to="/privacy"
                  class="text-ink-secondary transition-colors hover:text-ink"
                >
                  Privacy Policy
                </Link>
              </li>
              <li>
                <Link
                  id="footer-link-imprint"
                  to="/imprint"
                  class="text-ink-secondary transition-colors hover:text-ink"
                >
                  Imprint
                </Link>
              </li>
            </ul>
          </div>
        </div>

        <div class="mt-12 flex flex-col items-start justify-between gap-3 border-t border-border pt-6 font-sans text-xs text-ink-muted sm:flex-row sm:items-center">
          <p>
            © {new Date().getFullYear()} {SITE_META.name}. All rights reserved.
          </p>
          <p>Warm 1-on-1 Mandarin coaching &amp; calm story-based reading.</p>
        </div>
      </div>
    </footer>
  );
}
