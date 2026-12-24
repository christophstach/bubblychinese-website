import { SignedInPage } from "@bubblychinese/portal-ui";
import { createFileRoute } from "@tanstack/solid-router";
import { BookLesson } from "../components/BookLesson";

export const Route = createFileRoute("/book")({
  component: () => (
    <SignedInPage
      portal="members"
      title="Book a lesson"
      path="/lessons"
      back={{ id: "book-back", href: "/lessons", label: "Your lessons" }}
    >
      {() => <BookLesson />}
    </SignedInPage>
  ),
});
