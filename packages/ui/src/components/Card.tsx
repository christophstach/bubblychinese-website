import type { JSX } from "@solidjs/web";
import { omit, type ParentProps } from "solid-js";

export type CardVariant = "default" | "elevated" | "highlighted";

export interface CardProps extends ParentProps<Omit<JSX.HTMLAttributes<HTMLDivElement>, "class">> {
  variant?: CardVariant;
  interactive?: boolean;
  class?: string;
}

const VARIANT_CLASSES: Record<CardVariant, string> = {
  default: "bc-card--default",
  elevated: "bc-card--elevated",
  highlighted: "bc-card--highlighted",
};

export function Card(props: CardProps) {
  const rest = omit(props, "variant", "interactive", "class", "children");

  return (
    <div
      class={[
        "bc-card",
        VARIANT_CLASSES[props.variant ?? "default"],
        props.interactive ? "bc-card--interactive" : undefined,
        props.class,
      ]
        .filter(Boolean)
        .join(" ")}
      {...rest}
    >
      {props.children}
    </div>
  );
}
