import type { JSX } from "@solidjs/web";
import { omit } from "solid-js";

export type ButtonVariant = "primary" | "coral" | "secondary" | "ghost";
export type ButtonSize = "sm" | "md" | "lg";

export interface ButtonClassesOptions {
  variant?: ButtonVariant | undefined;
  size?: ButtonSize | undefined;
  class?: string | undefined;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary: "bc-btn--primary",
  coral: "bc-btn--coral",
  secondary: "bc-btn--secondary",
  ghost: "bc-btn--ghost",
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: "bc-btn--sm",
  md: "bc-btn--md",
  lg: "bc-btn--lg",
};

export function buttonClasses(options: ButtonClassesOptions = {}): string {
  const variant = options.variant ?? "primary";
  const size = options.size ?? "md";
  return ["bc-btn", VARIANT_CLASSES[variant], SIZE_CLASSES[size], options.class]
    .filter(Boolean)
    .join(" ");
}

export interface ButtonProps extends Omit<JSX.ButtonHTMLAttributes<HTMLButtonElement>, "class"> {
  variant?: ButtonVariant | undefined;
  size?: ButtonSize | undefined;
  class?: string | undefined;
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
