import { SignedInPage } from "@bubblychinese/portal-ui";
import { createFileRoute } from "@tanstack/solid-router";
import { LessonOverview } from "../components/LessonOverview";

export const Route = createFileRoute("/lessons/")({
  component: () => (
    <SignedInPage portal="admin" title="Lessons" path="/lessons">
      {() => <LessonOverview />}
    </SignedInPage>
  ),
});
