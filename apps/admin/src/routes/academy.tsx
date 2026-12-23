import { SignedInPage } from "@bubblychinese/portal-ui";
import { createFileRoute } from "@tanstack/solid-router";
import { PaymentSettings } from "../components/PaymentSettings";

export const Route = createFileRoute("/academy")({
  component: () => (
    <SignedInPage portal="admin" title="Payment details" path="/academy">
      {() => <PaymentSettings />}
    </SignedInPage>
  ),
});
