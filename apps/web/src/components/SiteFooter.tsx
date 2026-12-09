import { BobaMascot } from "@bubblychinese/ui";
import { Link } from "@tanstack/solid-router";
import { For } from "solid-js";
import { ALL_COURSES, SITE_META } from "../data/content";
import { getAppUrl } from "../lib/env";

const COPYRIGHT_YEAR = 2026;

export function SiteFooter() {
  const appUrl = getAppUrl();

  return (
    <footer class="bc-footer">
      <div class="bc-container bc-footer__inner">
        <div class="bc-footer__grid">
          <div>
            <Link id="footer-brand-link" to="/" class="bc-footer__brand">
              <span class="bc-footer__brand-avatar">
                <BobaMascot mood="happy" size={38} />
              </span>
              <span class="bc-footer__brand-name">{SITE_META.name}</span>
            </Link>
            <p class="bc-footer__tagline">
              {SITE_META.tagline}. {SITE_META.teachingFormat}.
            </p>
            <p class="bc-footer__origin">Rooted in Taiwan · Taught worldwide</p>
          </div>

          <div>
            <h2 class="bc-footer__heading">Navigation</h2>
            <ul class="bc-footer__list">
              <li>
                <Link id="footer-nav-home" to="/" class="bc-footer__link">
                  Home
                </Link>
              </li>
              <li>
                <Link id="footer-nav-courses" to="/courses" class="bc-footer__link">
                  Courses
                </Link>
              </li>
              <li>
                <Link id="footer-nav-about" to="/about" class="bc-footer__link">
                  About Ines
                </Link>
              </li>
              <li>
                <Link id="footer-nav-pricing" to="/pricing" class="bc-footer__link">
                  Pricing
                </Link>
              </li>
              <li>
                <Link
                  id="footer-nav-book"
                  to="/book"
                  class="bc-footer__link bc-footer__link--accent"
                >
                  Book Free Call
                </Link>
              </li>
            </ul>
          </div>

          <div>
            <h2 class="bc-footer__heading">Courses</h2>
            <ul class="bc-footer__list">
              <For each={ALL_COURSES}>
                {(course) => (
                  <li>
                    <Link
                      id={`footer-course-${course.id}`}
                      to="/courses"
                      hash={course.id}
                      class="bc-footer__link"
                    >
                      {course.title}
                    </Link>
                  </li>
                )}
              </For>
            </ul>
          </div>

          <div>
            <h2 class="bc-footer__heading">Connect &amp; Legal</h2>
            <ul class="bc-footer__list">
              <li>
                <a
                  id="footer-link-instagram"
                  href={SITE_META.instagramUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  class="bc-footer__link"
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
                  class="bc-footer__link"
                >
                  YouTube Channel
                </a>
              </li>
              <li>
                <a
                  id="footer-link-linkedin"
                  href={SITE_META.linkedinRecommendationsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  class="bc-footer__link"
                >
                  LinkedIn Recommendations
                </a>
              </li>
              <li>
                <a
                  id="footer-link-app"
                  href={appUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  class="bc-footer__link"
                >
                  Bubbly Chinese Academy App
                </a>
              </li>
              <li class="bc-footer__divider-item">
                <Link id="footer-link-privacy" to="/privacy" class="bc-footer__link">
                  Privacy Policy
                </Link>
              </li>
              <li>
                <Link id="footer-link-imprint" to="/imprint" class="bc-footer__link">
                  Imprint
                </Link>
              </li>
            </ul>
          </div>
        </div>

        <div class="bc-footer__bottom">
          <p>
            © {COPYRIGHT_YEAR} {SITE_META.name}. All rights reserved.
          </p>
          <p>Warm 1-on-1 Mandarin coaching &amp; calm story-based reading.</p>
        </div>
      </div>
    </footer>
  );
}
