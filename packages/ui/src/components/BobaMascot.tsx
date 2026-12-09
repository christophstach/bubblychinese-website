import { Match, Switch } from "solid-js";

export type BobaMood = "waving" | "curious" | "happy" | "studying";

export interface BobaMascotProps {
  mood?: BobaMood;
  size?: number | string;
  class?: string;
  label?: string;
}

export function BobaMascot(props: BobaMascotProps) {
  const mood = () => props.mood ?? "waving";
  const dimension = () => props.size ?? 160;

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
      class={["inline-block shrink-0 select-none", props.class].filter(Boolean).join(" ")}
    >
      {/* Soft ground shadow */}
      <ellipse cx="80" cy="166" rx="42" ry="7" fill="#E8DEC9" opacity="0.7" />

      {/* Coral-red straw poking out of lid */}
      <g transform="rotate(11 86 48)">
        <rect
          x="77"
          y="10"
          width="15"
          height="50"
          rx="5"
          fill="#E0483E"
          stroke="#3A2618"
          stroke-width="3.5"
        />
        <rect x="81" y="14" width="3.5" height="38" rx="1.75" fill="#F7948D" opacity="0.75" />
      </g>

      {/* Mood-specific left & right arms (drawn behind/around cup) */}
      <Switch>
        <Match when={mood() === "waving"}>
          {/* Relaxed left arm */}
          <path
            d="M39 102 C26 108 24 120 33 125"
            stroke="#3A2618"
            stroke-width="4"
            stroke-linecap="round"
            fill="none"
          />
          {/* Raised waving right arm */}
          <path
            d="M121 98 C134 91 141 79 138 69"
            stroke="#3A2618"
            stroke-width="4"
            stroke-linecap="round"
            fill="none"
          />
          {/* Cute waving motion lines */}
          <path
            d="M145 64 C148 68 148 73 145 77"
            stroke="#A9753E"
            stroke-width="2.5"
            stroke-linecap="round"
          />
          <path
            d="M150 61 C154 67 154 74 150 80"
            stroke="#A9753E"
            stroke-width="2.5"
            stroke-linecap="round"
            opacity="0.7"
          />
        </Match>

        <Match when={mood() === "curious"}>
          {/* Left arm resting near chin */}
          <path
            d="M39 104 C28 106 27 94 38 92"
            stroke="#3A2618"
            stroke-width="4"
            stroke-linecap="round"
            fill="none"
          />
          {/* Right arm relaxed */}
          <path
            d="M121 104 C132 109 134 120 125 125"
            stroke="#3A2618"
            stroke-width="4"
            stroke-linecap="round"
            fill="none"
          />
          {/* Floating curious question mark accent */}
          <path
            d="M132 38 C132 33 140 32 141 37 C142 41 136 42 136 46"
            stroke="#E0483E"
            stroke-width="3"
            stroke-linecap="round"
          />
          <circle cx="136" cy="52" r="2" fill="#E0483E" />
        </Match>

        <Match when={mood() === "happy"}>
          {/* Both arms raised in celebration */}
          <path
            d="M39 98 C25 90 19 79 23 68"
            stroke="#3A2618"
            stroke-width="4"
            stroke-linecap="round"
            fill="none"
          />
          <path
            d="M121 98 C135 90 141 79 137 68"
            stroke="#3A2618"
            stroke-width="4"
            stroke-linecap="round"
            fill="none"
          />
          {/* Joyful sparkle stars */}
          <path
            d="M20 46 L22.5 51.5 L28 54 L22.5 56.5 L20 62 L17.5 56.5 L12 54 L17.5 51.5 Z"
            fill="#E0483E"
          />
          <path
            d="M140 42 L142 46.5 L146.5 48.5 L142 50.5 L140 55 L138 50.5 L133.5 48.5 L138 46.5 Z"
            fill="#A9753E"
          />
        </Match>

        <Match when={mood() === "studying"}>
          {/* Left arm tucked */}
          <path
            d="M39 102 C28 107 28 118 40 120"
            stroke="#3A2618"
            stroke-width="4"
            stroke-linecap="round"
            fill="none"
          />
          {/* Right arm reaching to hold flashcard */}
          <path
            d="M121 102 C132 104 134 114 123 118"
            stroke="#3A2618"
            stroke-width="4"
            stroke-linecap="round"
            fill="none"
          />
        </Match>
      </Switch>

      {/* Tapered Milk-Tea Cup Body */}
      <path
        d="M37 64 L123 64 L112 150 C110.8 158 104 162 96 162 L64 162 C56 162 49.2 158 48 150 Z"
        fill="#E9C79B"
        stroke="#3A2618"
        stroke-width="3.5"
        stroke-linejoin="round"
      />

      {/* Creamy milk-tea top wave layer */}
      <path
        d="M39.5 66 L120.5 66 L119 78 C108 82 96 74 80 78 C64 82 52 74 41 78 Z"
        fill="#F6E5CC"
      />

      {/* Subtle cup vertical highlight */}
      <path
        d="M49 84 L55 144"
        stroke="#FFFDF9"
        stroke-width="5"
        stroke-linecap="round"
        opacity="0.45"
      />

      {/* Glossy dark brown tapioca pearls at the bottom */}
      <g>
        <circle cx="59" cy="149" r="7.5" fill="#3A2618" />
        <circle cx="56.5" cy="146.5" r="2" fill="#FAF6EE" opacity="0.7" />

        <circle cx="75" cy="151" r="8" fill="#3A2618" />
        <circle cx="72.5" cy="148.5" r="2.1" fill="#FAF6EE" opacity="0.7" />

        <circle cx="92" cy="150" r="7.8" fill="#3A2618" />
        <circle cx="89.5" cy="147.5" r="2" fill="#FAF6EE" opacity="0.7" />

        <circle cx="105" cy="144" r="6.8" fill="#3A2618" />
        <circle cx="103" cy="142" r="1.8" fill="#FAF6EE" opacity="0.7" />

        <circle cx="67" cy="138" r="6.5" fill="#3A2618" />
        <circle cx="65" cy="136" r="1.7" fill="#FAF6EE" opacity="0.7" />

        <circle cx="84" cy="139" r="6.8" fill="#3A2618" />
        <circle cx="82" cy="137" r="1.8" fill="#FAF6EE" opacity="0.7" />
      </g>

      {/* Crisp White Lid (dome + rim) */}
      <path
        d="M43 56 C43 42 59 35 80 35 C101 35 117 42 117 56 Z"
        fill="#FFFDF9"
        stroke="#3A2618"
        stroke-width="3.5"
        stroke-linejoin="round"
      />
      <rect
        x="31"
        y="54"
        width="98"
        height="13"
        rx="6.5"
        fill="#FFFDF9"
        stroke="#3A2618"
        stroke-width="3.5"
      />
      {/* Subtle lid highlight */}
      <path
        d="M54 46 C60 41 69 39 76 39"
        stroke="#E8DEC9"
        stroke-width="3"
        stroke-linecap="round"
      />

      {/* Rosy cheeks */}
      <ellipse cx="56" cy="108" rx="7" ry="4.5" fill="#F2958D" opacity="0.8" />
      <ellipse cx="104" cy="108" rx="7" ry="4.5" fill="#F2958D" opacity="0.8" />

      {/* Expressive Face per mood */}
      <Switch>
        <Match when={mood() === "waving"}>
          {/* Sparkling eyes */}
          <circle cx="64" cy="99" r="5" fill="#3A2618" />
          <circle cx="62.5" cy="97.2" r="1.8" fill="#FFFDF9" />
          <circle cx="96" cy="99" r="5" fill="#3A2618" />
          <circle cx="94.5" cy="97.2" r="1.8" fill="#FFFDF9" />
          {/* Warm open smile */}
          <path
            d="M73 107 Q80 115 87 107"
            stroke="#3A2618"
            stroke-width="3.2"
            stroke-linecap="round"
            fill="none"
          />
        </Match>

        <Match when={mood() === "curious"}>
          {/* Wide curious eyes glancing slightly up-right */}
          <circle cx="64" cy="98" r="5.3" fill="#3A2618" />
          <circle cx="65.8" cy="96.2" r="2" fill="#FFFDF9" />
          <circle cx="96" cy="98" r="5.3" fill="#3A2618" />
          <circle cx="97.8" cy="96.2" r="2" fill="#FFFDF9" />
          {/* Tiny curious "o" mouth */}
          <circle cx="80" cy="110" r="3.5" fill="#E0483E" stroke="#3A2618" stroke-width="2.5" />
        </Match>

        <Match when={mood() === "happy"}>
          {/* Joyful curved ^ ^ eyes */}
          <path
            d="M58 100 Q64 93 70 100"
            stroke="#3A2618"
            stroke-width="3.5"
            stroke-linecap="round"
            fill="none"
          />
          <path
            d="M90 100 Q96 93 102 100"
            stroke="#3A2618"
            stroke-width="3.5"
            stroke-linecap="round"
            fill="none"
          />
          {/* Beaming smile */}
          <path
            d="M71 106 Q80 118 89 106 Z"
            fill="#E0483E"
            stroke="#3A2618"
            stroke-width="2.8"
            stroke-linejoin="round"
          />
        </Match>

        <Match when={mood() === "studying"}>
          {/* Focused eyes behind round espresso glasses */}
          <circle cx="64" cy="99" r="3.6" fill="#3A2618" />
          <circle cx="63" cy="97.8" r="1.2" fill="#FFFDF9" />
          <circle cx="96" cy="99" r="3.6" fill="#3A2618" />
          <circle cx="95" cy="97.8" r="1.2" fill="#FFFDF9" />
          {/* Round glasses */}
          <circle
            cx="64"
            cy="99"
            r="10.5"
            stroke="#3A2618"
            stroke-width="2.6"
            fill="#FFFDF9"
            fill-opacity="0.22"
          />
          <circle
            cx="96"
            cy="99"
            r="10.5"
            stroke="#3A2618"
            stroke-width="2.6"
            fill="#FFFDF9"
            fill-opacity="0.22"
          />
          <line x1="74.5" y1="99" x2="85.5" y2="99" stroke="#3A2618" stroke-width="2.6" />
          {/* Content focused smile */}
          <path
            d="M75 109 Q80 113 85 109"
            stroke="#3A2618"
            stroke-width="2.8"
            stroke-linecap="round"
            fill="none"
          />
          {/* Mini flashcard held in front-right */}
          <g transform="rotate(8 118 124)">
            <rect
              x="104"
              y="108"
              width="28"
              height="34"
              rx="5"
              fill="#FFFDF9"
              stroke="#3A2618"
              stroke-width="2.8"
            />
            {/* Minimal stroke representation of 中 */}
            <rect
              x="112"
              y="119"
              width="12"
              height="8"
              rx="1"
              stroke="#E0483E"
              stroke-width="2.2"
              fill="none"
            />
            <line
              x1="118"
              y1="115"
              x2="118"
              y2="134"
              stroke="#E0483E"
              stroke-width="2.2"
              stroke-linecap="round"
            />
          </g>
        </Match>
      </Switch>
    </svg>
  );
}
