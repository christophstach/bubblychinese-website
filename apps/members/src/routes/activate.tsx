import { Activation, PHRASES, SignedOutPage } from "@bubblychinese/portal-ui";
import { createFileRoute } from "@tanstack/solid-router";

export const Route = createFileRoute("/activate")({
  component: () => (
    <SignedOutPage title="Set up your account" phrase={PHRASES.begin}>
      <Activation portal="members" />
    </SignedOutPage>
  ),
});
