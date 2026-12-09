import { Badge, buttonClasses, Card } from "@bubblychinese/ui";
import { Link } from "@tanstack/solid-router";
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
  return `Choose ${tier.name}`;
}

export function PricingGrid(props: PricingGridProps) {
  const prefix = () => props.idPrefix ?? "pricing";

  const renderTierCard = (tier: PricingTier, isIntro = false) => (
    <Card
      variant={tier.highlighted ? "highlighted" : isIntro ? "default" : "elevated"}
      interactive
      class={isIntro ? "bc-pricing__card bc-pricing__card--intro" : "bc-pricing__card"}
    >
      <div>
        <div class="bc-pricing__card-top">
          <div>
            <h3 class="bc-pricing__title">{tier.name}</h3>
            <Show when={tier.duration}>
              {(duration) => <p class="bc-pricing__duration">{duration()}</p>}
            </Show>
            <Show when={tier.validity}>
              {(validity) => <p class="bc-pricing__validity">{validity()}</p>}
            </Show>
          </div>
          <Show when={tier.badge}>
            {(badge) => <Badge tone={tier.highlighted ? "coral" : "caramel"}>{badge()}</Badge>}
          </Show>
        </div>

        <div class="bc-pricing__price-row">
          <span class="bc-pricing__price">{formatPrice(tier)}</span>
          <Show when={tier.priceNote}>
            {(note) => <span class="bc-pricing__price-note">{note()}</span>}
          </Show>
        </div>

        <Show when={tier.totalUsd !== undefined}>
          <p class="bc-pricing__total">Total package: ${tier.totalUsd} USD</p>
        </Show>

        <Show when={tier.subtitle}>
          {(subtitle) => <p class="bc-pricing__subtitle">{subtitle()}</p>}
        </Show>

        <ul class="bc-pricing__features">
          <For each={tier.features}>
            {(feature) => (
              <li class="bc-pricing__feature">
                <svg
                  class="bc-pricing__check-icon"
                  viewBox="0 0 16 16"
                  fill="none"
                  aria-hidden="true"
                >
                  <path
                    d="M3.5 8.5L6.5 11.5L12.5 5"
                    stroke="currentColor"
                    stroke-width="2"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                  />
                </svg>
                <span>{feature}</span>
              </li>
            )}
          </For>
        </ul>
      </div>

      <div class="bc-pricing__cta">
        <a
          id={`${prefix()}-calendly-${tier.id}`}
          href={getCalendlyUrl(tier.id)}
          target="_blank"
          rel="noopener noreferrer"
          class={buttonClasses({
            variant: tier.highlighted
              ? "coral"
              : tier.id === "consultation"
                ? "primary"
                : "secondary",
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
          <For each={INTRO_TIERS}>{(tier) => renderTierCard(tier, true)}</For>
        </div>
      </div>

      <div>
        <h2 class="bc-eyebrow bc-pricing__eyebrow">1-on-1 Lesson Packages</h2>
        <div class="bc-pricing__packages-grid">
          <For each={PACKAGE_TIERS}>{(tier) => renderTierCard(tier)}</For>
        </div>
      </div>

      <p class="bc-pricing__footer-note">
        Not sure which option fits best?{" "}
        <Link id={`${prefix()}-inquiry-footer-link`} to="/book" class="bc-inline-link">
          Send Ines a quick message →
        </Link>
      </p>
    </div>
  );
}
