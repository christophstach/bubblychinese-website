import type { Introduction } from "@bubblychinese/contracts";
import { createFileRoute, notFound } from "@tanstack/solid-router";
import { createSignal, onSettled, Show } from "solid-js";
import { AskInes } from "../components/AskInes";
import { BookingForm } from "../components/BookingForm";
import { getMembersUrl } from "../lib/env";
import { usePageSeo } from "../lib/seo";
import { VISITS } from "../lib/visit-text";

// Lessons need an account, so they aren't booked here.
const kindOf = (kind: string): Introduction | undefined =>
  kind === "call" || kind === "trial" ? kind : undefined;

export const Route = createFileRoute("/book/$kind")({
  loader: ({ params }) => {
    // The router recognizes its own object here, which is not an Error.
    // oxlint-disable-next-line typescript/only-throw-error
    if (!kindOf(params.kind)) throw notFound();
  },
  component: BookPage,
});

function BookPage() {
  const params = Route.useParams();
  // The other kind starts a new page, so nothing typed or chosen belongs to the last one.
  return (
    <Show keyed when={kindOf(params().kind)}>
      {(kind) => <Book kind={kind} />}
    </Show>
  );
}

function Book(props: { kind: Introduction }) {
  const visit = () => VISITS[props.kind];
  const navigate = Route.useNavigate();
  usePageSeo({
    title: visit().book,
    description: `Choose a time for a ${visit().minutes}-minute ${visit().name} with Ines on Zoom.`,
    path: "/book/" + props.kind,
    noindex: true,
  });
  // The form begins with the timezone of the visitor's device, which only the browser knows.
  const [ready, setReady] = createSignal(false);
  onSettled(() => {
    setReady(true);
  });
  const finish = async (token: string) => {
    // The private link itself, so a reload shows the booking and Back doesn't show the form.
    await navigate({ to: "/booking", hash: token, replace: true });
    document.getElementById("main-content")?.focus();
  };
  return (
    <>
      <div class="bc-page-header-wrap bc-buy__header">
        <header class="bc-container">
          <p class="bc-eyebrow">1-on-1 with Ines</p>
          <h1 class="bc-page-title">{visit().book}</h1>
          <dl class="bc-buy__terms">
            <div>
              <dt>Length</dt>
              <dd>{visit().minutes} minutes on Zoom</dd>
            </div>
            <div>
              <dt>Price</dt>
              <dd>{visit().price}</dd>
            </div>
          </dl>
          <p class="bc-buy__back">
            Already a student?{" "}
            <a id="visit-members" href={getMembersUrl()} class="bc-inline-link">
              Book your lessons in the student portal
            </a>
          </p>
        </header>
      </div>
      <div class="bc-container bc-buy">
        <Show
          when={ready()}
          fallback={
            <p>
              Free times appear here in a moment. If they don’t,{" "}
              <AskInes id="visit-ask" text="write to Ines on Instagram" />.
            </p>
          }
        >
          <BookingForm
            kind={props.kind}
            onBooked={(token) => {
              void finish(token);
            }}
          />
        </Show>
      </div>
    </>
  );
}
