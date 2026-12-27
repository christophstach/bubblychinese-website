import type { FailureTag, InvitationStatus, IssuedInvitation } from "@bubblychinese/contracts";
import { createCached, failureMessage } from "@bubblychinese/portal";
import {
  buttonClasses,
  createTask,
  Notice,
  readForm,
  SubmitButton,
  TextField,
} from "@bubblychinese/ui";
import { Unavailable } from "@bubblychinese/ui/portal";
import { createSignal, Show } from "solid-js";
import { adminClient } from "../client";
import { OneTimeLink } from "./OneTimeLink";

const DELIVERY: Record<InvitationStatus["delivery"], string> = {
  queued: "We’re also trying to email it.",
  sent: "It was also emailed.",
  failed: "The email couldn’t be delivered, so send the link yourself.",
  cancelled: "",
};
const date = (time: number) => new Intl.DateTimeFormat("en-GB", { dateStyle: "long" }).format(time);

export function InvitationPanel(props: { studentId: string; email: string }) {
  const history = createCached(["invitations", props.studentId], (signal) =>
    adminClient.invitations(props.studentId, signal),
  );
  const [issued, setIssued] = createSignal<IssuedInvitation>();
  const [problem, setProblem] = createSignal<string>();
  const { busy, run } = createTask();
  const latest = () =>
    history.value()?.find((entry) => entry.state === "open" || entry.state === "expired");
  const fail = (failure: FailureTag) => {
    setProblem(
      failureMessage(failure, {
        Validation: "Enter a complete email address.",
        Conflict: "Something changed meanwhile. Check the page and try again.",
      }),
    );
  };
  const create = (email: string) =>
    run(async () => {
      setProblem(undefined);
      const result = await adminClient.invite(props.studentId, email);
      if (result.ok) setIssued(result.value);
      else fail(result.failure);
      await history.refresh();
    });
  const cancel = (id: string) =>
    run(async () => {
      setProblem(undefined);
      const result = await adminClient.cancelInvitation(id);
      if (result.ok) setIssued(undefined);
      else fail(result.failure);
      await history.refresh();
    });
  const submit = (event: SubmitEvent & { currentTarget: HTMLFormElement }) => {
    void create(readForm(event)("email").trim());
  };
  const visibleLink = () => {
    const current = issued();
    return current?.link && current.id === latest()?.id
      ? { link: current.link, expiresAt: current.expiresAt }
      : undefined;
  };
  return (
    <section class="bc-portal-section" aria-labelledby="student-invitation">
      <h2 id="student-invitation">Invitation</h2>
      <Show when={problem()}>{(message) => <Notice tone="problem">{message()}</Notice>}</Show>
      <Show
        when={history.value()}
        fallback={<Unavailable status={history.status()} retry={history.refresh} />}
      >
        <Show
          when={latest()}
          fallback={
            <form method="post" novalidate onSubmit={submit} class="bc-portal-form__fields">
              <p>
                Create a link and send it yourself, for example by WhatsApp. The student opens it to
                set up an account.
              </p>
              <TextField
                name="email"
                label="Email for signing in"
                type="email"
                autocomplete="off"
                value={props.email}
                hint="To use Google, the student needs a Google account with this address."
              />
              <SubmitButton busy={busy() && "Creating…"}>Create invitation link</SubmitButton>
            </form>
          }
        >
          {(invitation) => (
            <>
              <Show
                when={visibleLink()}
                fallback={
                  <p>
                    {invitation().state === "open"
                      ? "An invitation for " +
                        invitation().email +
                        " is open until " +
                        date(invitation().expiresAt) +
                        ". Its link can’t be shown again. If it got lost, create a new one, and the old one stops working."
                      : "The invitation for " + invitation().email + " has expired."}
                  </p>
                }
              >
                {(current) => (
                  <OneTimeLink
                    label={"Invitation link for " + invitation().email}
                    link={current().link}
                    expiresAt={current().expiresAt}
                  />
                )}
              </Show>
              <Show when={invitation().state === "open" && DELIVERY[invitation().delivery]}>
                {(delivery) => <p>{delivery()}</p>}
              </Show>
              <div class="bc-portal-actions">
                <button
                  id="invitation-replace"
                  type="button"
                  aria-disabled={busy() ? "true" : undefined}
                  class={buttonClasses({ variant: "secondary", size: "sm" })}
                  onClick={() => void create(invitation().email)}
                >
                  Create a new link
                </button>
                <button
                  id="invitation-cancel"
                  type="button"
                  aria-disabled={busy() ? "true" : undefined}
                  class="bc-text-button"
                  onClick={() => void cancel(invitation().id)}
                >
                  Cancel invitation
                </button>
              </div>
            </>
          )}
        </Show>
      </Show>
    </section>
  );
}
