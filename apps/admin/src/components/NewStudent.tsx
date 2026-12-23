import {
  createTask,
  failureMessage,
  Notice,
  readForm,
  SubmitButton,
  TextField,
} from "@bubblychinese/portal-ui";
import { go } from "@bubblychinese/portal-ui/navigation";
import { createSignal, Show } from "solid-js";
import { adminClient } from "../client";

export function NewStudent() {
  const [problem, setProblem] = createSignal<string>();
  const { busy, run } = createTask();
  // A repeated try with the same details must not add the student twice.
  let attempt = { details: "", key: "" };
  const submit = (event: SubmitEvent & { currentTarget: HTMLFormElement }) => {
    const field = readForm(event);
    void run(async () => {
      setProblem(undefined);
      const person = { name: field("name").trim(), email: field("email").trim() };
      const details = JSON.stringify(person);
      if (attempt.details !== details) attempt = { details, key: crypto.randomUUID() };
      const result = await adminClient.createStudent(person, attempt.key);
      if (result.ok) go("/students/" + encodeURIComponent(result.value.id));
      else
        setProblem(
          failureMessage(result.failure, {
            Validation: "Enter a name and a complete email address.",
          }),
        );
    });
  };
  return (
    <form method="post" novalidate onSubmit={submit} class="bc-portal-form__fields bc-portal-form">
      <Show when={problem()}>{(message) => <Notice tone="problem">{message()}</Notice>}</Show>
      <TextField name="name" label="Name" autocomplete="off" />
      <TextField name="email" label="Email" type="email" autocomplete="off" />
      <SubmitButton busy={busy() && "Adding…"}>Add student</SubmitButton>
      <p class="bc-field__hint">This sends nothing. You create the invitation link next.</p>
    </form>
  );
}
