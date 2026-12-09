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
        "flex flex-col gap-3",
        isCentered()
          ? "mx-auto max-w-2xl items-center text-center"
          : "max-w-2xl items-start text-left",
        props.class,
      ]
        .filter(Boolean)
        .join(" ")}
    >
      <p class="font-sans text-xs font-bold uppercase tracking-[0.14em] text-caramel-dark">
        {props.eyebrow}
      </p>
      <h2
        id={props.headingId}
        class="font-serif text-3xl font-semibold tracking-tight text-ink sm:text-4xl"
      >
        {props.title}
      </h2>
      <Show when={props.description}>
        {(desc) => (
          <p class="font-sans text-base leading-relaxed text-ink-secondary sm:text-lg">{desc()}</p>
        )}
      </Show>
    </div>
  );
}
