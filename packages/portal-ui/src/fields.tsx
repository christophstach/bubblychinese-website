import { PASSWORD_LENGTH } from "@bubblychinese/contracts/constants";
import { buttonClasses } from "@bubblychinese/ui";
import type { JSX } from "@solidjs/web";
import { createSignal, createUniqueId, Show, type ParentProps } from "solid-js";

interface FieldProps {
  name: string;
  label: string;
  type?: "text" | "email";
  autocomplete: JSX.InputHTMLAttributes<HTMLInputElement>["autocomplete"];
  error?: string | undefined;
  value?: string | undefined;
  hint?: string | undefined;
}

function FieldError(props: { id: string; message: string | undefined }) {
  return (
    <Show when={props.message}>
      {(message) => (
        <p id={props.id} role="alert" class="bc-field__error">
          {message()}
        </p>
      )}
    </Show>
  );
}

export function TextField(props: FieldProps) {
  const id = createUniqueId();
  const describedBy = () =>
    [props.hint ? id + "-hint" : "", props.error ? id + "-error" : ""].join(" ").trim();
  return (
    <div class="bc-field">
      <label for={id} class="bc-field__label">
        {props.label}
      </label>
      <input
        id={id}
        name={props.name}
        type={props.type ?? "text"}
        autocomplete={props.autocomplete}
        autocapitalize={props.type === "email" ? "none" : undefined}
        spellcheck={props.type === "email" ? "false" : undefined}
        aria-invalid={props.error ? "true" : undefined}
        aria-describedby={describedBy() || undefined}
        value={props.value}
        class="bc-field__input"
      />
      <Show when={props.hint}>
        <p id={id + "-hint"} class="bc-field__hint">
          {props.hint}
        </p>
      </Show>
      <FieldError id={id + "-error"} message={props.error} />
    </div>
  );
}

interface PasswordFieldProps {
  label: string;
  fresh?: boolean;
  error?: string | undefined;
}

export function PasswordField(props: PasswordFieldProps) {
  const id = createUniqueId();
  const [visible, setVisible] = createSignal(false);
  const describedBy = () =>
    [props.fresh ? id + "-hint" : "", props.error ? id + "-error" : ""].join(" ").trim();
  return (
    <div class="bc-field">
      <label for={id} class="bc-field__label">
        {props.label}
      </label>
      <div class="bc-field__password">
        <input
          id={id}
          name="password"
          type={visible() ? "text" : "password"}
          autocomplete={props.fresh ? "new-password" : "current-password"}
          autocapitalize="none"
          spellcheck="false"
          aria-invalid={props.error ? "true" : undefined}
          aria-describedby={describedBy() || undefined}
          class="bc-field__input"
        />
        <button
          type="button"
          class="bc-field__toggle"
          aria-label={visible() ? "Hide password" : "Show password"}
          onClick={() => {
            setVisible((shown) => !shown);
          }}
        >
          {visible() ? "Hide" : "Show"}
        </button>
      </div>
      <Show when={props.fresh}>
        <p id={id + "-hint"} class="bc-field__hint">
          Use {PASSWORD_LENGTH.min} characters or more. A few unrelated words work well.
        </p>
      </Show>
      <FieldError id={id + "-error"} message={props.error} />
    </div>
  );
}

export function SubmitButton(props: ParentProps<{ busy: string | false; disabled?: boolean }>) {
  return (
    <button
      type="submit"
      aria-disabled={props.busy === false ? undefined : "true"}
      class={buttonClasses({ size: "md", class: "bc-btn--full" })}
    >
      {props.busy === false ? props.children : props.busy}
    </button>
  );
}

export function Notice(props: ParentProps<{ tone: "problem" | "success" }>) {
  return (
    <div
      role={props.tone === "problem" ? "alert" : "status"}
      class={"bc-notice bc-notice--" + props.tone}
    >
      {props.children}
    </div>
  );
}

export const passwordProblem = (password: string): string | undefined =>
  password.length < PASSWORD_LENGTH.min
    ? "Use at least " + PASSWORD_LENGTH.min + " characters."
    : password.length > PASSWORD_LENGTH.max
      ? "Use at most " + PASSWORD_LENGTH.max + " characters."
      : undefined;

export function readForm(event: SubmitEvent & { currentTarget: HTMLFormElement }) {
  event.preventDefault();
  const data = new FormData(event.currentTarget);
  return (name: string) => {
    const value = data.get(name);
    return typeof value === "string" ? value : "";
  };
}
