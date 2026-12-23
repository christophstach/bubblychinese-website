import { ProfileView, SignedInPage } from "@bubblychinese/portal-ui";
import { MyPackages } from "../components/MyPackages";
import { createFileRoute } from "@tanstack/solid-router";

const bookingUrl =
  (import.meta.env.VITE_SITE_URL ?? "https://bubblychinese.academy").replace(/\/+$/u, "") +
  "/pricing";

export const Route = createFileRoute("/")({
  component: () => (
    <SignedInPage portal="members" title="Your profile" path="/">
      {() => (
        <>
          <ProfileView />
          <section class="bc-portal-section" aria-labelledby="profile-lessons">
            <h2 id="profile-lessons">Lessons</h2>
            <MyPackages />
            <p>
              For now, you book lessons on the academy website.{" "}
              <a id="profile-booking-link" href={bookingUrl}>
                See lessons and prices
              </a>
            </p>
          </section>
        </>
      )}
    </SignedInPage>
  ),
});
