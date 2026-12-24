import { SignedInPage } from "@bubblychinese/portal-ui";
import { createFileRoute } from "@tanstack/solid-router";
import { LessonOverview } from "../components/LessonOverview";

export const Route = createFileRoute("/lessons/")({
  component: () => (
    <SignedInPage
      portal="admin"
      title="Lessons"
      path="/lessons"
      action={{ id: "lessons-new", href: "/lessons/new", label: "Book a lesson" }}
    >
      {() => <LessonOverview />}
    </SignedInPage>
  ),
});
