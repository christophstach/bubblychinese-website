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
  dayAt,
  daysOf,
  dayText,
  detectTimezone,
  hoursOn,
  momentText,
  monthOf,
  monthRange,
  monthText,
  requestsFor,
  startsIn,
  timezoneChoices,
  timezoneText,
} from "../time";
import { buttonClasses } from "./buttonClasses";
import { Notice } from "./fields";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export type TimesAnswer = { ok: true; value: readonly Range[] } | { ok: false };

interface TimeChoiceOptions {
  // Reads the possible starts in a range of at most 31 days.
  load: (range: Range, signal: AbortSignal) => Promise<TimesAnswer>;
  // The first month to show contains this moment.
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
  // The label of the chosen hour.
  hour: string | undefined;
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
    hour: undefined,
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

  // Reads the month again and says whether the chosen start is still in it.
  const reload = async (): Promise<"free" | "gone" | "unknown"> => {
    running?.abort();
    const request = new AbortController();
    running = request;
    change({ status: "loading" });
    const answers = await Promise.all(
      requestsFor(monthRange(state.month, state.timezone)).map((range) =>
        options.load(range, request.signal),
      ),
    );
    // Another month or timezone was chosen, or the page was left.
    if (request.signal.aborted) return "unknown";
    if (!answers.every((answer) => answer.ok)) {
      change({ status: "failed", starts: undefined });
      return "unknown";
    }
    const starts = startsIn(answers.flatMap(({ value }) => value)).filter(
      (start) => start !== options.hidden,
    );
    const { start } = state;
    const isGone = start !== undefined && !starts.includes(start);
    change({ starts, status: "ready", ...(isGone ? { start: undefined, gone: start } : {}) });
    return isGone ? "gone" : "free";
  };
  onSettled(() => {
    void reload();
    return () => running?.abort();
  });

  const fresh = { hour: undefined, start: undefined, gone: undefined };
  const lastMonth = () => {
    const last = options.last?.();
    return last === undefined ? undefined : monthOf(dayAt(last, shown().timezone));
  };
  const showMonth = (month: string) => {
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
    hour: () => shown().hour,
    start: () => shown().start,
    starts: () => shown().starts,
    status: () => shown().status,
    gone: () => shown().gone,
    // The timezones to offer in any case.
    timezones: [detected, timezone],
    lastMonth,
    reload,
    showMonth,
    chooseDay: (day: string | undefined) => {
      change({ ...fresh, day });
    },
    chooseHour: (hour: string) => {
      change({ ...fresh, hour });
    },
    chooseStart: (start: number) => {
      change({ start, gone: undefined });
    },
    // The chosen moment stays, although its day and hour can have other names now.
    chooseTimezone: (next: string) => {
      const { start } = state;
      if (start === undefined) change({ timezone: next, hour: undefined });
      else {
        const day = dayAt(start, next);
        const month = monthOf(day);
        const hours = hoursOn(day, state.starts ?? [start], next);
        change({
          timezone: next,
          day,
          month,
          hour: hours.find(({ starts }) => starts.includes(start))?.label,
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
  onChoose: () => void;
}
function Option(props: OptionProps) {
  return (
    <label class="bc-picker__option">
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

// A timezone, a day, an hour and a start. The id begins the IDs of all its controls. With a fixed
// timezone, the page has to say which one it is.
export function TimePicker(props: { id: string; choice: TimeChoice; fixed?: boolean }) {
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
  const hours = createMemo(() => {
    const day = choice().day();
    return day === undefined ? [] : hoursOn(day, byDay().get(day) ?? [], choice().timezone());
  });
  const hour = createMemo(() => hours().find(({ label }) => label === choice().hour()));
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
  return (
    <div class="bc-picker">
      <Show when={!props.fixed}>
        <TimezoneField
          id={props.id + "-timezone"}
          label="Timezone"
          value={choice().timezone()}
          known={choice().timezones}
          hint={"All times below are in " + timezoneText(choice().timezone()) + "."}
          onChoose={(timezone) => {
            choice().chooseTimezone(timezone);
          }}
        />
      </Show>
      <div class="bc-picker__board">
        <fieldset
          class="bc-picker__group"
          aria-busy={choice().status() === "loading" ? "true" : undefined}
        >
          <legend class="bc-field__label">Day</legend>
          <div class="bc-picker__month">
            <MonthButton id="-previous" months={-1} label="Previous month" arrow="←" />
            <p aria-live="polite">{monthText(choice().month())}</p>
            <MonthButton id="-next" months={1} label="Next month" arrow="→" />
          </div>
          <Switch>
            <Match when={choice().status() === "failed"}>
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
            </Match>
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
            <Match when={byDay().size > 0}>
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
                        <span class="bc-picker__none" aria-hidden="true">
                          {Number(day.slice(8))}
                        </span>
                      }
                    >
                      <Option
                        id={props.id + "-day-" + day}
                        name={props.id + "-day"}
                        label={dayText(day)}
                        text={String(Number(day.slice(8)))}
                        checked={choice().day() === day}
                        onChoose={() => {
                          choice().chooseDay(day);
                        }}
                      />
                    </Show>
                  )}
                </For>
              </div>
            </Match>
          </Switch>
        </fieldset>
        <Show when={choice().starts() !== undefined && choice().day()}>
          {(day) => (
            <Show
              when={hours().length > 0}
              fallback={
                <output class="bc-picker__note">No free times left on {dayText(day())}.</output>
              }
            >
              <fieldset class="bc-picker__group">
                <legend class="bc-field__label">Hour on {dayText(day())}</legend>
                <div class="bc-picker__times">
                  <For each={hours()} keyed={(entry) => entry.label}>
                    {(entry) => (
                      <Option
                        id={props.id + "-hour-" + entry().label.replaceAll(/\W+/gu, "-")}
                        name={props.id + "-hour"}
                        label={entry().label + " o’clock"}
                        text={entry().label}
                        checked={hour()?.label === entry().label}
                        onChoose={() => {
                          choice().chooseHour(entry().label);
                        }}
                      />
                    )}
                  </For>
                </div>
              </fieldset>
            </Show>
          )}
        </Show>
        <Show when={hour()}>
          {(chosen) => (
            <fieldset class="bc-picker__group">
              <legend class="bc-field__label">Start</legend>
              <div class="bc-picker__times">
                <For each={chosen().starts}>
                  {(start) => (
                    <Option
                      id={props.id + "-start-" + start}
                      name={props.id + "-start"}
                      label={clockAt(start, choice().timezone())}
                      text={clockAt(start, choice().timezone())}
                      checked={choice().start() === start}
                      onChoose={() => {
                        choice().chooseStart(start);
                      }}
                    />
                  )}
                </For>
              </div>
            </fieldset>
          )}
        </Show>
        <Show when={byDay().size > 0 && choice().day() === undefined}>
          <p class="bc-picker__hint">Choose a day to see its times.</p>
        </Show>
      </div>
    </div>
  );
}
