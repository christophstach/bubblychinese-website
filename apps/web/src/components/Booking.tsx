import { BobaMascot } from "@bubblychinese/ui";
import { createContext, createSignal, For, type ParentProps, Show, useContext } from "solid-js";
import { PRICING_TIERS, type PricingTier } from "../data/content";
import { getCalendlyUrl } from "../lib/env";

type Session = PricingTier["id"] | "class";
const BookingContext = createContext<(session: Session) => boolean>();

interface BookingLinkProps extends ParentProps {
  id: string;
  class: string;
  session?: Session;
  onClick?: () => void;
}

export function BookingLink(props: BookingLinkProps) {
  const open = useContext(BookingContext);
  const session = () => props.session ?? "consultation";

  return (
    <a
      id={props.id}
      href={getCalendlyUrl(session())}
      target="_blank"
      rel="noopener noreferrer"
      aria-haspopup="dialog"
      class={props.class}
      onClick={(event) => {
        props.onClick?.();
        if (
          event.defaultPrevented ||
          event.button !== 0 ||
          event.metaKey ||
          event.ctrlKey ||
          event.altKey ||
          event.shiftKey
        ) {
          return;
        }
        if (open?.(session())) event.preventDefault();
      }}
    >
      {props.children}
    </a>
  );
}

function embedUrl(session: Session) {
  const url = new URL(getCalendlyUrl(session));
  url.searchParams.set("embed_domain", window.location.hostname);
  url.searchParams.set("embed_type", "Inline");
  url.searchParams.set("primary_color", "d8392b");
  url.searchParams.set("text_color", "351f14");
  url.searchParams.set("utm_content", session);
  return url.href;
}

function sessionLabel(tier: PricingTier) {
  if (tier.totalUsd) return `${tier.name} · $${tier.totalUsd} total`;
  return [tier.name, tier.duration, tier.priceUsd ? `$${tier.priceUsd}` : undefined]
    .filter(Boolean)
    .join(" · ");
}

export function BookingProvider(props: ParentProps) {
  const [session, setSession] = createSignal<Session>();
  const options = [
    ...PRICING_TIERS.map((tier) => ({ id: tier.id, label: sessionLabel(tier) })),
    { id: "class" as const, label: "1-on-1 class · 50 mins" },
  ].filter((option) => getCalendlyUrl(option.id).startsWith("https://calendly.com/"));
  let dialog: HTMLDialogElement | undefined;

  function open(selected: Session) {
    // Keep direct navigation for custom booking hosts and browsers without modal dialogs.
    if (!dialog?.showModal || !options.some((option) => option.id === selected)) {
      return false;
    }
    setSession(selected);
    dialog.showModal();
    return true;
  }

  return (
    <BookingContext value={open}>
      {props.children}
      <dialog
        id="booking-dialog"
        ref={(element) => {
          dialog = element;
        }}
        class="bc-booking"
        aria-labelledby="booking-title"
        onClose={() => {
          setSession(undefined);
        }}
      >
        <div class="bc-booking__header">
          <BobaMascot mood="waving" size={48} />
          <h2 id="booking-title">Book with Ines</h2>
          <select
            id="booking-session"
            aria-label="Session type"
            class="bc-booking__session"
            value={session() ?? options[0]?.id}
            onChange={(event) => {
              const value = event.currentTarget.value;
              const selected = options.find((option) => option.id === value);
              if (selected) setSession(selected.id);
            }}
          >
            <For each={options}>
              {(option) => <option value={option.id}>{option.label}</option>}
            </For>
          </select>
          <button
            id="booking-close"
            type="button"
            aria-label="Close booking"
            class="bc-booking__close"
            onClick={() => dialog?.close()}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path
                d="M5 5L19 19M19 5L5 19"
                stroke="currentColor"
                stroke-width="2.5"
                stroke-linecap="round"
              />
            </svg>
          </button>
        </div>
        <Show when={session()} keyed>
          {(selected) => {
            const [loading, setLoading] = createSignal(true);
            return (
              <>
                <div class="bc-booking__calendar">
                  <Show when={loading()}>
                    <output class="bc-booking__loading">Loading available times…</output>
                  </Show>
                  <iframe
                    title="Calendly scheduling calendar"
                    src={embedUrl(selected)}
                    onLoad={() => {
                      setLoading(false);
                    }}
                  />
                </div>
                <div class="bc-booking__footer">
                  <Show when={selected.startsWith("pack-")}>
                    <span>Book your first class here. Arrange the rest with Ines.</span>
                  </Show>
                  <a
                    id="booking-external"
                    class="bc-inline-link"
                    href={getCalendlyUrl(selected)}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Open in Calendly ↗
                  </a>
                </div>
              </>
            );
          }}
        </Show>
      </dialog>
    </BookingContext>
  );
}
