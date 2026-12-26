import { ProfileView, SignedInPage } from "@bubblychinese/portal-ui";
import { buttonClasses } from "@bubblychinese/ui";
import { BuyLink } from "../components/BuyLink";
import { ExpiryNotice } from "../components/ExpiryNotice";
import { MyPackages } from "../components/MyPackages";
import { OpenOrders } from "../components/OpenOrders";
import { createFileRoute } from "@tanstack/solid-router";

export const Route = createFileRoute("/")({
  component: () => (
    <SignedInPage portal="members" title="Your profile" path="/">
      {() => (
        <div class="bc-columns">
          <div class="bc-column bc-column--wide">
            <section class="bc-portal-section" aria-labelledby="profile-lessons">
              <h2 id="profile-lessons">Lessons</h2>
              <ExpiryNotice />
              <MyPackages />
              <div class="bc-portal-actions">
                <a id="profile-book-link" href="/book" class={buttonClasses()}>
                  Book a lesson
                </a>
                <BuyLink id="profile-packages-link" />
              </div>
            </section>
            <OpenOrders />
          </div>
          <div class="bc-column">
            <section class="bc-portal-section" aria-labelledby="profile-details">
              <h2 id="profile-details">Your details</h2>
              <ProfileView />
            </section>
          </div>
        </div>
      )}
    </SignedInPage>
  ),
});
