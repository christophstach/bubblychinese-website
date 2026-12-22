import { Show } from "solid-js";
import { portalClient } from "./client";
import { createPrivate } from "./private";
import { Unavailable } from "./SignedInPage";

export function ProfileView() {
  const profile = createPrivate(portalClient.profile);
  return (
    <Show
      when={profile.value()}
      fallback={<Unavailable status={profile.status()} retry={profile.refresh} />}
    >
      {(current) => (
        <dl class="bc-portal-facts">
          <div>
            <dt>Name</dt>
            <dd>{current().name}</dd>
          </div>
          <div>
            <dt>Email</dt>
            <dd>{current().email}</dd>
          </div>
        </dl>
      )}
    </Show>
  );
}
