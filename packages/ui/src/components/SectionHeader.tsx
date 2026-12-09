import { Show } from "solid-js";

export interface SectionHeaderProps {
  eyebrow: string;
  title: string;
  description?: string;
  align?: "left" | "center";
  headingId?: string;
  class?: string;
}

export function SectionHeader(props: SectionHeaderProps) {
  const isCentered = () => (props.align ?? "left") === "center";

  return (
    <div
      class={[
        "bc-section-header",
        isCentered() ? "bc-section-header--center" : "bc-section-header--left",
        props.class,
      ]
        .filter(Boolean)
        .join(" ")}
    >
      <p class="bc-section-header__eyebrow">{props.eyebrow}</p>
      <h2 id={props.headingId} class="bc-section-header__title">
        {props.title}
      </h2>
      <Show when={props.description}>
        {(desc) => <p class="bc-section-header__description">{desc()}</p>}
      </Show>
    </div>
  );
}
