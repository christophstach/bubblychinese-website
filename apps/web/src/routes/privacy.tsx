import { createFileRoute, Link } from "@tanstack/solid-router";
import { SITE_META } from "../data/content";
import { usePageSeo } from "../lib/seo";

export const Route = createFileRoute("/privacy")({
  component: PrivacyPage,
});

function PrivacyPage() {
  usePageSeo({
    title: "Privacy Policy",
    description:
      "How Bubbly Chinese handles contact inquiry details, session scheduling information, and your privacy rights.",
    path: "/privacy",
  });

  return (
    <article class="mx-auto max-w-3xl px-5 py-12 sm:px-6 sm:py-16 lg:px-8 lg:py-20">
      <p class="editorial-eyebrow">Legal</p>
      <h1 class="mt-3 font-serif text-4xl font-semibold text-ink sm:text-5xl">Privacy Policy</h1>
      <p class="mt-3 font-sans text-sm text-ink-muted">Last updated: December 2026</p>

      <div class="mt-10 space-y-8 font-sans text-base leading-relaxed text-ink-secondary">
        <section>
          <h2 class="font-serif text-2xl font-semibold text-ink">1. Who We Are</h2>
          <p class="mt-2.5">
            This website is operated by {SITE_META.name}, offering 1-on-1 online Mandarin Chinese
            coaching and educational resources. If you have questions about how your data is
            handled, please reach out through our{" "}
            <Link id="privacy-book-link" to="/book" class="font-semibold text-coral-ink underline">
              consultation form
            </Link>{" "}
            or see our{" "}
            <Link
              id="privacy-imprint-link"
              to="/imprint"
              class="font-semibold text-coral-ink underline"
            >
              Imprint
            </Link>
            .
          </p>
        </section>

        <section>
          <h2 class="font-serif text-2xl font-semibold text-ink">2. Information You Share</h2>
          <p class="mt-2.5">
            When you submit the learning needs inquiry form, we collect the information you
            voluntarily provide: your name, email address, preferred lesson option, current Mandarin
            level, and your message. We use this information solely to respond to your inquiry,
            schedule your consultation, and tailor your lessons.
          </p>
        </section>

        <section>
          <h2 class="font-serif text-2xl font-semibold text-ink">
            3. Cookies &amp; Third-Party Services
          </h2>
          <p class="mt-2.5">
            This website is designed to be lightweight and privacy-friendly. We do not sell your
            personal data or run invasive cross-site advertising trackers. External links—such as
            Instagram, YouTube, and the Bubbly Chinese Academy learning app—are governed by their
            respective privacy policies once you visit them.
          </p>
        </section>

        <section>
          <h2 class="font-serif text-2xl font-semibold text-ink">
            4. Data Retention &amp; Your Rights
          </h2>
          <p class="mt-2.5">
            We retain inquiry details only for as long as necessary to communicate with you about
            lessons or fulfill legal obligations. You may request access to, correction of, or
            deletion of your personal data at any time.
          </p>
        </section>
      </div>
    </article>
  );
}
