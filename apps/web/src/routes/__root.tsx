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
    <div class="flex min-h-screen flex-col bg-cream text-ink">
      <a id="skip-to-content" href="#main-content" class="skip-link">
        Skip to main content
      </a>
      <SiteHeader />
      <main id="main-content" tabindex={-1} class="flex-1 focus:outline-none">
        <Outlet />
      </main>
      <SiteFooter />
    </div>
  );
}

function NotFoundView() {
  return (
    <section class="mx-auto flex max-w-2xl flex-col items-center px-6 py-24 text-center">
      <BobaMascot mood="curious" size={132} label="Curious Bubbly Chinese boba mascot" />
      <p class="editorial-eyebrow mt-6">404 · Page Not Found</p>
      <h1 class="mt-3 font-serif text-4xl font-semibold text-ink sm:text-5xl">
        We couldn’t find that page
      </h1>
      <p class="mt-4 max-w-md font-sans text-base leading-relaxed text-ink-secondary">
        The link may have moved, or perhaps it’s a phrase we haven’t covered yet. Let’s head back to
        the homepage.
      </p>
      <div class="mt-8 flex flex-wrap justify-center gap-3">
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
