import { SignedInPage } from "@bubblychinese/portal-ui";
import { createFileRoute } from "@tanstack/solid-router";
import { NewStudent } from "../components/NewStudent";

export const Route = createFileRoute("/students/new")({
  component: () => (
    <SignedInPage portal="admin" title="Add a student" path="/students/new">
      {() => <NewStudent />}
    </SignedInPage>
  ),
});
