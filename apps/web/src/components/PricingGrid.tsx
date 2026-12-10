import { Badge, type BadgeTone, buttonClasses, Card } from "@bubblychinese/ui";
import { For, Show } from "solid-js";
import { PRICING_TIERS, type PricingTier } from "../data/content";
import { getCalendlyUrl } from "../lib/env";

export interface PricingGridProps {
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
  return `Book ${tier.name}`;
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
        <a
          id={`${prefix()}-calendly-${tier.id}`}
          href={getCalendlyUrl(tier.id)}
          target="_blank"
          rel="noopener noreferrer"
          class={buttonClasses({
            variant: tier.id === "consultation" ? "coral" : "secondary",
            size: "md",
            class: "bc-btn--full",
          })}
        >
          <span>{ctaLabel(tier)}</span>
          <span aria-hidden="true">↗</span>
        </a>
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
          id={`${prefix()}-calendly-${tier.id}`}
          href={getCalendlyUrl(tier.id)}
          target="_blank"
          rel="noopener noreferrer"
          class={buttonClasses({
            variant: tier.highlighted ? "coral" : "secondary",
            size: "md",
            class: "bc-btn--full",
          })}
        >
          <span>{ctaLabel(tier)}</span>
          <span aria-hidden="true">↗</span>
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
        <div class="bc-pricing__packages-grid">
          <For each={PACKAGE_TIERS}>{(tier) => renderPackageCard(tier)}</For>
        </div>
      </div>

      <p class="bc-pricing__footer-note">
        Pay only after confirming your schedule via <strong>PayPal</strong>, <strong>Wise</strong>,
        or <strong>Taiwan bank transfer</strong>.
      </p>
    </div>
  );
}
