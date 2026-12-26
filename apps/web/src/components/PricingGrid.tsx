import { Badge, type BadgeTone, buttonClasses, Card } from "@bubblychinese/ui";
import { Link } from "@tanstack/solid-router";
import { For, Show } from "solid-js";
import { PRICING_TIERS, type PricingTier } from "../data/content";
import { getMembersUrl } from "../lib/env";

interface PricingGridProps {
  idPrefix?: string;
}

const INTRO_TIERS = PRICING_TIERS.filter(
  (tier) => tier.id === "consultation" || tier.id === "trial",
);
const PACKAGE_TIERS = PRICING_TIERS.filter(
  (tier) => tier.id !== "consultation" && tier.id !== "trial",
);

function formatPrice(tier: PricingTier): string {
  return tier.priceUsd === 0 ? "Free" : `$${tier.priceUsd}`;
}

function ctaLabel(tier: PricingTier): string {
  if (tier.id === "consultation") return "Book Free Call";
  if (tier.id === "trial") return "Book Trial Class";
  return `Buy ${tier.name}`;
}

function packageBadgeTone(tier: PricingTier): BadgeTone {
  if (tier.highlighted) return "coral";
  if (tier.id === "pack-24") return "matcha";
  return "caramel";
}

export function PricingGrid(props: PricingGridProps) {
  const prefix = () => props.idPrefix ?? "pricing";

  const renderIntroCard = (tier: PricingTier) => (
    <Card
      variant="default"
      interactive
      class={[
        "bc-pricing__card",
        "bc-pricing__card--intro",
        tier.id === "consultation" ? "bc-pricing__card--consultation" : undefined,
      ]
        .filter(Boolean)
        .join(" ")}
    >
      <div>
        <div class="bc-pricing__card-top">
          <div>
            <h3 class="bc-pricing__title">{tier.name}</h3>
            <div class="bc-pricing__duration-row">
              <Show when={tier.duration}>
                {(duration) => <p class="bc-pricing__duration">{duration()}</p>}
              </Show>
              <Show when={tier.badge}>{(badge) => <Badge tone="matcha">{badge()}</Badge>}</Show>
            </div>
          </div>
          <span class="bc-pricing__price bc-pricing__price--intro">{formatPrice(tier)}</span>
        </div>

        <Show when={tier.summary}>
          {(summary) => <p class="bc-pricing__summary">{summary()}</p>}
        </Show>
      </div>

      <div class="bc-pricing__cta">
        <Link
          id={`${prefix()}-book-${tier.id}`}
          to="/book/$kind"
          params={{ kind: tier.id === "trial" ? "trial" : "call" }}
          class={buttonClasses({
            variant: tier.id === "consultation" ? "coral" : "secondary",
            size: "md",
            class: "bc-btn--full",
          })}
        >
          {ctaLabel(tier)}
        </Link>
      </div>
    </Card>
  );

  const renderPackageCard = (tier: PricingTier) => (
    <Card
      variant={tier.highlighted ? "highlighted" : "elevated"}
      interactive
      class="bc-pricing__card"
    >
      <div>
        <div class="bc-pricing__card-top">
          <h3 class="bc-pricing__title">{tier.name}</h3>
          <Show when={tier.badge}>
            {(badge) => <Badge tone={packageBadgeTone(tier)}>{badge()}</Badge>}
          </Show>
        </div>

        <div class="bc-pricing__price-row">
          <span class="bc-pricing__price">{formatPrice(tier)}</span>
          <Show when={tier.priceNote}>
            {(note) => <span class="bc-pricing__price-note">{note()}</span>}
          </Show>
        </div>

        <Show when={tier.totalUsd !== undefined && tier.validity !== undefined}>
          <p class="bc-pricing__meta">
            ${tier.totalUsd} total · Valid {tier.validity}
          </p>
        </Show>
      </div>

      <div class="bc-pricing__cta">
        <a
          id={`${prefix()}-buy-${tier.id}`}
          href={"/buy/" + tier.id}
          class={buttonClasses({
            variant: tier.highlighted ? "coral" : "secondary",
            size: "md",
            class: "bc-btn--full",
          })}
        >
          {ctaLabel(tier)}
        </a>
      </div>
    </Card>
  );

  return (
    <div class="bc-pricing">
      <div>
        <h2 class="bc-eyebrow bc-pricing__eyebrow">Start Here</h2>
        <div class="bc-pricing__intro-grid">
          <For each={INTRO_TIERS}>{(tier) => renderIntroCard(tier)}</For>
        </div>
      </div>

      <div>
        <h2 class="bc-eyebrow bc-pricing__eyebrow">1-on-1 Lesson Packages</h2>
        <p class="bc-pricing__students">
          Already a student?{" "}
          <a id={prefix() + "-members"} href={getMembersUrl() + "/packages"} class="bc-inline-link">
            Buy your next package in the student portal
          </a>
        </p>
        <div class="bc-pricing__packages-grid">
          <For each={PACKAGE_TIERS}>{(tier) => renderPackageCard(tier)}</For>
        </div>
      </div>

      <p class="bc-pricing__footer-note">
        Pay for a package with <strong>Wise</strong>, <strong>PayPal</strong> or a{" "}
        <strong>Taiwanese bank transfer</strong>. Ines sends you the payment details after you
        order.
      </p>
    </div>
  );
}
