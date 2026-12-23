import { SignedInPage } from "@bubblychinese/portal-ui";
import { createFileRoute } from "@tanstack/solid-router";
import { HoursForm } from "../components/HoursForm";

export const Route = createFileRoute("/hours")({
  component: () => (
    <SignedInPage portal="admin" title="Hours" path="/hours">
      {() => <HoursForm />}
    </SignedInPage>
  ),
});
