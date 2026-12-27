import { createCached, expiryText } from "@bubblychinese/portal";
import { Notice } from "@bubblychinese/ui";
import { portalClient } from "@bubblychinese/portal/client";
import { For, Show } from "solid-js";

// Tells a student in time which lessons can soon no longer be booked.
export function ExpiryNotice() {
  const expiring = createCached(["expiring"], portalClient.expiring);
  const entries = () => expiring.value() ?? [];
  return (
    <Show when={entries().length > 0}>
      <Notice tone="waiting">
        <For each={entries()}>
          {(entry) => (
            <p>
              {expiryText(entry)}
              <Show when={entry.late}>
                {" It’s too late to book online, so ask Ines for a time."}
              </Show>
            </p>
          )}
        </For>
        <Show when={entries().some(({ late }) => !late)}>
          <p>
            <a id="expiry-book-link" href="/book">
              Find a time
            </a>{" "}
            or ask Ines if none suits you.
          </p>
        </Show>
      </Notice>
    </Show>
  );
}
