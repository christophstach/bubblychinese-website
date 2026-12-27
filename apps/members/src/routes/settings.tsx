import { Settings, SignedInPage } from "@bubblychinese/ui/portal";
import { createFileRoute } from "@tanstack/solid-router";

export const Route = createFileRoute("/settings")({
  component: () => (
    <SignedInPage portal="members" title="Settings" path="/settings">
      {() => <Settings portal="members" />}
    </SignedInPage>
  ),
});
