import { BobaMascot } from "@bubblychinese/ui";
import { Link } from "@tanstack/solid-router";
import { SITE_META } from "../data/content";
import { getAppUrl, getMembersUrl } from "../lib/env";

const COPYRIGHT_YEAR = 2026;

export function SiteFooter() {
  const appUrl = getAppUrl();
  const membersUrl = getMembersUrl();

  return (
    <footer class="bc-footer">
      <div class="bc-container bc-footer__inner">
        <div class="bc-footer__top">
          <div>
            <Link id="footer-brand-link" to="/" class="bc-footer__brand">
              <span class="bc-footer__brand-avatar">
                <BobaMascot mood="happy" size={32} />
              </span>
              <span class="bc-footer__brand-name">{SITE_META.name}</span>
            </Link>
            <p class="bc-footer__tagline">Fun 1-on-1 online Mandarin with Ines · From Taiwan</p>
          </div>

          <div class="bc-footer__nav-groups">
            <nav aria-label="Footer pages" class="bc-footer__links">
              <Link id="footer-link-classes" to="/classes" class="bc-footer__link">
                Classes
              </Link>
              <Link id="footer-link-pricing" to="/pricing" class="bc-footer__link">
                Pricing
              </Link>
              <Link id="footer-link-about" to="/about" class="bc-footer__link">
                About
              </Link>
              <a id="footer-link-signin" href={membersUrl} class="bc-footer__link">
                Sign in
              </a>
            </nav>

            <nav aria-label="Footer social and app links" class="bc-footer__links">
              <a
                id="footer-link-instagram"
                href={SITE_META.instagramUrl}
                target="_blank"
                rel="noopener noreferrer"
                class="bc-footer__link"
              >
                Instagram
              </a>
              <a
                id="footer-link-youtube"
                href={SITE_META.youtubeUrl}
                target="_blank"
                rel="noopener noreferrer"
                class="bc-footer__link"
              >
                YouTube
              </a>
              <a
                id="footer-link-linkedin"
                href={SITE_META.linkedinRecommendationsUrl}
                target="_blank"
                rel="noopener noreferrer"
                class="bc-footer__link"
              >
                LinkedIn
              </a>
              <a
                id="footer-link-app"
                href={appUrl}
                target="_blank"
                rel="noopener noreferrer"
                class="bc-footer__link bc-footer__link--accent"
              >
                <span>Learning App</span>
                <span aria-hidden="true">↗</span>
              </a>
            </nav>
          </div>
        </div>

        <div class="bc-footer__bottom">
          <p>
            © {COPYRIGHT_YEAR} {SITE_META.name}
          </p>
          <div class="bc-footer__legal">
            <Link id="footer-link-privacy" to="/privacy" class="bc-footer__link">
              Privacy Policy
            </Link>
            <Link id="footer-link-imprint" to="/imprint" class="bc-footer__link">
              Imprint
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
}
