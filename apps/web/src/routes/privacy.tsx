import { createFileRoute, Link } from "@tanstack/solid-router";
import { SITE_META } from "../data/content";
import { getAppUrl } from "../lib/env";
import { createBreadcrumbJsonLd, usePageSeo } from "../lib/seo";
import { useSiteOrigin } from "../lib/site-origin";

export const Route = createFileRoute("/privacy")({
  component: PrivacyPage,
});

function PrivacyPage() {
  const origin = useSiteOrigin();
  const appUrl = getAppUrl();

  usePageSeo({
    title: "Privacy Policy",
    description:
      "How Bubbly Chinese handles contact inquiry details, session scheduling information, third-party tools, and your privacy rights.",
    path: "/privacy",
    jsonLdKey: "jsonld:privacy",
    jsonLd: createBreadcrumbJsonLd(origin, [
      { name: "Home", path: "/" },
      { name: "Privacy Policy", path: "/privacy" },
    ]),
  });

  return (
    <article class="bc-container bc-container--narrow bc-page-shell">
      <p class="bc-eyebrow">Legal</p>
      <h1 class="bc-page-title">Privacy Policy</h1>
      <p class="bc-legal__updated">Last updated: December 2026</p>

      <div class="bc-legal__sections">
        <section>
          <h2 class="bc-legal__heading">1. Who We Are</h2>
          <p class="bc-legal__text">
            This website is operated by {SITE_META.name}, offering 1-on-1 online Mandarin Chinese
            coaching and educational resources. If you have questions about how your data is
            handled, please reach out through our{" "}
            <Link id="privacy-book-link" to="/book" class="bc-inline-link">
              consultation form
            </Link>{" "}
            or see our{" "}
            <Link id="privacy-imprint-link" to="/imprint" class="bc-inline-link">
              Imprint
            </Link>
            .
          </p>
        </section>

        <section>
          <h2 class="bc-legal__heading">2. Information You Share</h2>
          <p class="bc-legal__text">
            When you submit our inquiry form, we collect the information you voluntarily provide:
            your name, email address, preferred lesson option, current Mandarin level, and your
            learning goals message. Your submission is transmitted securely over HTTPS so we can
            deliver your inquiry via Cloudflare Email Service (or a configured notification
            webhook), reply to your request, schedule your consultation, and tailor your lessons.
          </p>
        </section>

        <section>
          <h2 class="bc-legal__heading">3. Hosting, Cookies &amp; Third-Party Services</h2>
          <p class="bc-legal__text">
            This website is hosted on Cloudflare Workers and designed to be lightweight and
            privacy-friendly. We do not sell your personal data, set advertising cookies, or run
            cross-site tracking scripts. Cloudflare may process standard technical network logs
            (such as IP address and request metadata) strictly to deliver pages, mitigate abuse, and
            enforce rate limits on the inquiry endpoint.
          </p>
          <p class="bc-legal__text">
            Embedded introduction videos use YouTube’s privacy-enhanced mode (
            <code>youtube-nocookie.com</code>) behind a static preview card—no YouTube scripts or
            cookies load unless you explicitly click Play. If you choose to schedule directly via
            Calendly, submit the optional Google Forms questionnaire, join live lessons on Zoom, or
            visit the{" "}
            <a
              id="privacy-app-link"
              href={appUrl}
              target="_blank"
              rel="noopener noreferrer"
              class="bc-inline-link"
            >
              Bubbly Chinese Academy app
            </a>
            , those services process information under their respective privacy policies.
          </p>
        </section>

        <section>
          <h2 class="bc-legal__heading">4. Data Retention &amp; Your Rights</h2>
          <p class="bc-legal__text">
            We retain inquiry details only for as long as necessary to communicate with you about
            lessons or fulfill legal obligations. You may request access to, correction of, or
            deletion of your personal data at any time through our{" "}
            <Link id="privacy-rights-book-link" to="/book" class="bc-inline-link">
              inquiry page
            </Link>
            .
          </p>
        </section>
      </div>
    </article>
  );
}
