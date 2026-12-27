import { PHRASES, RecoverForm, SignedOutPage } from "@bubblychinese/ui/portal";
import { createFileRoute } from "@tanstack/solid-router";

export const Route = createFileRoute("/recover")({
  component: () => (
    <SignedOutPage title="Reset your password" phrase={PHRASES.noWorries}>
      <RecoverForm portal="members" />
    </SignedOutPage>
  ),
});
