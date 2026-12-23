import { buttonClasses } from "@bubblychinese/ui";
import { createSignal, createUniqueId, Show } from "solid-js";

const dateTime = (time: number) =>
  new Intl.DateTimeFormat("en-GB", { dateStyle: "long", timeStyle: "short" }).format(time);

// Shows a link that exists only in this page. The API never gives it out twice.
export function LinkBox(props: { label: string; link: string; expiresAt: number }) {
  const id = createUniqueId();
  const [outcome, setOutcome] = createSignal<"copied" | "blocked">();
  let field: HTMLInputElement | undefined;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(props.link);
      setOutcome("copied");
    } catch {
      field?.select();
      setOutcome("blocked");
    }
  };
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
        onClick={() => void copy()}
      >
        Copy link
      </button>
      <output>
        <Show when={outcome()}>
          {(result) =>
            result() === "copied"
              ? "Copied. Now paste it into a message."
              : "Your browser blocked copying. The link is selected, so copy it yourself."
          }
        </Show>
      </output>
      <p class="bc-field__hint">
        It works once, until {dateTime(props.expiresAt)}. Send it only to this student, because
        anyone who has it can use it. It disappears when you leave this page.
      </p>
    </div>
  );
}
