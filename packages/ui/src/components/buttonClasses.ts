type ButtonVariant = "primary" | "coral" | "secondary";
type ButtonSize = "sm" | "md" | "lg";

interface ButtonClassesOptions {
  variant?: ButtonVariant | undefined;
  size?: ButtonSize | undefined;
  class?: string | undefined;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary: "bc-btn--primary",
  coral: "bc-btn--coral",
  secondary: "bc-btn--secondary",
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
