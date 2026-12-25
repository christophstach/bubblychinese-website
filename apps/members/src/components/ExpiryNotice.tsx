import { createCached, expiringSoon, expiryText, Notice } from "@bubblychinese/portal-ui";
import { portalClient } from "@bubblychinese/portal-ui/client";
import { dayAt, detectTimezone } from "@bubblychinese/ui";
import { createMemo, For, Show } from "solid-js";

// Tells a student in time which lessons can soon no longer be booked.
export function ExpiryNotice() {
  const packages = createCached(["packages"], portalClient.packages);
  const terms = createCached(["terms"], portalClient.terms);
  // Packages end with a day where Ines teaches. If that can't be found out, this device's day is
  // better than no notice.
  const timezone = () =>
    terms.value()?.timezone ?? (terms.status() === "failed" ? detectTimezone() : undefined);
  const expiring = createMemo(() => {
    const [list, zone] = [packages.value(), timezone()];
    return list && zone !== undefined ? expiringSoon(list, dayAt(Date.now(), zone)) : [];
  });
  // Ines wants to know about a lesson some time before. Only she can still book these.
  const isLate = (lastDay: string) => {
    const [known, zone] = [terms.value(), timezone()];
    return known !== undefined && zone !== undefined && lastDay < dayAt(known.firstStart, zone);
  };
  return (
    <Show when={expiring().length > 0}>
      <Notice tone="waiting">
        <For each={expiring()}>
          {(entry) => (
            <p>
              {expiryText(entry)}
              <Show when={isLate(entry.lastDay)}>
                {" It’s too late to book online, so ask Ines for a time."}
              </Show>
            </p>
          )}
        </For>
        <Show when={expiring().some(({ lastDay }) => !isLate(lastDay))}>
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
