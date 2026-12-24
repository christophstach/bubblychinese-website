import { SignedInPage } from "@bubblychinese/portal-ui";
import { createFileRoute } from "@tanstack/solid-router";
import { BookForStudent } from "../components/BookForStudent";

// Runs in the browser only, once the session is confirmed.
const chosenStudent = () => new URLSearchParams(window.location.search).get("student");

export const Route = createFileRoute("/lessons/new")({
  component: () => (
    <SignedInPage
      portal="admin"
      title="Book a lesson"
      path="/lessons"
      back={{ id: "book-back", href: "/lessons", label: "All lessons" }}
    >
      {() => <BookForStudent student={chosenStudent()} />}
    </SignedInPage>
  ),
});
