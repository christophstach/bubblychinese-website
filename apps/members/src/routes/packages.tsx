import { SignedInPage } from "@bubblychinese/portal-ui";
import { createFileRoute } from "@tanstack/solid-router";
import { BuyPackage } from "../components/BuyPackage";

export const Route = createFileRoute("/packages")({
  component: () => (
    <SignedInPage
      portal="members"
      title="Buy a package"
      path="/"
      back={{ id: "packages-back", href: "/", label: "Your profile" }}
    >
      {() => <BuyPackage />}
    </SignedInPage>
  ),
});
