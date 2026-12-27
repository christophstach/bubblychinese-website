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
import { createEffect, createMemo, createSignal, onSettled, Show } from "solid-js";
import { adminClient } from "../client";
import { OneTimeLink } from "./OneTimeLink";

const DELIVERY: Record<InvitationStatus["delivery"], string> = {
  queued: "The email is on its way.",
  sent: "The email was sent.",
  failed: "The email couldn’t be sent.",
  cancelled: "",
};
// How often the page asks about an email that waits, and for how long.
const LOOK_AGAIN_MS = 10_000;
const WATCH_MS = 3 * 60_000;
const date = (time: number) => new Intl.DateTimeFormat("en-GB", { dateStyle: "long" }).format(time);

export function InvitationPanel(props: {
  studentId: string;
  email: string;
  onAccepted: () => void;
}) {
  const history = createCached(["invitations", props.studentId], (signal) =>
    adminClient.invitations(props.studentId, signal),
  );
  const [issued, setIssued] = createSignal<IssuedInvitation>();
  const [problem, setProblem] = createSignal<string>();
  const { busy, run } = createTask();
  const latest = () =>
    history.value()?.find((entry) => entry.state === "open" || entry.state === "expired");
  // Only the ID, so that an equal answer starts nothing anew.
  const waiting = createMemo(() => {
    const invitation = latest();
    return invitation?.state === "open" && invitation.delivery === "queued"
      ? invitation.id
      : undefined;
  });
  createEffect(
    () => waiting(),
    (id) => {
      if (id === undefined) return;
      const since = Date.now();
      let timer: ReturnType<typeof setTimeout> | undefined;
      let left = false;
      // Waits for each answer, so slow ones don't cancel each other.
      const next = () => {
        if (Date.now() - since >= WATCH_MS) return;
        timer = setTimeout(() => {
          void history.reload().then(() => {
            if (!left) next();
          });
        }, LOOK_AGAIN_MS);
      };
      next();
      return () => {
        left = true;
        clearTimeout(timer);
      };
    },
  );
  // The looks above end after a while, and the email can still fail later.
  const look = () => {
    if (waiting() !== undefined) void history.reload();
  };
  onSettled(() => {
    window.addEventListener("focus", look);
    return () => {
      window.removeEventListener("focus", look);
    };
  });
  const accepted = createMemo(
    () => history.value()?.some((entry) => entry.state === "accepted") ?? false,
  );
  createEffect(
    () => accepted(),
    (isAccepted) => {
      if (isAccepted) props.onAccepted();
    },
  );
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
  // What became of the email. A failed one also names the way out.
  const emailStatus = (delivery: InvitationStatus["delivery"]) => {
    if (delivery !== "failed") return DELIVERY[delivery];
    return (
      DELIVERY.failed +
      (visibleLink()
        ? " Copy this link and send it to the student."
        : " Send a new invitation to get a link you can copy.")
    );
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
            <Show when={!accepted()} fallback={<p>The student has set up their account.</p>}>
              <form method="post" novalidate onSubmit={submit} class="bc-portal-form__fields">
                <p>We email the student a link to set up their account.</p>
                <TextField
                  name="email"
                  label="Email for signing in"
                  type="email"
                  autocomplete="off"
                  value={props.email}
                  hint="To use Google, the student needs a Google account with this address."
                />
                <SubmitButton busy={busy() && "Sending…"}>Send invitation</SubmitButton>
              </form>
            </Show>
          }
        >
          {(invitation) => (
            <>
              <Show when={invitation().state === "open"}>
                <p aria-live="polite">{emailStatus(invitation().delivery)}</p>
              </Show>
              <Show
                when={visibleLink()}
                fallback={
                  <p>
                    {invitation().state === "open"
                      ? "An invitation for " +
                        invitation().email +
                        " is open until " +
                        date(invitation().expiresAt) +
                        ". Its link can’t be shown again. If it got lost, send a new invitation, and the old link stops working."
                      : "The invitation for " + invitation().email + " has expired."}
                  </p>
                }
              >
                {(current) => (
                  <>
                    <Show when={invitation().delivery !== "failed"}>
                      <p>If the email doesn’t arrive, copy this link and send it to the student.</p>
                    </Show>
                    <OneTimeLink
                      label={"Invitation link for " + invitation().email}
                      link={current().link}
                      expiresAt={current().expiresAt}
                    />
                  </>
                )}
              </Show>
              <div class="bc-portal-actions">
                <button
                  id="invitation-replace"
                  type="button"
                  aria-disabled={busy() ? "true" : undefined}
                  class={buttonClasses({ variant: "secondary", size: "sm" })}
                  onClick={() => void create(invitation().email)}
                >
                  Send a new invitation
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
