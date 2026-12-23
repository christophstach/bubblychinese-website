import { ProfileView, SignedInPage } from "@bubblychinese/portal-ui";
import { buttonClasses } from "@bubblychinese/ui";
import { MyPackages } from "../components/MyPackages";
import { PackagesLink } from "../components/PackagesLink";
import { createFileRoute } from "@tanstack/solid-router";

export const Route = createFileRoute("/")({
  component: () => (
    <SignedInPage portal="members" title="Your profile" path="/">
      {() => (
        <>
          <ProfileView />
          <section class="bc-portal-section" aria-labelledby="profile-lessons">
            <h2 id="profile-lessons">Lessons</h2>
            <MyPackages />
            <div class="bc-portal-actions">
              <a id="profile-book-link" href="/book" class={buttonClasses()}>
                Book a lesson
              </a>
              <PackagesLink id="profile-packages-link" />
            </div>
          </section>
        </>
      )}
    </SignedInPage>
  ),
});
