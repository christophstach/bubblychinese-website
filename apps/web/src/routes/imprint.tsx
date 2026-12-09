import { createFileRoute, Link } from "@tanstack/solid-router";
import { SITE_META } from "../data/content";
import { getAppUrl } from "../lib/env";
import { usePageSeo } from "../lib/seo";

export const Route = createFileRoute("/imprint")({
  component: ImprintPage,
});

function ImprintPage() {
  const appUrl = getAppUrl();

  usePageSeo({
    title: "Imprint",
    description: "Legal imprint and publisher details for Bubbly Chinese.",
    path: "/imprint",
  });

  return (
    <article class="mx-auto max-w-3xl px-5 py-12 sm:px-6 sm:py-16 lg:px-8 lg:py-20">
      <p class="editorial-eyebrow">Legal</p>
      <h1 class="mt-3 font-serif text-4xl font-semibold text-ink sm:text-5xl">Imprint</h1>

      <div class="mt-10 space-y-8 font-sans text-base leading-relaxed text-ink-secondary">
        <section>
          <h2 class="font-serif text-2xl font-semibold text-ink">Service Provider</h2>
          <p class="mt-2.5">
            {SITE_META.name} — Online Mandarin Chinese Coaching &amp; Educational Content
            <br />
            Instructor: Ines (Taiwan)
          </p>
        </section>

        <section>
          <h2 class="font-serif text-2xl font-semibold text-ink">Contact</h2>
          <p class="mt-2.5">
            For class inquiries, scheduling, or legal questions, please contact us via the{" "}
            <Link id="imprint-book-link" to="/book" class="font-semibold text-coral-ink underline">
              booking &amp; inquiry page
            </Link>{" "}
            or via Instagram at{" "}
            <a
              id="imprint-instagram-link"
              href={SITE_META.instagramUrl}
              target="_blank"
              rel="noopener noreferrer"
              class="font-semibold text-coral-ink underline"
            >
              {SITE_META.instagramHandle}
            </a>
            .
          </p>
        </section>

        <section>
          <h2 class="font-serif text-2xl font-semibold text-ink">Companion Learning Platform</h2>
          <p class="mt-2.5">
            Our interactive Chinese reading companion app is available at{" "}
            <a
              id="imprint-app-link"
              href={appUrl}
              target="_blank"
              rel="noopener noreferrer"
              class="font-semibold text-coral-ink underline"
            >
              {appUrl}
            </a>
            .
          </p>
        </section>

        <section>
          <h2 class="font-serif text-2xl font-semibold text-ink">Liability for External Links</h2>
          <p class="mt-2.5">
            This website contains links to external third-party websites whose content we cannot
            influence. Therefore, we cannot assume any liability for such external content; the
            respective provider or operator of the linked pages is always responsible.
          </p>
        </section>
      </div>
    </article>
  );
}
