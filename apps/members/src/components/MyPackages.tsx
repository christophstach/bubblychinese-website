import { createCached, PackageList, Unavailable, usable } from "@bubblychinese/portal-ui";
import { portalClient } from "@bubblychinese/portal-ui/client";
import { Show } from "solid-js";

export function MyPackages() {
  const packages = createCached(["packages"], portalClient.packages);
  return (
    <Show
      when={packages.value()}
      fallback={<Unavailable status={packages.status()} retry={packages.refresh} />}
    >
      {(current) => (
        <Show when={current().length > 0} fallback={<p>You have no lesson package yet.</p>}>
          <Show when={current().length > 1}>
            <p>
              You have{" "}
              <strong>
                {usable(current())} {usable(current()) === 1 ? "lesson" : "lessons"}
              </strong>{" "}
              left.
            </p>
          </Show>
          <PackageList packages={current()} />
        </Show>
      )}
    </Show>
  );
}
