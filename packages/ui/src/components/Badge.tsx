import type { JSX } from "@solidjs/web";
import { omit, type ParentProps } from "solid-js";

export type BadgeTone = "caramel" | "coral" | "espresso" | "cream" | "mango" | "matcha";

export interface BadgeProps extends ParentProps<
  Omit<JSX.HTMLAttributes<HTMLSpanElement>, "class">
> {
  tone?: BadgeTone;
  class?: string;
}

const TONE_CLASSES: Record<BadgeTone, string> = {
  caramel: "bc-badge--caramel",
  coral: "bc-badge--coral",
  espresso: "bc-badge--espresso",
  cream: "bc-badge--cream",
  mango: "bc-badge--mango",
  matcha: "bc-badge--matcha",
};

export function Badge(props: BadgeProps) {
  const rest = omit(props, "tone", "class", "children");

  return (
    <span
      class={["bc-badge", TONE_CLASSES[props.tone ?? "caramel"], props.class]
        .filter(Boolean)
        .join(" ")}
      {...rest}
    >
      {props.children}
    </span>
  );
}
