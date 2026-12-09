import { BobaMascot, buttonClasses } from "@bubbly/ui";
import { Link } from "@tanstack/solid-router";
import { createEffect, createSignal, For, Show } from "solid-js";
import { SITE_META } from "../data/content";
import { getAppUrl } from "../lib/env";

interface NavItem {
  readonly id: string;
  readonly label: string;
  readonly to: "/" | "/courses" | "/about" | "/pricing";
}

const NAV_ITEMS: readonly NavItem[] = [
  { id: "home", label: "Home", to: "/" },
  { id: "courses", label: "Courses", to: "/courses" },
  { id: "about", label: "About", to: "/about" },
  { id: "pricing", label: "Pricing", to: "/pricing" },
];

export function SiteHeader() {
  const [mobileOpen, setMobileOpen] = createSignal(false);
  const appUrl = getAppUrl();

  createEffect(
    () => mobileOpen(),
    (isOpen) => {
      if (!isOpen || typeof document === "undefined") {
        return;
      }

      const handleKeyDown = (event: KeyboardEvent) => {
        if (event.key === "Escape") {
          setMobileOpen(false);
        }
      };

      document.addEventListener("keydown", handleKeyDown);
      return () => {
        document.removeEventListener("keydown", handleKeyDown);
      };
    },
  );

  const closeMobile = () => setMobileOpen(false);

  return (
    <header class="sticky top-0 z-40 border-b border-border/80 bg-cream/90 backdrop-blur-md">
      <div class="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-3.5 sm:px-6 lg:px-8">
        <Link
          id="header-brand-link"
          to="/"
          onClick={closeMobile}
          class="group inline-flex items-center gap-2.5 rounded-full pr-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-coral-dark"
        >
          <span class="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-surface shadow-xs ring-1 ring-border transition-transform duration-200 group-hover:-rotate-3">
            <BobaMascot mood="waving" size={32} />
          </span>
          <span class="whitespace-nowrap font-serif text-lg font-semibold tracking-tight text-ink sm:text-xl">
            {SITE_META.name}
          </span>
        </Link>

        <nav aria-label="Main navigation" class="hidden items-center gap-1 lg:flex">
          <For each={NAV_ITEMS}>
            {(item) => (
              <Link
                id={`nav-link-${item.id}`}
                to={item.to}
                activeOptions={{ exact: item.to === "/" }}
                activeProps={{
                  class: "bg-cream-muted text-ink font-semibold",
                }}
                class="rounded-full px-4 py-2 font-sans text-sm font-medium text-ink-secondary transition-colors duration-150 hover:bg-cream-muted/70 hover:text-ink"
              >
                {item.label}
              </Link>
            )}
          </For>

          <a
            id="nav-link-learning-app"
            href={appUrl}
            target="_blank"
            rel="noopener noreferrer"
            class="inline-flex items-center gap-1.5 rounded-full px-4 py-2 font-sans text-sm font-medium text-ink-secondary transition-colors duration-150 hover:bg-cream-muted/70 hover:text-ink"
          >
            <span>Learning App</span>
            <svg
              class="h-3.5 w-3.5 text-caramel-dark"
              viewBox="0 0 16 16"
              fill="none"
              aria-hidden="true"
            >
              <path
                d="M5 11L11 5M11 5H6.5M11 5V9.5"
                stroke="currentColor"
                stroke-width="1.6"
                stroke-linecap="round"
                stroke-linejoin="round"
              />
            </svg>
          </a>
        </nav>

        <div class="flex shrink-0 items-center gap-2.5">
          <span class="hidden sm:inline-flex">
            <Link
              id="header-cta-book"
              to="/book"
              class={buttonClasses({
                variant: "coral",
                size: "sm",
                class: "whitespace-nowrap",
              })}
            >
              Book Free Call
            </Link>
          </span>

          <button
            id="mobile-menu-toggle"
            type="button"
            aria-expanded={mobileOpen() ? "true" : "false"}
            aria-controls="mobile-nav-drawer"
            aria-label={mobileOpen() ? "Close navigation menu" : "Open navigation menu"}
            onClick={() => setMobileOpen((open) => !open)}
            class="inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-full border border-border bg-surface text-ink transition-colors duration-150 hover:bg-cream-muted lg:hidden"
          >
            <Show
              when={mobileOpen()}
              fallback={
                <svg class="h-5 w-5" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path
                    d="M4 7H20M4 12H20M4 17H20"
                    stroke="currentColor"
                    stroke-width="2"
                    stroke-linecap="round"
                  />
                </svg>
              }
            >
              <svg class="h-5 w-5" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path
                  d="M6 6L18 18M18 6L6 18"
                  stroke="currentColor"
                  stroke-width="2"
                  stroke-linecap="round"
                />
              </svg>
            </Show>
          </button>
        </div>
      </div>

      <Show when={mobileOpen()}>
        <div
          id="mobile-nav-drawer"
          class="border-t border-border bg-surface px-5 py-5 shadow-lg lg:hidden"
        >
          <nav aria-label="Mobile navigation" class="mx-auto flex max-w-6xl flex-col gap-1.5">
            <For each={NAV_ITEMS}>
              {(item) => (
                <Link
                  id={`mobile-nav-link-${item.id}`}
                  to={item.to}
                  activeOptions={{ exact: item.to === "/" }}
                  activeProps={{
                    class: "bg-cream-muted text-ink font-semibold",
                  }}
                  onClick={closeMobile}
                  class="flex min-h-11 items-center rounded-2xl px-4 py-2.5 font-sans text-base font-medium text-ink-secondary transition-colors duration-150 hover:bg-cream-muted hover:text-ink"
                >
                  {item.label}
                </Link>
              )}
            </For>

            <a
              id="mobile-nav-link-learning-app"
              href={appUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={closeMobile}
              class="flex min-h-11 items-center justify-between rounded-2xl px-4 py-2.5 font-sans text-base font-medium text-ink-secondary transition-colors duration-150 hover:bg-cream-muted hover:text-ink"
            >
              <span>Learning App</span>
              <svg
                class="h-4 w-4 text-caramel-dark"
                viewBox="0 0 16 16"
                fill="none"
                aria-hidden="true"
              >
                <path
                  d="M5 11L11 5M11 5H6.5M11 5V9.5"
                  stroke="currentColor"
                  stroke-width="1.6"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                />
              </svg>
            </a>

            <div class="mt-3 border-t border-border pt-4">
              <Link
                id="mobile-nav-cta-book"
                to="/book"
                onClick={closeMobile}
                class={buttonClasses({
                  variant: "coral",
                  size: "md",
                  class: "w-full",
                })}
              >
                Book Free 30-Min Call
              </Link>
            </div>
          </nav>
        </div>
      </Show>
    </header>
  );
}
