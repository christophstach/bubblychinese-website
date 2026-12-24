import { createFileRoute } from "@tanstack/solid-router";
import { createSignal, onSettled, Show } from "solid-js";
import { AskInes } from "../components/AskInes";
import { ManageBooking } from "../components/ManageBooking";
import { usePageSeo } from "../lib/seo";

export const Route = createFileRoute("/booking")({ component: BookingPage });

function BookingPage() {
  usePageSeo({
    title: "Your booking",
    description: "See, move or cancel a call or trial lesson with Ines.",
    path: "/booking",
    noindex: true,
  });
  // The server never sees which booking it is.
  const [ready, setReady] = createSignal(false);
  onSettled(() => {
    setReady(true);
  });
  return (
    <>
      <div class="bc-page-header-wrap bc-buy__header">
        <div class="bc-container">
          <h1 class="bc-page-title">Your booking</h1>
        </div>
      </div>
      <div class="bc-container bc-buy">
        <Show
          when={ready()}
          fallback={
            <p>
              Your booking appears here in a moment. If it doesn’t,{" "}
              <AskInes id="booking-ask" text="write to Ines on Instagram" />.
            </p>
          }
        >
          <ManageBooking />
        </Show>
      </div>
    </>
  );
}
