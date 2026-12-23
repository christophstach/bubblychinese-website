import { SignedInPage } from "@bubblychinese/portal-ui";
import { createFileRoute } from "@tanstack/solid-router";
import { StudentList } from "../components/StudentList";

export const Route = createFileRoute("/")({
  component: () => (
    <SignedInPage portal="admin" title="Students" path="/">
      {() => <StudentList />}
    </SignedInPage>
  ),
});
