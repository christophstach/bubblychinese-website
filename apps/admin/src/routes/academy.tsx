import { SignedInPage } from "@bubblychinese/ui/portal";
import { createFileRoute } from "@tanstack/solid-router";
import { PaymentSettings } from "../components/PaymentSettings";

export const Route = createFileRoute("/academy")({
  component: () => (
    <SignedInPage
      portal="admin"
      title="Payment details"
      path="/orders"
      back={{ id: "academy-back", href: "/orders", label: "All orders" }}
    >
      {() => <PaymentSettings />}
    </SignedInPage>
  ),
});
