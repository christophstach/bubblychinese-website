import { METHOD_NAMES, type PaymentMethod } from "@bubblychinese/contracts/offers";
import { buttonClasses } from "@bubblychinese/ui";
import { createSignal, flush, Show } from "solid-js";
import { createCopy } from "./copy";

interface CopyMessageProps {
  // Begins the IDs of the controls.
  id: string;
  text: string;
  email: string;
  label: string;
  // What a screen reader hears after the label, where a page has several.
  about?: string;
  // Shows the text at once. Otherwise it appears with the first press.
  open?: boolean;
}

// A text that Ines sends by herself, for example by email.
export function CopyMessage(props: CopyMessageProps) {
  const { copy, message } = createCopy();
  const [pressed, setPressed] = createSignal(false);
  let field: HTMLTextAreaElement | undefined;
  const isOpen = () => props.open === true || pressed();
  const press = () => {
    setPressed(true);
    flush();
    void copy(props.text, field);
  };
  return (
    <div class={isOpen() ? "bc-link-box" : undefined}>
      <Show when={isOpen()}>
        <div class="bc-field">
          <label for={props.id + "-text"} class="bc-field__label">
            Message for {props.email}
          </label>
          <textarea
            ref={(element) => {
              field = element;
            }}
            id={props.id + "-text"}
            readonly
            class="bc-field__input bc-text-area bc-text-area--message"
          >
            {props.text}
          </textarea>
        </div>
      </Show>
      <button
        id={props.id + "-copy"}
        type="button"
        class={
          props.open
            ? buttonClasses({ size: "md", class: "bc-btn--full" })
            : buttonClasses({ variant: "secondary", size: "sm" })
        }
        onClick={press}
      >
        {props.label}
        <Show when={props.about}>
          {(about) => <span class="bc-visually-hidden"> {about()}</span>}
        </Show>
      </button>
      <output>{message("message")}</output>
    </div>
  );
}

interface PaymentMessageProps extends Omit<CopyMessageProps, "text" | "label"> {
  method: PaymentMethod | null;
  // What Ines entered for the method.
  instructions: string;
  text: (method: PaymentMethod) => string;
}
export function PaymentMessage(props: PaymentMessageProps) {
  return (
    <Show
      when={props.instructions.trim() !== "" && props.method}
      fallback={
        <p>
          You haven’t entered how to pay
          {props.method === null ? "" : " with " + METHOD_NAMES[props.method]} yet.{" "}
          <a id={props.id + "-academy"} href="/academy" class="bc-text-button">
            Enter your payment details
          </a>
        </p>
      }
    >
      {(method) => (
        <CopyMessage
          id={props.id}
          text={props.text(method())}
          email={props.email}
          label="Copy payment message"
          {...(props.about === undefined ? {} : { about: props.about })}
          {...(props.open === undefined ? {} : { open: props.open })}
        />
      )}
    </Show>
  );
}
