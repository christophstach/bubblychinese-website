import { Badge, buttonClasses, Card } from "@bubbly/ui";
import { Link } from "@tanstack/solid-router";
import { For, Show } from "solid-js";
import { PRICING_TIERS, type PricingTier } from "../data/content";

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

  const renderTierCard = (tier: PricingTier) => (
    <Card
      variant={tier.highlighted ? "highlighted" : "elevated"}
      interactive
      class="flex h-full flex-col justify-between"
    >
      <div>
        <div class="flex items-start justify-between gap-3">
          <div>
            <h3 class="font-serif text-xl font-semibold text-ink sm:text-2xl">{tier.name}</h3>
            <Show when={tier.duration}>
              {(duration) => (
                <p class="mt-1 font-sans text-xs font-semibold uppercase tracking-[0.12em] text-caramel-dark">
                  {duration()}
                </p>
              )}
            </Show>
            <Show when={tier.validity}>
              {(validity) => (
                <p class="mt-1 font-sans text-xs font-medium text-ink-secondary">{validity()}</p>
              )}
            </Show>
          </div>
          <Show when={tier.badge}>
            {(badge) => <Badge tone={tier.highlighted ? "coral" : "caramel"}>{badge()}</Badge>}
          </Show>
        </div>

        <div class="mt-5 flex items-baseline gap-2">
          <span class="font-serif text-4xl font-semibold tracking-tight text-ink">
            {formatPrice(tier)}
          </span>
          <Show when={tier.priceNote}>
            {(note) => <span class="font-sans text-sm text-ink-secondary">{note()}</span>}
          </Show>
        </div>

        <Show when={tier.totalUsd !== undefined}>
          <p class="mt-1 font-sans text-xs font-medium text-ink-muted">
            Total package: ${tier.totalUsd} USD
          </p>
        </Show>

        <Show when={tier.subtitle}>
          {(subtitle) => (
            <p class="mt-3 font-sans text-sm leading-relaxed text-ink-secondary">{subtitle()}</p>
          )}
        </Show>

        <ul class="mt-6 space-y-2.5 border-t border-border/80 pt-5 font-sans text-sm text-ink-secondary">
          <For each={tier.features}>
            {(feature) => (
              <li class="flex items-start gap-2.5">
                <svg
                  class="mt-0.5 h-4 w-4 shrink-0 text-caramel-dark"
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

      <div class="mt-7 pt-2">
        <Link
          id={`${prefix()}-cta-${tier.id}`}
          to="/book"
          search={{ plan: tier.id }}
          class={buttonClasses({
            variant: tier.highlighted
              ? "coral"
              : tier.id === "consultation"
                ? "primary"
                : "secondary",
            size: "md",
            class: "w-full",
          })}
        >
          {ctaLabel(tier)}
        </Link>
      </div>
    </Card>
  );

  return (
    <div class="space-y-8">
      <div>
        <p class="editorial-eyebrow mb-4">Start Here</p>
        <div class="grid gap-6 md:grid-cols-2">
          <For each={INTRO_TIERS}>{(tier) => renderTierCard(tier)}</For>
        </div>
      </div>

      <div>
        <p class="editorial-eyebrow mb-4">1-on-1 Lesson Packages</p>
        <div class="grid gap-6 lg:grid-cols-3">
          <For each={PACKAGE_TIERS}>{(tier) => renderTierCard(tier)}</For>
        </div>
      </div>
    </div>
  );
}
