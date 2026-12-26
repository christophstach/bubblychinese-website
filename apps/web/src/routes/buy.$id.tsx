import { findOffer, type Offer } from "@bubblychinese/contracts/offers";
import { createFileRoute, Link, notFound } from "@tanstack/solid-router";
import { Show } from "solid-js";
import { OrderForm } from "../components/OrderForm";
import { getMembersUrl } from "../lib/env";
import { usePageSeo } from "../lib/seo";

export const Route = createFileRoute("/buy/$id")({
  // An unknown package is an error, never another package.
  loader: ({ params }) => {
    // oxlint-disable-next-line typescript/only-throw-error -- the router's own object, which is not an Error
    if (!findOffer(params.id)) throw notFound();
  },
  component: BuyPage,
});

function BuyPage() {
  const params = Route.useParams();
  // Another package starts a new page, so its title and form never belong to the last one.
  return (
    <Show keyed when={findOffer(params().id)}>
      {(offer) => <Buy offer={offer} />}
    </Show>
  );
}

function Buy(props: { offer: Offer }) {
  const name = () => props.offer.lessons + " Classes";
  usePageSeo({
    title: "Buy " + name(),
    description: `Order ${props.offer.lessons} 1-on-1 Mandarin classes with Ines.`,
    path: "/buy/" + props.offer.id,
    noindex: true,
  });
  return (
    <>
      <div class="bc-page-header-wrap bc-buy__header">
        <header class="bc-container">
          <p class="bc-eyebrow">Your package</p>
          <h1 class="bc-page-title">{name()}</h1>
          <p class="bc-page-lead">1-on-1 Mandarin with Ines, on Zoom.</p>
          <p class="bc-buy__back">
            <Link id="buy-back" to="/pricing" class="bc-inline-link">
              Choose another package
            </Link>
          </p>
          <p class="bc-buy__back">
            Already a student?{" "}
            <a id="buy-members" href={getMembersUrl() + "/packages"} class="bc-inline-link">
              Buy your next package in the student portal
            </a>
          </p>
        </header>
      </div>
      <div class="bc-container bc-buy">
        <OrderForm offer={props.offer} />
      </div>
    </>
  );
}
