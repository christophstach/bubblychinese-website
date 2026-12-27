import { Notice } from "../components/fields";
import { onSettled, type ParentProps } from "solid-js";

// Takes the focus once, for a message that replaces the form it came from.
export function FocusNotice(props: ParentProps<{ tone: "problem" | "success" | "waiting" }>) {
  let box: HTMLDivElement | undefined;
  onSettled(() => {
    box?.focus();
  });
  return (
    <div
      tabindex={-1}
      ref={(element) => {
        box = element;
      }}
    >
      <Notice tone={props.tone}>{props.children}</Notice>
    </div>
  );
}
