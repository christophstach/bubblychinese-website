import { BobaMascot, buttonClasses } from "@bubbly/ui";
import { useHead } from "@solidjs/web";
import { createRootRoute, Link, Outlet } from "@tanstack/solid-router";
import { SiteFooter } from "../components/SiteFooter";
import { SiteHeader } from "../components/SiteHeader";
import { INES_PROFILE, SITE_META } from "../data/content";
import { getAppUrl, getSiteOrigin } from "../lib/env";
import "../styles/app.css";

export const Route = createRootRoute({
  component: RootLayout,
  notFoundComponent: NotFoundView,
});

function RootLayout() {
  const origin = getSiteOrigin();
  const appUrl = getAppUrl();

  const globalJsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "EducationalOrganization",
        "@id": `${origin}/#organization`,
        name: SITE_META.name,
        url: origin,
        description: SITE_META.description,
        sameAs: [SITE_META.instagramUrl, SITE_META.youtubeUrl, appUrl],
      },
      {
        "@type": "Person",
        "@id": `${origin}/#ines`,
        name: INES_PROFILE.name,
        jobTitle: "Mandarin Chinese Tutor & Founder",
        description: INES_PROFILE.bio,
        homeLocation: {
          "@type": "Place",
          name: INES_PROFILE.origin,
        },
        worksFor: {
          "@id": `${origin}/#organization`,
        },
        sameAs: [SITE_META.instagramUrl, SITE_META.youtubeUrl],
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
  return (
    <section class="bc-notfound">
      <BobaMascot mood="curious" size={132} label="Curious Bubbly Chinese boba mascot" />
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
        <Link
          id="notfound-book-link"
          to="/book"
          class={buttonClasses({ variant: "secondary", size: "md" })}
        >
          Book a Free Call
        </Link>
      </div>
    </section>
  );
}
