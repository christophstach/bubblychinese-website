import { Settings, SignedInPage } from "@bubblychinese/portal-ui";
import { createFileRoute } from "@tanstack/solid-router";

export const Route = createFileRoute("/settings")({
  component: () => (
    <SignedInPage portal="members" title="Settings" path="/settings">
      {() => <Settings portal="members" />}
    </SignedInPage>
  ),
});
