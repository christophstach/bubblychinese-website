import { SignedInPage } from "@bubblychinese/portal-ui";
import { createFileRoute } from "@tanstack/solid-router";
import { LessonDetail } from "../components/LessonDetail";

export const Route = createFileRoute("/lessons/$id")({
  component: LessonPage,
});

function LessonPage() {
  const params = Route.useParams();
  return (
    <SignedInPage
      portal="admin"
      title="Lesson"
      path="/lessons"
      back={{ id: "lesson-back", href: "/lessons", label: "All lessons" }}
    >
      {() => <LessonDetail id={params().id} />}
    </SignedInPage>
  );
}
