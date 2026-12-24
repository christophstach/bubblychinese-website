import type { ResetLink } from "@bubblychinese/contracts";
import { createTask, failureMessage, Notice } from "@bubblychinese/portal-ui";
import { buttonClasses } from "@bubblychinese/ui";
import { createSignal, Show } from "solid-js";
import { adminClient } from "../client";
import { OneTimeLink } from "./OneTimeLink";

export function ResetPanel(props: { studentId: string }) {
  const [reset, setReset] = createSignal<ResetLink>();
  const [problem, setProblem] = createSignal<string>();
  const { busy, run } = createTask();
  const create = () =>
    run(async () => {
      setProblem(undefined);
      const result = await adminClient.resetLink(props.studentId);
      if (result.ok) setReset(result.value);
      else
        setProblem(
          failureMessage(result.failure, {
            Conflict:
              "This student has no password and signs in with Google, so there is nothing to reset.",
          }),
        );
    });
  return (
    <section class="bc-portal-section" aria-labelledby="student-password">
      <h2 id="student-password">Forgotten password</h2>
      <p>Create a link and send it yourself. The student opens it to choose a new password.</p>
      <Show when={problem()}>{(message) => <Notice tone="problem">{message()}</Notice>}</Show>
      <Show when={reset()}>
        {(current) => (
          <OneTimeLink
            label="Password reset link"
            link={current().link}
            expiresAt={current().expiresAt}
          />
        )}
      </Show>
      <div class="bc-portal-actions">
        <button
          id="reset-create"
          type="button"
          aria-disabled={busy() ? "true" : undefined}
          class={buttonClasses({ variant: "secondary", size: "sm" })}
          onClick={() => void create()}
        >
          {reset() ? "Create a new link" : "Create reset link"}
        </button>
      </div>
    </section>
  );
}
