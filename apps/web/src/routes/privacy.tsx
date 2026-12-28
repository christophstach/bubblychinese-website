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
      "How Bubbly Chinese handles hosting, package orders, session scheduling with Google Calendar and Zoom, embedded videos, and your privacy rights.",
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
            coaching with Ines. If you have questions about how your data is handled, please reach
            out via Instagram at{" "}
            <a
              id="privacy-instagram-link"
              href={SITE_META.instagramUrl}
              target="_blank"
              rel="noopener noreferrer"
              class="bc-inline-link"
            >
              {SITE_META.instagramHandle}
            </a>{" "}
            or see our{" "}
            <Link id="privacy-imprint-link" to="/imprint" class="bc-inline-link">
              Imprint
            </Link>
            .
          </p>
        </section>

        <section>
          <h2 class="bc-legal__heading">2. Hosting &amp; Technical Logs</h2>
          <p class="bc-legal__text">
            This website is hosted on Cloudflare Workers and designed to be lightweight and
            privacy-friendly. We do not sell personal information, set advertising cookies, or run
            cross-site tracking scripts. Cloudflare may process standard technical network logs
            (such as IP address and request metadata) strictly to deliver pages and protect the
            service from abuse.
          </p>
        </section>

        <section>
          <h2 class="bc-legal__heading">3. Ordering a Package</h2>
          <p class="bc-legal__text">
            When you order a lesson package, we store your name, email address, chosen package and
            payment method in our database at Cloudflare. Ines uses them to send you the payment
            details, record your payment and set up your student account. You pay directly through
            Wise, PayPal or your bank. This website never sees your card or bank details.
          </p>
        </section>

        <section>
          <h2 class="bc-legal__heading">4. Booking Calls &amp; Lessons</h2>
          <p class="bc-legal__text">
            When you{" "}
            <Link
              id="privacy-book-link"
              to="/book/$kind"
              params={{ kind: "call" }}
              class="bc-inline-link"
            >
              book a call or lesson
            </Link>
            , we store your name, email address, timezone, chosen time and what you tell us about
            your goals in our database at Cloudflare. Your name, email address and lesson times also
            go to Ines’s Google Calendar. Google sends you the invitation and any changes by email.
          </p>
        </section>

        <section>
          <h2 class="bc-legal__heading">5. Emails From Us</h2>
          <p class="bc-legal__text">
            We email you an invitation to your student account and, when you ask for it, a link to
            set a new password or help with signing in. Cloudflare sends these emails for us. It
            receives your email address and the content of the email, including the one-time link.
          </p>
        </section>

        <section>
          <h2 class="bc-legal__heading">6. Lessons &amp; Third-Party Services</h2>
          <p class="bc-legal__text">
            Embedded introduction videos use YouTube’s privacy-enhanced mode (
            <code>youtube-nocookie.com</code>) behind a static preview card—no YouTube scripts or
            cookies load unless you explicitly click Play.
          </p>
          <p class="bc-legal__text">
            Calls and lessons take place on Zoom. If we create a separate Zoom room for your
            booking, we tell Zoom only what kind of appointment it is, not your name, your email
            address or what you want to learn.
          </p>
          <p class="bc-legal__text">
            If you join live 1-on-1 classes on Zoom, or visit the{" "}
            <a
              id="privacy-app-link"
              href={appUrl}
              target="_blank"
              rel="noopener noreferrer"
              class="bc-inline-link"
            >
              Bubbly Chinese Academy app
            </a>
            , those external platforms process any information you share under their respective
            privacy policies.
          </p>
        </section>

        <section>
          <h2 class="bc-legal__heading">7. Data Retention &amp; Your Rights</h2>
          <p class="bc-legal__text">
            Information shared when scheduling or attending lessons is kept only as long as
            necessary to coordinate your coaching or meet legal obligations. You may request access
            to, correction of, or deletion of your personal data at any time by contacting us via{" "}
            <a
              id="privacy-rights-instagram-link"
              href={SITE_META.instagramUrl}
              target="_blank"
              rel="noopener noreferrer"
              class="bc-inline-link"
            >
              Instagram ({SITE_META.instagramHandle})
            </a>
            .
          </p>
        </section>
      </div>
    </article>
  );
}
