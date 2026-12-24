import { SignedInPage } from "@bubblychinese/portal-ui";
import { createFileRoute } from "@tanstack/solid-router";
import { MyLessons } from "../components/MyLessons";

export const Route = createFileRoute("/lessons")({
  component: () => (
    <SignedInPage
      portal="members"
      title="Your lessons"
      path="/lessons"
      action={{ id: "lessons-book-link", href: "/book", label: "Book a lesson" }}
    >
      {() => <MyLessons />}
    </SignedInPage>
  ),
});
