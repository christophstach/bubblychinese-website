import { createLeft, failureMessage } from "@bubblychinese/portal";
import {
  createRetryKey,
  createTask,
  Notice,
  readForm,
  SubmitButton,
  TextField,
} from "@bubblychinese/ui";
import { visit } from "@bubblychinese/portal/navigation";
import { createSignal, Show } from "solid-js";
import { adminClient } from "../client";

export function NewStudent() {
  const [problem, setProblem] = createSignal<string>();
  const { busy, run } = createTask();
  const left = createLeft();
  const { keyFor } = createRetryKey();
  const submit = (event: SubmitEvent & { currentTarget: HTMLFormElement }) => {
    const field = readForm(event);
    void run(async () => {
      setProblem(undefined);
      const person = { name: field("name").trim(), email: field("email").trim() };
      const result = await adminClient.createStudent(person, keyFor(person));
      if (left()) return;
      if (result.ok) visit("/students/" + encodeURIComponent(result.value.id));
      else
        setProblem(
          failureMessage(result.failure, {
            Validation: "Enter a name and a complete email address.",
          }),
        );
    });
  };
  return (
    <form method="post" novalidate onSubmit={submit} class="bc-portal-card bc-portal-form">
      <Show when={problem()}>{(message) => <Notice tone="problem">{message()}</Notice>}</Show>
      <div class="bc-field-row">
        <TextField name="name" label="Name" autocomplete="off" />
        <TextField name="email" label="Email" type="email" autocomplete="off" />
      </div>
      <SubmitButton busy={busy() && "Adding…"}>Add student</SubmitButton>
      <p class="bc-field__hint">This sends nothing. You create the invitation link next.</p>
    </form>
  );
}
