import { SignedInPage } from "@bubblychinese/ui/portal";
import { createFileRoute } from "@tanstack/solid-router";
import { CalendarPanel } from "../components/CalendarPanel";
import { HoursForm } from "../components/HoursForm";
import { ZoomPanel } from "../components/ZoomPanel";

export const Route = createFileRoute("/hours")({
  component: () => (
    <SignedInPage portal="admin" title="Hours" path="/hours">
      {() => (
        <>
          <CalendarPanel />
          <ZoomPanel />
          <HoursForm />
        </>
      )}
    </SignedInPage>
  ),
});
