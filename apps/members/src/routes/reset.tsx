import { ResetForm, PHRASES, SignedOutPage } from "@bubblychinese/portal-ui";
import { createFileRoute } from "@tanstack/solid-router";

export const Route = createFileRoute("/reset")({
  component: () => (
    <SignedOutPage title="Choose a new password" phrase={PHRASES.almost}>
      <ResetForm portal="members" />
    </SignedOutPage>
  ),
});
