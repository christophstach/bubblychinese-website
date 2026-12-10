export interface WaveDividerProps {
  flip?: boolean;
  tone?: "honey" | "cream";
}

export function WaveDivider(props: WaveDividerProps) {
  const fill = () => (props.tone === "cream" ? "var(--color-cream)" : "var(--color-cream-muted)");

  return (
    <div
      class={["bc-wave-wrap", props.flip ? "bc-wave-wrap--flip" : undefined]
        .filter(Boolean)
        .join(" ")}
      aria-hidden="true"
    >
      <svg class="bc-wave-svg" viewBox="0 0 1440 56" preserveAspectRatio="none" fill="none">
        <path d="M0 32C240 6 480 6 720 30C960 54 1200 54 1440 24V56H0V32Z" fill={fill()} />
      </svg>
    </div>
  );
}
