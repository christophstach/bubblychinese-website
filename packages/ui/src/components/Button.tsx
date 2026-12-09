import type { JSX } from "@solidjs/web";
import { omit } from "solid-js";

export type ButtonVariant = "primary" | "coral" | "secondary" | "ghost";
export type ButtonSize = "sm" | "md" | "lg";

export interface ButtonClassesOptions {
  variant?: ButtonVariant;
  size?: ButtonSize;
  class?: string;
}

const BASE_CLASSES =
  "inline-flex items-center justify-center gap-2 rounded-full font-sans font-semibold transition-colors duration-150 cursor-pointer select-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-coral-dark disabled:pointer-events-none disabled:opacity-50";

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary: "bg-caramel-dark text-white shadow-sm hover:bg-caramel-hover active:translate-y-px",
  coral: "bg-coral-dark text-white shadow-sm hover:bg-coral-hover active:translate-y-px",
  secondary:
    "bg-surface text-ink border border-border shadow-xs hover:bg-cream-muted hover:border-caramel/40",
  ghost: "bg-transparent text-ink hover:bg-cream-muted",
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: "min-h-9 px-3.5 py-2 text-sm",
  md: "min-h-11 px-5 py-2.5 text-sm sm:text-base",
  lg: "min-h-12 px-7 py-3.5 text-base",
};

export function buttonClasses(options: ButtonClassesOptions = {}): string {
  const variant = options.variant ?? "primary";
  const size = options.size ?? "md";
  return [BASE_CLASSES, VARIANT_CLASSES[variant], SIZE_CLASSES[size], options.class]
    .filter(Boolean)
    .join(" ");
}

export interface ButtonProps extends Omit<JSX.ButtonHTMLAttributes<HTMLButtonElement>, "class"> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  class?: string;
}

export function Button(props: ButtonProps) {
  const rest = omit(props, "variant", "size", "class", "type");

  return (
    <button
      type={props.type ?? "button"}
      class={buttonClasses({
        variant: props.variant,
        size: props.size,
        class: props.class,
      })}
      {...rest}
    />
  );
}
