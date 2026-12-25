import type { Range } from "@bubblychinese/contracts/booking";
import {
  createEffect,
  createMemo,
  createSignal,
  flush,
  For,
  Match,
  onSettled,
  Repeat,
  Show,
  Switch,
  untrack,
} from "solid-js";
import {
  addMonths,
  clockAt,
  commonStarts,
  dayAt,
  daysOf,
  dayText,
  detectTimezone,
  momentText,
  monthOf,
  monthRange,
  monthText,
  placeOf,
  requestsFor,
  runsOf,
  startsIn,
  timezoneChoices,
  timezoneText,
} from "../time";
import { buttonClasses } from "./buttonClasses";
import { Notice } from "./fields";
import { Timeline } from "./Timeline";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const PARTS = [
  { name: "Morning", from: 0, to: 12 },
  { name: "Afternoon", from: 12, to: 18 },
  { name: "Evening", from: 18, to: 24 },
];
// How many further months to look through for the first free time.
const MONTHS_AHEAD = 4;

export type TimesAnswer = { ok: true; value: readonly Range[] } | { ok: false };

interface TimeChoiceOptions {
  // Reads the possible starts in a range of at most 31 days.
  load: (range: Range, signal: AbortSignal) => Promise<TimesAnswer>;
  // How long the lesson lasts.
  minutes: number;
  // The first day to show is the first free one from this moment on.
  near?: number;
  // A start that isn't offered, such as the present one of a lesson that moves.
  hidden?: number;
  // The device's own if missing.
  timezone?: string;
  // The last moment that can be chosen, where the picker ends. Missing means no end.
  last?: () => number | undefined;
}

interface State {
  timezone: string;
  month: string;
  day: string | undefined;
  start: number | undefined;
  // Missing until the month has loaded.
  starts: readonly number[] | undefined;
  status: "loading" | "ready" | "failed";
  // The chosen start, if fresh times no longer contain it.
  gone: number | undefined;
}

// What someone chooses with a TimePicker. Create it in the browser only, because it starts with the
// timezone of the device.
export function createTimeChoice(options: TimeChoiceOptions) {
  const detected = detectTimezone();
  const timezone = options.timezone ?? detected;
  const near = options.near ?? Date.now();
  const end = untrack(() => options.last?.());
  // Signals change a moment after they are set, so the logic reads this copy.
  let state: State = {
    timezone,
    month: monthOf(dayAt(end === undefined ? near : Math.min(near, end), timezone)),
    day: undefined,
    start: undefined,
    starts: undefined,
    status: "loading",
    gone: undefined,
  };
  const [shown, setShown] = createSignal(state);
  const change = (next: Partial<State>) => {
    state = { ...state, ...next };
    setShown(state);
  };
  let running: AbortController | undefined;
  // Until the first answer, or until someone chooses a month.
  let searching = true;

  // The possible starts in a month, or undefined if they can't be read.
  const read = async (month: string, signal: AbortSignal): Promise<number[] | undefined> => {
    const answers = await Promise.all(
      requestsFor(monthRange(month, state.timezone)).map((range) => options.load(range, signal)),
    );
    if (!answers.every((answer) => answer.ok)) return undefined;
    return startsIn(answers.flatMap(({ value }) => value)).filter(
      (start) => start !== options.hidden,
    );
  };
  // The first month with free times, or the present one if none is near.
  const search = async (signal: AbortSignal) => {
    const first = { month: state.month, starts: await read(state.month, signal) };
    let found = first;
    for (let ahead = 1; ahead <= MONTHS_AHEAD && found.starts?.length === 0; ahead += 1) {
      const month = addMonths(first.month, ahead);
      const last = options.last?.();
      if (signal.aborted || (last !== undefined && month > monthOf(dayAt(last, state.timezone))))
        return first;
      // One after the other, because most often the first month is enough.
      // oxlint-disable-next-line no-await-in-loop
      found = { month, starts: await read(month, signal) };
    }
    return found.starts?.length ? found : first;
  };
  const firstDay = (starts: readonly number[]): string | undefined => {
    const today = dayAt(near, state.timezone);
    const days = starts.map((start) => dayAt(start, state.timezone));
    return days.find((day) => day >= today) ?? days[0];
  };

  // Reads the month again and says whether the chosen start is still in it.
  const reload = async (): Promise<"free" | "gone" | "unknown"> => {
    running?.abort();
    const request = new AbortController();
    running = request;
    change({ status: "loading" });
    const { month, starts } = searching
      ? await search(request.signal)
      : { month: state.month, starts: await read(state.month, request.signal) };
    // Another month or timezone was chosen, or the page was left.
    if (request.signal.aborted) return "unknown";
    if (!starts) {
      change({ status: "failed", starts: undefined });
      return "unknown";
    }
    searching = false;
    const { start } = state;
    const isGone = start !== undefined && !starts.includes(start);
    change({
      month,
      starts,
      day: state.day ?? firstDay(starts),
      status: "ready",
      ...(isGone ? { start: undefined, gone: start } : {}),
    });
    return isGone ? "gone" : "free";
  };
  onSettled(() => {
    void reload();
    return () => running?.abort();
  });

  const fresh = { start: undefined, gone: undefined };
  const lastMonth = () => {
    const last = options.last?.();
    return last === undefined ? undefined : monthOf(dayAt(last, shown().timezone));
  };
  const showMonth = (month: string) => {
    searching = false;
    change({ ...fresh, month, day: undefined, starts: undefined });
    void reload();
  };
  // The limit can become known after the picker has opened beyond it.
  createEffect(
    () => lastMonth(),
    (last) => {
      if (last !== undefined && state.month > last) showMonth(last);
    },
  );

  return {
    timezone: () => shown().timezone,
    month: () => shown().month,
    day: () => shown().day,
    start: () => shown().start,
    starts: () => shown().starts,
    status: () => shown().status,
    gone: () => shown().gone,
    minutes: options.minutes,
    hidden: options.hidden,
    // The timezones to offer in any case.
    timezones: [detected, timezone],
    lastMonth,
    reload,
    showMonth,
    chooseDay: (day: string) => {
      change({ ...fresh, day });
    },
    chooseStart: (start: number) => {
      change({ start, gone: undefined });
    },
    // The chosen moment stays, although it can be on another day now.
    chooseTimezone: (next: string) => {
      const { start } = state;
      if (start === undefined) {
        // The open day stays if it is still a free one.
        const isFree = state.starts?.some((free) => dayAt(free, next) === state.day);
        change({ timezone: next, ...(isFree ? {} : { day: undefined }) });
      } else {
        const day = dayAt(start, next);
        const month = monthOf(day);
        change({
          timezone: next,
          day,
          month,
          ...(month === state.month ? {} : { starts: undefined }),
        });
      }
      void reload();
    },
  };
}
export type TimeChoice = ReturnType<typeof createTimeChoice>;

