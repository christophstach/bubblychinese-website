import { PHRASES, SignedOutPage, SignInForm } from "@bubblychinese/ui/portal";
import { createFileRoute } from "@tanstack/solid-router";

export const Route = createFileRoute("/login")({
  component: () => (
    <SignedOutPage title="Sign in" phrase={PHRASES.welcome}>
      <SignInForm portal="members" />
    </SignedOutPage>
  ),
});
