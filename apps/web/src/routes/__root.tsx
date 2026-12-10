import { BobaMascot, buttonClasses } from "@bubblychinese/ui";
import { useHead } from "@solidjs/web";
import { createRootRoute, Link, Outlet } from "@tanstack/solid-router";
import { SiteFooter } from "../components/SiteFooter";
import { SiteHeader } from "../components/SiteHeader";
import { INES_PROFILE, SITE_META } from "../data/content";
import { inesPortraitJpgUrl } from "../lib/assets";
import { getAppUrl, getCalendlyIntroUrl } from "../lib/env";
import { usePageSeo } from "../lib/seo";
import { useSiteOrigin } from "../lib/site-origin";

import "../styles/app.css";

export const Route = createRootRoute({
  component: RootLayout,
  notFoundComponent: NotFoundView,
  errorComponent: RouteErrorView,
});

function RootLayout() {
  const origin = useSiteOrigin();
  const appUrl = getAppUrl();
  const normalizedAppUrl = appUrl.replace(/\/+$/u, "");

  const orgSameAs = [SITE_META.instagramUrl, SITE_META.youtubeUrl];
  if (normalizedAppUrl && normalizedAppUrl !== origin) {
    orgSameAs.push(normalizedAppUrl);
  }

  const globalJsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebSite",
        "@id": `${origin}/#website`,
        url: origin,
        name: SITE_META.name,
        description: SITE_META.description,
        publisher: {
          "@id": `${origin}/#organization`,
        },
      },
      {
        "@type": "EducationalOrganization",
        "@id": `${origin}/#organization`,
        name: SITE_META.name,
        url: origin,
        logo: `${origin}/icon-512.png`,
        description: SITE_META.description,
        sameAs: orgSameAs,
      },
      {
        "@type": "Person",
        "@id": `${origin}/#ines`,
        name: INES_PROFILE.name,
        jobTitle: "Mandarin Chinese Tutor & Founder",
        description: INES_PROFILE.bio,
        image: `${origin}${inesPortraitJpgUrl}`,
        homeLocation: {
          "@type": "Place",
          name: INES_PROFILE.origin,
        },
        worksFor: {
          "@id": `${origin}/#organization`,
        },
        sameAs: [
          SITE_META.instagramUrl,
          SITE_META.youtubeUrl,
          SITE_META.linkedinRecommendationsUrl,
        ],
      },
    ],
  };

  useHead({
    tag: "script",
    props: {
      type: "application/ld+json",
      children: JSON.stringify(globalJsonLd),
    },
    key: "jsonld:global-org-person",
  });

  return (
    <div class="bc-shell">
      <a id="skip-to-content" href="#main-content" class="bc-skip-link">
        Skip to main content
      </a>
      <SiteHeader />
      <main id="main-content" tabindex={-1} class="bc-main">
        <Outlet />
      </main>
      <SiteFooter />
    </div>
  );
}

function NotFoundView() {
  const calendlyIntroUrl = getCalendlyIntroUrl();

  usePageSeo({
    title: "Page Not Found",
    description: "The page you requested could not be found on Bubbly Chinese.",
    path: "/404",
    noindex: true,
  });

  return (
    <section class="bc-notfound">
      <BobaMascot mood="curious" size={132} />
      <p class="bc-eyebrow bc-notfound__eyebrow">404 · Page Not Found</p>
      <h1 class="bc-notfound__title">We couldn’t find that page</h1>
      <p class="bc-notfound__desc">
        The link may have moved, or perhaps it’s a phrase we haven’t covered yet. Let’s head back to
        the homepage.
      </p>
      <div class="bc-notfound__actions">
        <Link
          id="notfound-home-link"
          to="/"
          class={buttonClasses({ variant: "primary", size: "md" })}
        >
          Back to Home
        </Link>
        <a
          id="notfound-book-link"
          href={calendlyIntroUrl}
          target="_blank"
          rel="noopener noreferrer"
          class={buttonClasses({ variant: "secondary", size: "md" })}
        >
          Book a Free Call
        </a>
      </div>
    </section>
  );
}

function RouteErrorView(props: { error: Error; reset: () => void }) {
  usePageSeo({
    title: "Something Went Wrong",
    description: "An unexpected error occurred while loading this Bubbly Chinese page.",
    path: "/error",
    noindex: true,
  });

  return (
    <section class="bc-error-view">
      <BobaMascot mood="curious" size={132} />
      <p class="bc-eyebrow bc-notfound__eyebrow">Unexpected Error</p>
      <h1 class="bc-notfound__title">Something went wrong</h1>
      <p class="bc-notfound__desc">
        We hit an unexpected snag loading this page. Try refreshing below, or return to the
        homepage.
      </p>
      <div class="bc-notfound__actions">
        <button
          id="error-retry-button"
          type="button"
          onClick={() => {
            props.reset();
          }}
          class={buttonClasses({ variant: "primary", size: "md" })}
        >
          Try Again
        </button>
        <Link
          id="error-home-link"
          to="/"
          class={buttonClasses({ variant: "secondary", size: "md" })}
        >
          Back to Home
        </Link>
      </div>
    </section>
  );
}
