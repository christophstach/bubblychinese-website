import { SITE_META } from "../data/content";

// The way to Ines when something can't be done online. Fits into a sentence.
export function AskInes(props: { id: string; text: string }) {
  return (
    <a
      id={props.id}
      href={SITE_META.instagramUrl}
      target="_blank"
      rel="noopener noreferrer"
      class="bc-inline-link"
    >
      {props.text}
    </a>
  );
}
