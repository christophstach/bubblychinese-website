import { findOffer, totalCents, type Offer } from "@bubblychinese/contracts/offers";
import { createFileRoute, Link, notFound } from "@tanstack/solid-router";
import { Show } from "solid-js";
import { OrderForm } from "../components/OrderForm";
import { usePageSeo } from "../lib/seo";

export const Route = createFileRoute("/buy/$id")({
  // An unknown package is an error, never another package.
  loader: ({ params }) => {
    // The router recognizes its own object here, which is not an Error.
    // oxlint-disable-next-line typescript/only-throw-error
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
    <div class="bc-container bc-container--narrow bc-page-shell bc-buy">
      <header>
        <p class="bc-eyebrow">Your package</p>
        <h1 class="bc-page-title">{name()}</h1>
        <dl class="bc-buy__terms">
          <div>
            <dt>Total</dt>
            <dd>${totalCents(props.offer) / 100} USD</dd>
          </div>
          <div>
            <dt>Per class</dt>
            <dd>${props.offer.lessonCents / 100} for 50 minutes</dd>
          </div>
          <div>
            <dt>Valid for</dt>
            <dd>{props.offer.weeks} weeks from your start date</dd>
          </div>
        </dl>
        <Link id="buy-back" to="/pricing" class="bc-inline-link">
          Choose another package
        </Link>
      </header>
      <OrderForm offer={props.offer} />
    </div>
  );
}
