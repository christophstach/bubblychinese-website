import { SignedInPage } from "@bubblychinese/portal-ui";
import { createFileRoute } from "@tanstack/solid-router";
import { Today } from "../components/Today";

export const Route = createFileRoute("/")({
  component: () => (
    <SignedInPage portal="admin" title="Today" path="/">
      {() => <Today />}
    </SignedInPage>
  ),
});
