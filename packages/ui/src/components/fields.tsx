import type { JSX } from "@solidjs/web";
import { createSignal, createUniqueId, For, Show, type ParentProps } from "solid-js";
import { buttonClasses } from "./buttonClasses";

interface FieldProps {
  // Made up if it is missing.
  id?: string;
  name: string;
  label: string;
  type?: "text" | "email" | "date" | "password";
  inputmode?: "decimal" | "numeric";
  autocomplete: JSX.InputHTMLAttributes<HTMLInputElement>["autocomplete"];
  error?: string | undefined;
  value?: string | undefined;
  hint?: string | undefined;
  maxlength?: number;
}

export function FieldError(props: { id: string; message: string | undefined }) {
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
  const unique = createUniqueId();
  const id = () => props.id ?? unique;
  const describedBy = () =>
    [props.hint ? id() + "-hint" : "", props.error ? id() + "-error" : ""].join(" ").trim();
  return (
    <div class="bc-field">
      <label for={id()} class="bc-field__label">
        {props.label}
      </label>
      <input
        id={id()}
        name={props.name}
        type={props.type ?? "text"}
        maxlength={props.maxlength}
        inputmode={props.inputmode}
        autocomplete={props.autocomplete}
        autocapitalize={props.type === "email" ? "none" : undefined}
        spellcheck={props.type === "email" ? "false" : undefined}
        aria-invalid={props.error ? "true" : undefined}
        aria-describedby={describedBy() || undefined}
        // Only the first value. Afterwards, the field holds what was typed.
        defaultValue={props.value}
        class="bc-field__input"
      />
      <Show when={props.hint}>
        <p id={id() + "-hint"} class="bc-field__hint">
          {props.hint}
        </p>
      </Show>
      <FieldError id={id() + "-error"} message={props.error} />
    </div>
  );
}

// Several lines that may stay empty.
export function TextArea(props: { id: string; name: string; label: string; maxlength: number }) {
  return (
    <div class="bc-field">
      <label for={props.id} class="bc-field__label">
        {props.label}
      </label>
      <textarea
        id={props.id}
        name={props.name}
        maxlength={props.maxlength}
        class="bc-field__input bc-text-area"
      />
    </div>
  );
}

interface ChoiceFieldProps {
  // Begins the IDs of the options.
  id?: string;
  name: string;
  legend: string;
  options: readonly { value: string; label: string; detail?: string }[];
  // Chosen at first. After that, the form holds the answer.
  value?: string;
  onChoose?: (value: string) => void;
  error?: string | undefined;
}

const SHORT = 11;
// A few options that people can compare at a glance.
export function ChoiceField(props: ChoiceFieldProps) {
  const unique = createUniqueId();
  const id = () => props.id ?? unique;
  const isShort = () =>
    props.options.every(({ label, detail }) => label.length <= SHORT && !detail);
  return (
    <fieldset
      class={isShort() ? "bc-choice bc-choice--short" : "bc-choice"}
      aria-describedby={props.error ? id() + "-error" : undefined}
    >
      <legend class="bc-field__label">{props.legend}</legend>
      <For each={props.options}>
        {(option) => (
          <label class="bc-choice__option">
            <input
              id={id() + "-" + option.value}
              type="radio"
              name={props.name}
              value={option.value}
              checked={option.value === props.value}
              onChange={() => {
                props.onChoose?.(option.value);
              }}
            />
            <span>
              {option.label}
              <Show when={option.detail}>
                {(detail) => <span class="bc-choice__detail">{detail()}</span>}
              </Show>
            </span>
          </label>
        )}
      </For>
      <FieldError id={id() + "-error"} message={props.error} />
    </fieldset>
  );
}

export function SubmitButton(
  props: ParentProps<{ id?: string; busy: string | false; disabled?: boolean }>,
) {
  return (
    <button
      id={props.id}
      type="submit"
      disabled={props.disabled ? true : undefined}
      aria-disabled={props.busy === false ? undefined : "true"}
      class={buttonClasses({ size: "md", class: "bc-btn--full" })}
    >
      {props.busy === false ? props.children : props.busy}
    </button>
  );
}

export function Notice(props: ParentProps<{ tone: "problem" | "success" | "waiting" }>) {
  return (
    <div
      role={props.tone === "problem" ? "alert" : "status"}
      class={"bc-notice bc-notice--" + props.tone}
    >
      {props.children}
    </div>
  );
}

export function readForm(event: SubmitEvent & { currentTarget: HTMLFormElement }) {
  event.preventDefault();
  const data = new FormData(event.currentTarget);
  return (name: string) => {
    const value = data.get(name);
    return typeof value === "string" ? value : "";
  };
}

// Runs one request at a time, however often the button is pressed.
export function createTask() {
  const [busy, setBusy] = createSignal(false);
  let running = false;
  const run = async (task: () => Promise<void>) => {
    if (running) return;
    running = true;
    setBusy(true);
    try {
      await task();
    } finally {
      running = false;
      setBusy(false);
    }
  };
  return { busy, run };
}

// Repeats a key while the details stay the same, so a second try can't do the work twice.
export function createRetryKey() {
  let last = { details: "", key: "" };
  return {
    keyFor: (details: object): string => {
      const text = JSON.stringify(details);
      if (last.details !== text) last = { details: text, key: crypto.randomUUID() };
      return last.key;
    },
    done: () => {
      last = { details: "", key: "" };
    },
  };
}
