import { createUniqueId, type ParentProps } from "solid-js";
import { buttonClasses } from "./buttonClasses";
import { createCopy } from "./copy";

interface LinkBoxProps {
  // Begins the IDs of the controls. One is made up if it is missing.
  id?: string;
  label: string;
  link: string;
  // What to say once it is copied, if not that it can go into a message.
  copied?: string;
}

// A link to copy, with a hint below it.
export function LinkBox(props: ParentProps<LinkBoxProps>) {
  const unique = createUniqueId();
  const id = () => props.id ?? unique;
  const { copy, message } = createCopy(() => props.copied);
  let field: HTMLInputElement | undefined;
  return (
    <div class="bc-link-box">
      <div class="bc-field">
        <label for={id()} class="bc-field__label">
          {props.label}
        </label>
        <input
          ref={(element) => {
            field = element;
          }}
          id={id()}
          readonly
          value={props.link}
          class="bc-field__input"
          onFocus={() => field?.select()}
        />
      </div>
      <button
        id={id() + "-copy"}
        type="button"
        class={buttonClasses({ size: "md", class: "bc-btn--full" })}
        onClick={() => void copy(props.link, field)}
      >
        Copy link
      </button>
      <output>{message("link")}</output>
      <p class="bc-field__hint">{props.children}</p>
    </div>
  );
}
