import type { JSX } from "@solidjs/web";
import { omit, type ParentProps } from "solid-js";

export type CardVariant = "default" | "elevated" | "highlighted";

export interface CardProps extends ParentProps<Omit<JSX.HTMLAttributes<HTMLDivElement>, "class">> {
  variant?: CardVariant;
  interactive?: boolean;
  class?: string;
}

const VARIANT_CLASSES: Record<CardVariant, string> = {
  default: "bg-surface border border-border",
  elevated: "bg-surface border border-border shadow-[0_8px_28px_-12px_rgba(58,38,24,0.14)]",
  highlighted:
    "bg-caramel-soft/65 border border-caramel/40 shadow-[0_8px_28px_-12px_rgba(169,117,62,0.2)]",
};

const INTERACTIVE_CLASSES =
  "transition-all duration-200 hover:-translate-y-0.5 hover:border-caramel/60 hover:shadow-[0_14px_34px_-14px_rgba(58,38,24,0.2)]";

export function Card(props: CardProps) {
  const rest = omit(props, "variant", "interactive", "class", "children");

  return (
    <div
      class={[
        "rounded-3xl p-6 sm:p-7",
        VARIANT_CLASSES[props.variant ?? "default"],
        props.interactive ? INTERACTIVE_CLASSES : undefined,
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