// What to say while the chosen start has disappeared from the fresh times.
export function goneText(choice: TimeChoice): string | undefined {
  const start = choice.gone();
  return start === undefined
    ? undefined
    : momentText(start, choice.timezone()) + " is no longer available. Choose another time.";
}

interface OptionProps {
  id: string;
  name: string;
  // What a screen reader says. It contains the visible text.
  label: string;
  text: string;
  checked: boolean;
  look: "day" | "today" | "time";
  planned?: boolean;
  onChoose: () => void;
}
function Option(props: OptionProps) {
  return (
    <label
      class={[
        "bc-picker__option",
        "bc-picker__option--" + props.look,
        { "bc-picker__planned": props.planned },
      ]}
    >
      <input
        id={props.id}
        type="radio"
        name={props.name}
        aria-label={props.label}
        checked={props.checked}
        onChange={() => {
          props.onChoose();
        }}
      />
      <span aria-hidden="true">{props.text}</span>
    </label>
  );
}

interface TimezoneFieldProps {
  id: string;
  label: string;
  value: string;
  // Offered in any case.
  known: readonly string[];
  hint: string;
  onChoose: (timezone: string) => void;
}
export function TimezoneField(props: TimezoneFieldProps) {
  const regions = createMemo(() => timezoneChoices(...props.known));
  return (
    <div class="bc-field">
      <label for={props.id} class="bc-field__label">
        {props.label}
      </label>
      <select
        id={props.id}
        class="bc-field__input"
        aria-describedby={props.id + "-hint"}
        onChange={(event) => {
          props.onChoose(event.currentTarget.value);
        }}
      >
        <For each={regions()}>
          {({ region, zones }) => (
            <optgroup label={region}>
              <For each={zones}>
                {({ id, name }) => (
                  <option value={id} selected={id === props.value}>
                    {name}
                  </option>
                )}
              </For>
            </optgroup>
          )}
        </For>
      </select>
      <p id={props.id + "-hint"} class="bc-field__hint">
        {props.hint}
      </p>
    </div>
  );
}

