import { buttonClasses } from "@bubblychinese/ui";
import { createUniqueId } from "solid-js";
import { createCopy } from "./copy";

const dateTime = (time: number) =>
  new Intl.DateTimeFormat("en-GB", { dateStyle: "long", timeStyle: "short" }).format(time);

// Shows a link that exists only in this page. The API never gives it out twice.
export function LinkBox(props: { label: string; link: string; expiresAt: number }) {
  const id = createUniqueId();
  const { copy, message } = createCopy();
  let field: HTMLInputElement | undefined;
  return (
    <div class="bc-link-box">
      <div class="bc-field">
        <label for={id} class="bc-field__label">
          {props.label}
        </label>
        <input
          ref={(element) => {
            field = element;
          }}
          id={id}
          readonly
          value={props.link}
          class="bc-field__input"
          onFocus={() => field?.select()}
        />
      </div>
      <button
        type="button"
        class={buttonClasses({ size: "md", class: "bc-btn--full" })}
        onClick={() => void copy(props.link, field)}
      >
        Copy link
      </button>
      <output>{message("link")}</output>
      <p class="bc-field__hint">
        It works once, until {dateTime(props.expiresAt)}. Send it only to this student, because
        anyone who has it can use it. It disappears when you leave this page.
      </p>
    </div>
  );
}
