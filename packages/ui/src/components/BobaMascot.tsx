import defaultSpriteUrl from "../assets/boba-mascot-sprite.svg?url";

export type BobaMood = "waving" | "curious" | "happy" | "studying";

export interface BobaMascotProps {
  mood?: BobaMood;
  size?: number | string;
  class?: string;
  label?: string;
  spriteHref?: string;
}

export function BobaMascot(props: BobaMascotProps) {
  const mood = () => props.mood ?? "waving";
  const dimension = () => props.size ?? 160;
  const spriteHref = () => `${props.spriteHref ?? defaultSpriteUrl}#boba-${mood()}`;

  return (
    <svg
      width={dimension()}
      height={dimension()}
      viewBox="0 0 160 180"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      role={props.label ? "img" : undefined}
      aria-label={props.label}
      aria-hidden={props.label ? undefined : "true"}
      class={["bc-mascot", props.class].filter(Boolean).join(" ")}
    >
      <use href={spriteHref()} />
    </svg>
  );
}
