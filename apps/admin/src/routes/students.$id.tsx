import { SignedInPage } from "@bubblychinese/ui/portal";
import { createFileRoute } from "@tanstack/solid-router";
import { StudentDetail } from "../components/StudentDetail";

export const Route = createFileRoute("/students/$id")({
  component: StudentPage,
});

function StudentPage() {
  const params = Route.useParams();
  return (
    <SignedInPage
      portal="admin"
      title="Student"
      path="/students"
      back={{ id: "student-back", href: "/students", label: "All students" }}
    >
      {() => <StudentDetail id={params().id} />}
    </SignedInPage>
  );
}
