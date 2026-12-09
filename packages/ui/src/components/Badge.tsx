import type { JSX } from "@solidjs/web";
import { omit, type ParentProps } from "solid-js";

export type BadgeTone = "caramel" | "coral" | "espresso" | "cream";

export interface BadgeProps extends ParentProps<
  Omit<JSX.HTMLAttributes<HTMLSpanElement>, "class">
> {
  tone?: BadgeTone;
  class?: string;
}

const TONE_CLASSES: Record<BadgeTone, string> = {
  caramel: "bg-caramel-soft text-caramel-ink border border-caramel/25",
  coral: "bg-coral-soft text-coral-ink border border-coral/25",
  espresso: "bg-ink text-cream border border-ink",
  cream: "bg-cream-muted text-ink border border-border",
};

export function Badge(props: BadgeProps) {
  const rest = omit(props, "tone", "class", "children");

  return (
    <span
      class={[
        "inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-sans text-xs font-semibold tracking-wide",
        TONE_CLASSES[props.tone ?? "caramel"],
        props.class,
      ]
        .filter(Boolean)
        .join(" ")}
      {...rest}
    >
      {props.children}
    </span>
  );
}
