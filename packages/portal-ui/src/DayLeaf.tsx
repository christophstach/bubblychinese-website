import { clockAt, dayAt, dayText } from "@bubblychinese/ui";
import { Show } from "solid-js";

const part = (day: string, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("en-GB", { ...options, timeZone: "UTC" }).format(
    Date.parse(day + "T00:00:00Z"),
  );

// The day of a lesson as a page of a calendar. LessonTime beside it says the same in words.
export function DayLeaf(props: { startsAt: number; timezone: string; past?: boolean }) {
  const day = () => dayAt(props.startsAt, props.timezone);
  const isOtherYear = () => day().slice(0, 4) !== dayAt(Date.now(), props.timezone).slice(0, 4);
  return (
    <span class={props.past ? "bc-leaf bc-leaf--past" : "bc-leaf"} aria-hidden="true">
      <span class="bc-leaf__weekday">{part(day(), { weekday: "short" })}</span>
      <span class="bc-leaf__day">{Number(day().slice(8))}</span>
      <span class="bc-leaf__month">
        {part(day(), { month: "short" })}
        <Show when={isOtherYear()}> {day().slice(2, 4)}</Show>
      </span>
    </span>
  );
}

// The time of a lesson, with its day for people who can't see the page of the calendar.
export function LessonTime(props: { startsAt: number; endsAt: number; timezone: string }) {
  return (
    <>
      <span class="bc-visually-hidden">{dayText(dayAt(props.startsAt, props.timezone))},</span>{" "}
      <span class="bc-lesson-list__time">
        {clockAt(props.startsAt, props.timezone)}–{clockAt(props.endsAt, props.timezone)}
      </span>
    </>
  );
}
