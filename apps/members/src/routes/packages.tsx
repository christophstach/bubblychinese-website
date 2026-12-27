import { SignedInPage } from "@bubblychinese/ui/portal";
import { createFileRoute } from "@tanstack/solid-router";
import { BuyPackage } from "../components/BuyPackage";

export const Route = createFileRoute("/packages")({
  component: () => (
    <SignedInPage
      portal="members"
      title="Buy a package"
      path="/"
      back={{ id: "packages-back", href: "/", label: "Home" }}
    >
      {() => <BuyPackage />}
    </SignedInPage>
  ),
});
