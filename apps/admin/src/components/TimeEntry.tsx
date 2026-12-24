import { STEP_MS } from "@bubblychinese/contracts/booking";
import { ChoiceField, timesFrom } from "@bubblychinese/portal-ui";
import type { Timed } from "@bubblychinese/portal-ui/client";
import {
  clockAt,
  createTimeChoice,
  goneText,
  momentsAt,
  TimePicker,
  timezoneText,
} from "@bubblychinese/ui";
import { createMemo, createSignal, Show } from "solid-js";
import { adminClient } from "../client";
import { TimeInput } from "./TimeInput";

const [FREE, OTHER] = ["free", "other"];

interface TimeEntryOptions {
  timed: Timed;
  // Where Ines teaches. She reads and enters every time in it.
  timezone: string;
  near?: number;
  // The present start of a lesson that moves.
  present?: number;
}
// A start that Ines picks from her free times or enters herself.
export function createTimeEntry({ timed, timezone, near, present }: TimeEntryOptions) {
  const choice = createTimeChoice({
    load: timesFrom((range, signal) => adminClient.times(timed, range, signal)),
    timezone,
    ...(near === undefined ? {} : { near }),
    ...(present === undefined ? {} : { hidden: present }),
  });
  const [byHand, setByHand] = createSignal(false);
  const [day, setDay] = createSignal("");
  const [clock, setClock] = createSignal("");
  // Which one, if the clocks show the time twice on that day.
  const [which, setWhich] = createSignal<number>();
  const moments = createMemo(() => momentsAt(day(), clock(), timezone));
  const entered = () => {
    const found = moments();
    return found.length > 1 ? found.find((moment) => moment === which()) : found[0];
  };
  // Why there is no start yet, or not a possible one.
  const complaint = (): string | undefined => {
    if (!byHand())
      return choice.start() === undefined ? "Choose a day and a time first." : undefined;
    if (day() === "" || clock() === "") return "Enter a date and a time.";
    if (!/^\d{4}-/u.test(day())) return "Check the year. It should have four digits.";
    if (moments().length === 0)
      return "That time doesn’t exist on that day, because the clocks change then. Enter another one.";
    const start = entered();
    if (start === undefined) return "Choose which of the two times you mean.";
    if (start % STEP_MS !== 0) return "Lessons start in five-minute steps, such as 10:05 or 10:10.";
    if (start <= Date.now()) return "That time is already over. Enter a later one.";
    return start === present ? "The lesson is at that time already. Enter another one." : undefined;
  };
  return {
    choice,
    timezone,
    byHand,
    chooseWay: (way: string) => {
      setByHand(way === OTHER);
      if (way === OTHER && day() === "") setDay(choice.day() ?? "");
    },
    day,
    setDay,
    clock,
    setClock,
    moments,
    which,
    setWhich,
    complaint,
    start: () => {
      if (!byHand()) return choice.start();
      const start = entered();
      return start !== undefined && start % STEP_MS === 0 ? start : undefined;
    },
    gone: () => (byHand() ? undefined : goneText(choice)),
    // Everything that is chosen, as text.
    chosen: () =>
      byHand()
        ? [OTHER, day(), clock(), which()].join(" ")
        : [choice.month(), choice.day(), choice.hour(), choice.start()].join(" "),
  };
}
export type TimeEntryState = ReturnType<typeof createTimeEntry>;

// The id begins the IDs of all controls. The element with the id itself can take the focus.
export function TimeEntry(props: { id: string; entry: TimeEntryState }) {
  const entry = () => props.entry;
  return (
    <fieldset id={props.id} aria-label="Time" tabindex={-1} class="bc-booking">
      <p>All times are in {timezoneText(entry().timezone)}, where you teach.</p>
      <ChoiceField
        name={props.id + "-way"}
        legend="How do you want to choose?"
        value={FREE}
        options={[
          { value: FREE, label: "Choose from your free times" },
          { value: OTHER, label: "Enter another time", detail: "Also outside your hours" },
        ]}
        onChoose={(way) => {
          entry().chooseWay(way);
        }}
      />
      <Show
        when={entry().byHand()}
        fallback={<TimePicker id={props.id} choice={entry().choice} fixed />}
      >
        <div class="bc-hours__range">
          <TimeInput
            id={props.id + "-date"}
            label="Date"
            type="date"
            value={entry().day()}
            onInput={(day) => {
              entry().setDay(day);
            }}
          />
          <TimeInput
            id={props.id + "-clock"}
            label="Start"
            type="time"
            value={entry().clock()}
            onInput={(clock) => {
              entry().setClock(clock);
            }}
          />
        </div>
        <Show when={entry().moments().length > 1}>
          <ChoiceField
            name={props.id + "-which"}
            legend="The clocks show this time twice. Which one?"
            options={entry()
              .moments()
              .map((moment) => ({
                value: String(moment),
                label: clockAt(moment, entry().timezone),
              }))}
            onChoose={(moment) => {
              entry().setWhich(Number(moment));
            }}
          />
        </Show>
      </Show>
    </fieldset>
  );
}
