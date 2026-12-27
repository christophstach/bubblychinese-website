import { PHRASES, ResetForm, SignedOutPage } from "@bubblychinese/ui/portal";
import { createFileRoute } from "@tanstack/solid-router";

export const Route = createFileRoute("/reset")({
  component: () => (
    <SignedOutPage title="Choose a new password" phrase={PHRASES.almost}>
      <ResetForm portal="members" />
    </SignedOutPage>
  ),
});
