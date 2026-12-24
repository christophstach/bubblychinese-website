import { LinkBox } from "@bubblychinese/ui";

const dateTime = (time: number) =>
  new Intl.DateTimeFormat("en-GB", { dateStyle: "long", timeStyle: "short" }).format(time);

// Shows a link that exists only in this page. The API never gives it out twice.
export function OneTimeLink(props: { label: string; link: string; expiresAt: number }) {
  return (
    <LinkBox label={props.label} link={props.link}>
      It works once, until {dateTime(props.expiresAt)}. Send it only to this student, because anyone
      who has it can use it. It disappears when you leave this page.
    </LinkBox>
  );
}
