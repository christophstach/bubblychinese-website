import { createFileRoute } from "@tanstack/solid-router";
import { SITE_META } from "../data/content";
import { getAppUrl, getCalendlyIntroUrl } from "../lib/env";
import { createBreadcrumbJsonLd, usePageSeo } from "../lib/seo";
import { useSiteOrigin } from "../lib/site-origin";

export const Route = createFileRoute("/imprint")({
  component: ImprintPage,
});

function ImprintPage() {
  const origin = useSiteOrigin();
  const appUrl = getAppUrl();
  const calendlyIntroUrl = getCalendlyIntroUrl();

  usePageSeo({
    title: "Imprint",
    description: "Legal imprint and publisher details for Bubbly Chinese.",
    path: "/imprint",
    jsonLdKey: "jsonld:imprint",
    jsonLd: createBreadcrumbJsonLd(origin, [
      { name: "Home", path: "/" },
      { name: "Imprint", path: "/imprint" },
    ]),
  });

  return (
    <article class="bc-container bc-container--narrow bc-page-shell">
      <p class="bc-eyebrow">Legal</p>
      <h1 class="bc-page-title">Imprint</h1>

      <div class="bc-legal__sections">
        <section>
          <h2 class="bc-legal__heading">Service Provider</h2>
          <p class="bc-legal__text">
            {SITE_META.name} — Online Mandarin Chinese Coaching &amp; Educational Content
            <br />
            Instructor: Ines (Taiwan)
          </p>
        </section>

        <section>
          <h2 class="bc-legal__heading">Contact</h2>
          <p class="bc-legal__text">
            For class inquiries, scheduling, or legal questions, you can{" "}
            <a
              id="imprint-calendly-link"
              href={calendlyIntroUrl}
              target="_blank"
              rel="noopener noreferrer"
              class="bc-inline-link"
            >
              book a free intro call on Calendly
            </a>{" "}
            or reach out via Instagram at{" "}
            <a
              id="imprint-instagram-link"
              href={SITE_META.instagramUrl}
              target="_blank"
              rel="noopener noreferrer"
              class="bc-inline-link"
            >
              {SITE_META.instagramHandle}
            </a>
            .
          </p>
        </section>

        <section>
          <h2 class="bc-legal__heading">Companion Learning Platform</h2>
          <p class="bc-legal__text">
            Our interactive Chinese reading companion app is available at{" "}
            <a
              id="imprint-app-link"
              href={appUrl}
              target="_blank"
              rel="noopener noreferrer"
              class="bc-inline-link"
            >
              {appUrl}
            </a>
            .
          </p>
        </section>

        <section>
          <h2 class="bc-legal__heading">Liability for External Links</h2>
          <p class="bc-legal__text">
            This website contains links to external third-party websites whose content we cannot
            influence. Therefore, we cannot assume any liability for such external content; the
            respective provider or operator of the linked pages is always responsible.
          </p>
        </section>
      </div>
    </article>
  );
}
