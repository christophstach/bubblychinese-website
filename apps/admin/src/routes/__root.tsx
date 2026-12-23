import { PHRASES, SignedOutPage } from "@bubblychinese/portal-ui";
import { createRootRoute, Outlet } from "@tanstack/solid-router";

import "../app.css";

export const Route = createRootRoute({
  component: Outlet,
  notFoundComponent: NotFound,
  errorComponent: ErrorPage,
});

function NotFound() {
  return (
    <SignedOutPage title="We couldn’t find that page" phrase={PHRASES.lost}>
      <p class="bc-portal-form__links">
        <a id="notfound-home-link" href="/">
          Go to your students
        </a>
      </p>
    </SignedOutPage>
  );
}

function ErrorPage() {
  return (
    <SignedOutPage title="Something went wrong" phrase={PHRASES.noWorries}>
      <p>This page didn’t load properly. Opening it again usually helps.</p>
      <p class="bc-portal-form__links">
        <a id="error-home-link" href="/">
          Go to your students
        </a>
      </p>
    </SignedOutPage>
  );
}
