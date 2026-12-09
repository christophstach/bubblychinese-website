import { BobaMascot, buttonClasses } from "@bubblychinese/ui";
import { Link, useLocation } from "@tanstack/solid-router";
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
  const location = useLocation();
  const appUrl = getAppUrl();

  let headerRef: HTMLElement | undefined = undefined;
  let menuButtonRef: HTMLButtonElement | undefined = undefined;

  createEffect(
    () => location().pathname,
    () => {
      setMobileOpen(false);
    },
  );

  createEffect(
    () => mobileOpen(),
    (isOpen) => {
      if (!isOpen || typeof document === "undefined") {
        return;
      }

      const handleKeyDown = (event: KeyboardEvent) => {
        if (event.key === "Escape") {
          setMobileOpen(false);
          menuButtonRef?.focus();
        }
      };

      const handlePointerDown = (event: PointerEvent) => {
        const target = event.target;
        if (headerRef && target instanceof Node && !headerRef.contains(target)) {
          setMobileOpen(false);
        }
      };

      document.addEventListener("keydown", handleKeyDown);
      document.addEventListener("pointerdown", handlePointerDown);
      return () => {
        document.removeEventListener("keydown", handleKeyDown);
        document.removeEventListener("pointerdown", handlePointerDown);
      };
    },
  );

  const closeMobile = () => setMobileOpen(false);

  return (
    <header
      ref={(el) => {
        headerRef = el;
      }}
      class="bc-header"
    >
      <div class="bc-container bc-header__inner">
        <Link id="header-brand-link" to="/" onClick={closeMobile} class="bc-header__brand">
          <span class="bc-header__brand-avatar">
            <BobaMascot mood="waving" size={32} />
          </span>
          <span class="bc-header__brand-name">{SITE_META.name}</span>
        </Link>

        <nav aria-label="Main navigation" class="bc-header__nav">
          <For each={NAV_ITEMS}>
            {(item) => (
              <Link
                id={`nav-link-${item.id}`}
                to={item.to}
                activeOptions={{ exact: item.to === "/" }}
                activeProps={{
                  class: "bc-header__nav-link--active",
                }}
                class="bc-header__nav-link"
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
            class="bc-header__nav-link"
          >
            <span>Learning App</span>
            <svg class="bc-header__nav-icon" viewBox="0 0 16 16" fill="none" aria-hidden="true">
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

        <div class="bc-header__actions">
          <span class="bc-header__desktop-cta">
            <Link
              id="header-cta-book"
              to="/book"
              class={buttonClasses({
                variant: "coral",
                size: "sm",
                class: "bc-btn--nowrap",
              })}
            >
              Book Free Call
            </Link>
          </span>

          <button
            ref={(el) => {
              menuButtonRef = el;
            }}
            id="mobile-menu-toggle"
            type="button"
            aria-expanded={mobileOpen() ? "true" : "false"}
            aria-controls="mobile-nav-drawer"
            aria-label={mobileOpen() ? "Close navigation menu" : "Open navigation menu"}
            onClick={() => setMobileOpen((open) => !open)}
            class="bc-header__menu-btn"
          >
            <Show
              when={mobileOpen()}
              fallback={
                <svg
                  class="bc-header__menu-icon"
                  viewBox="0 0 24 24"
                  fill="none"
                  aria-hidden="true"
                >
                  <path
                    d="M4 7H20M4 12H20M4 17H20"
                    stroke="currentColor"
                    stroke-width="2"
                    stroke-linecap="round"
                  />
                </svg>
              }
            >
              <svg class="bc-header__menu-icon" viewBox="0 0 24 24" fill="none" aria-hidden="true">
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
        <div id="mobile-nav-drawer" class="bc-header__drawer">
          <nav aria-label="Mobile navigation" class="bc-container bc-header__drawer-nav">
            <For each={NAV_ITEMS}>
              {(item) => (
                <Link
                  id={`mobile-nav-link-${item.id}`}
                  to={item.to}
                  activeOptions={{ exact: item.to === "/" }}
                  activeProps={{
                    class: "bc-header__drawer-link--active",
                  }}
                  onClick={closeMobile}
                  class="bc-header__drawer-link"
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
              class="bc-header__drawer-link"
            >
              <span>Learning App</span>
              <svg
                class="bc-header__drawer-icon"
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

            <div class="bc-header__drawer-cta">
              <Link
                id="mobile-nav-cta-book"
                to="/book"
                onClick={closeMobile}
                class={buttonClasses({
                  variant: "coral",
                  size: "md",
                  class: "bc-btn--full",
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
