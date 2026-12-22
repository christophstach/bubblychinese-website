import { RecoverForm, PHRASES, SignedOutPage } from "@bubblychinese/portal-ui";
import { createFileRoute } from "@tanstack/solid-router";

export const Route = createFileRoute("/recover")({
  component: () => (
    <SignedOutPage title="Reset your password" phrase={PHRASES.noWorries}>
      <RecoverForm portal="members" />
    </SignedOutPage>
  ),
});
