import { PASSWORD_LENGTH } from "@bubblychinese/contracts/constants";
import { FieldError } from "../components/fields";
import { createSignal, createUniqueId, Show } from "solid-js";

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

export const passwordProblem = (password: string): string | undefined =>
  password.length < PASSWORD_LENGTH.min
    ? "Use at least " + PASSWORD_LENGTH.min + " characters."
    : password.length > PASSWORD_LENGTH.max
      ? "Use at most " + PASSWORD_LENGTH.max + " characters."
      : undefined;