// A day and a start, and the timezone they are in. The id begins the IDs of all its controls. With a fixed
// timezone, the page has to say which one it is.
export function TimePicker(props: {
  id: string;
  choice: TimeChoice;
  fixed?: boolean;
  // Stands before the open day.
  lead?: string;
  // Other days that belong to the choice, such as the further dates of a weekly lesson.
  planned?: readonly string[];
}) {
  const choice = () => props.choice;
  const firstMonth = () => monthOf(dayAt(Date.now(), choice().timezone()));
  const canGo = (months: number) => {
    const month = addMonths(choice().month(), months);
    const last = choice().lastMonth();
    return months < 0 ? month >= firstMonth() : last === undefined || month <= last;
  };
  // For buttons that disappear when they are pressed.
  const keepFocus = () => {
    flush();
    document.getElementById(props.id + "-next")?.focus();
  };
  const go = (months: number) => {
    if (canGo(months)) choice().showMonth(addMonths(choice().month(), months));
  };
  const byDay = createMemo(() => {
    const found = new Map<string, number[]>();
    for (const start of choice().starts() ?? []) {
      const day = dayAt(start, choice().timezone());
      const own = found.get(day);
      if (own) own.push(start);
      else found.set(day, [start]);
    }
    return found;
  });
  const today = () => dayAt(Date.now(), choice().timezone());
  const isPlanned = (day: string) =>
    day !== choice().day() && (props.planned?.includes(day) ?? false);
  // The free starts of the open day.
  const starts = createMemo(() => byDay().get(choice().day() ?? "") ?? []);
  // The present time of a lesson that moves lies within a free stretch and doesn't end it.
  const runs = createMemo(() => {
    const { hidden } = choice();
    const own = hidden !== undefined && dayAt(hidden, choice().timezone()) === choice().day();
    return starts().length === 0 ? [] : runsOf(own ? [...starts(), hidden] : starts());
  });
  const common = createMemo(() => commonStarts(starts(), runs(), choice().timezone()));
  const [isExact, setExact] = createSignal(false);
  const parts = createMemo(() => {
    const start = choice().start();
    // While the timeline is open it shows the choice, and the list above it must not grow.
    const listed =
      isExact() || start === undefined || common().includes(start)
        ? common()
        : [...common(), start].toSorted((a, b) => a - b);
    return PARTS.map(({ name, from, to }) => ({
      name,
      starts: listed.filter((time) => {
        const hour = Number(clockAt(time, choice().timezone()).slice(0, 2));
        return hour >= from && hour < to;
      }),
    })).filter((part) => part.starts.length > 0);
  });
  const [changesTimezone, setChangesTimezone] = createSignal(false);
  const days = createMemo(() => daysOf(choice().month()));
  // Weeks begin on Monday.
  const blanks = () => (new Date(choice().month() + "-01T00:00:00Z").getUTCDay() + 6) % 7;
  const MonthButton = (button: { id: string; months: number; label: string; arrow: string }) => (
    <button
      id={props.id + button.id}
      type="button"
      class="bc-picker__turn"
      aria-label={button.label}
      // It keeps the focus when it leads no further.
      aria-disabled={canGo(button.months) ? undefined : "true"}
      onClick={() => {
        go(button.months);
      }}
    >
      <span aria-hidden="true">{button.arrow}</span>
    </button>
  );
  const Days = () => (
    <div class="bc-picker__days">
      <For each={WEEKDAYS}>
        {(weekday) => (
          <span class="bc-picker__weekday" aria-hidden="true">
            {weekday}
          </span>
        )}
      </For>
      <Repeat count={blanks()}>{() => <span aria-hidden="true" />}</Repeat>
      <For each={days()}>
        {(day) => (
          <Show
            when={byDay().has(day)}
            fallback={
              <span
                class={[
                  "bc-picker__none",
                  {
                    "bc-picker__none--today": day === today(),
                    "bc-picker__planned": isPlanned(day),
                  },
                ]}
                aria-hidden="true"
              >
                {Number(day.slice(8))}
              </span>
            }
          >
            <Option
              id={props.id + "-day-" + day}
              name={props.id + "-day"}
              label={
                dayText(day) +
                (day === today() ? ", today" : "") +
                (isPlanned(day) ? ", planned" : "")
              }
              planned={isPlanned(day)}
              text={String(Number(day.slice(8)))}
              look={day === today() ? "today" : "day"}
              checked={choice().day() === day}
              onChoose={() => {
                choice().chooseDay(day);
              }}
            />
          </Show>
        )}
      </For>
    </div>
  );
  const Times = () => (
    <>
      <fieldset class="bc-picker__group" aria-labelledby={props.id + "-open-day"}>
        <For each={parts()} keyed={(part) => part.name}>
          {(part) => (
            <div class="bc-picker__part">
              <p class="bc-field__label">{part().name}</p>
              <div class="bc-picker__times">
                <For each={part().starts}>
                  {(start) => (
                    <Option
                      id={props.id + "-start-" + start}
                      name={props.id + "-start"}
                      label={clockAt(start, choice().timezone())}
                      text={clockAt(start, choice().timezone())}
                      look="time"
                      checked={choice().start() === start}
                      onChoose={() => {
                        choice().chooseStart(start);
                      }}
                    />
                  )}
                </For>
              </div>
            </div>
          )}
        </For>
      </fieldset>
      <Show when={common().length < starts().length}>
        <button
          id={props.id + "-exact"}
          type="button"
          class="bc-text-button bc-picker__exact"
          onClick={() => {
            setExact((open) => !open);
          }}
        >
          {isExact() ? "Hide the timeline" : "Show more times"}
        </button>
        <Show when={isExact()}>
          <Timeline id={props.id} choice={choice()} starts={starts()} runs={runs()} />
        </Show>
      </Show>
    </>
  );
  return (
    <div class="bc-picker">
      <div class="bc-picker__board">
        <fieldset
          class="bc-picker__group"
          aria-label="Day"
          aria-busy={choice().status() === "loading" ? "true" : undefined}
        >
          <div class="bc-picker__month">
            <MonthButton id="-previous" months={-1} label="Previous month" arrow="←" />
            <p aria-live="polite">{monthText(choice().month())}</p>
            <MonthButton id="-next" months={1} label="Next month" arrow="→" />
          </div>
          <Show
            when={choice().status() !== "failed"}
            fallback={
              <Notice tone="waiting">
                <p>We can’t show free times right now. Please try again in a little while.</p>
                <button
                  id={props.id + "-retry"}
                  type="button"
                  class={buttonClasses({ variant: "secondary", size: "sm" })}
                  onClick={() => {
                    void choice().reload();
                    keepFocus();
                  }}
                >
                  Try again
                </button>
              </Notice>
            }
          >
            <Days />
            <Switch>
              <Match when={choice().starts() === undefined}>
                <output class="bc-picker__note">Loading free times…</output>
              </Match>
              <Match when={byDay().size === 0}>
                <output class="bc-picker__note">
                  No free times in {monthText(choice().month())}.
                </output>
                <Show when={canGo(1)}>
                  <button
                    id={props.id + "-show-next"}
                    type="button"
                    class={buttonClasses({ variant: "secondary", size: "sm" })}
                    onClick={() => {
                      go(1);
                      keepFocus();
                    }}
                  >
                    Show {monthText(addMonths(choice().month(), 1))}
                  </button>
                </Show>
              </Match>
            </Switch>
          </Show>
        </fieldset>
        <div class="bc-picker__side">
          <div class="bc-picker__head">
            <Show when={choice().starts() !== undefined && choice().day()}>
              {(day) => (
                <p id={props.id + "-open-day"} class="bc-picker__open-day">
                  {props.lead} {dayText(day())}
                </p>
              )}
            </Show>
            <Show when={!props.fixed}>
              <p class="bc-picker__zone">
                Times in {placeOf(choice().timezone())}{" "}
                <button
                  id={props.id + "-change-timezone"}
                  type="button"
                  class="bc-text-button"
                  aria-label={changesTimezone() ? "Done with the timezone" : "Change timezone"}
                  onClick={() => {
                    setChangesTimezone((open) => !open);
                    flush();
                    document.getElementById(props.id + "-timezone")?.focus();
                  }}
                >
                  {changesTimezone() ? "Done" : "Change"}
                </button>
              </p>
              <Show when={changesTimezone()}>
                <TimezoneField
                  id={props.id + "-timezone"}
                  label="Timezone"
                  value={choice().timezone()}
                  known={choice().timezones}
                  hint={"All times are in " + timezoneText(choice().timezone()) + "."}
                  onChoose={(timezone) => {
                    choice().chooseTimezone(timezone);
                  }}
                />
              </Show>
            </Show>
          </div>
          <Show when={choice().starts() !== undefined && choice().day()}>
            {(day) => (
              <Show
                when={starts().length > 0}
                fallback={
                  <output class="bc-picker__note">No free times left on {dayText(day())}.</output>
                }
              >
                <Times />
              </Show>
            )}
          </Show>
        </div>
      </div>
    </div>
  );
}
