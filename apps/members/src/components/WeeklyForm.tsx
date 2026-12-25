import type { Lesson, PlannedDate, Weekly } from "@bubblychinese/contracts";
import { LESSON_MINUTES, MAX_SERIES } from "@bubblychinese/contracts/booking";
import {
  createLeft,
  createRetryKey,
  createSeriesPlanner,
  createTask,
  everyText,
  failureMessage,
  leaveIfEnded,
  Notice,
  PlanProblem,
  SubmitButton,
  WeekdayChoice,
  type Lessons,
  type SeriesPlannerState,
} from "@bubblychinese/portal-ui";
import { portalClient } from "@bubblychinese/portal-ui/client";
import { buttonClasses, clockAt, dayText, TimePicker, type TimeChoice } from "@bubblychinese/ui";
import { createMemo, createSignal, flush, For, Show, untrack } from "solid-js";

const ID = "book-series";
// How many lessons to begin with.
const USUAL = 4;
const COUNTS = Array.from({ length: MAX_SERIES }, (_, index) => index + 1);
const CHANGED =
  "You changed your choice in the meantime, so nothing was booked. Press the button again.";

const buttonText = (count: number) =>
  count === 0 ? "Book lessons" : count === 1 ? "Book 1 lesson" : `Book ${count} lessons`;

const shortFormat = new Intl.DateTimeFormat("en-GB", {
  weekday: "short",
  day: "numeric",
  month: "long",
  timeZone: "UTC",
});
// Thu 14 January
const shortDay = (day: string) =>
  shortFormat.format(Date.parse(day + "T00:00:00Z")).replace(",", "");

const REASONS: Record<Exclude<PlannedDate["status"], "free" | "skipped">, string> = {
  taken: "This time isn’t free.",
  lesson: "You have another lesson at this time or less than 15 minutes away.",
  outside: "This time can’t be booked on this day.",
  "clock-change": "The clocks change on this day. Choose a time or skip it.",
  "no-lesson": "You have no lesson left for this date.",
};
const reasonFor = ({ status }: PlannedDate) =>
  status === "free" || status === "skipped" ? undefined : REASONS[status];

function CountField(props: { value: number; onChange: (count: number) => void }) {
  const Step = (step: { id: string; by: number; label: string; sign: string }) => {
    const next = () => props.value + step.by;
    const isPossible = () => next() >= 1 && next() <= MAX_SERIES;
    return (
      <button
        id={ID + step.id}
        type="button"
        class="bc-timeline__step"
        aria-label={step.label}
        aria-disabled={isPossible() ? undefined : "true"}
        onClick={() => {
          if (isPossible()) props.onChange(next());
        }}
      >
        <span aria-hidden="true">{step.sign}</span>
      </button>
    );
  };
  return (
    <div class="bc-field">
      <label for={ID + "-count"} class="bc-field__label">
        Number of lessons
      </label>
      <div class="bc-weekly__count">
        <Step id="-fewer" by={-1} label="One lesson fewer" sign="−" />
        <select
          id={ID + "-count"}
          class="bc-field__input"
          onChange={(event) => {
            props.onChange(Number(event.currentTarget.value));
          }}
        >
          <For each={COUNTS}>
            {(count) => (
              <option value={count} selected={count === props.value}>
                {count}
              </option>
            )}
          </For>
        </select>
        <Step id="-more" by={1} label="One lesson more" sign="+" />
      </div>
    </div>
  );
}

// The row stays when its buttons change.
function focusRow(day: string) {
  flush();
  document.getElementById(ID + "-row-" + day)?.focus();
}

function WeeklyDates(props: { planner: SeriesPlannerState }) {
  const planner = () => props.planner;
  const isLoading = () => planner().status() === "loading";
  const clock = (start: number) => clockAt(start, planner().timezone());
  const Action = (action: { id: string; day: string; text: string; onPress: () => void }) => (
    <button
      id={ID + action.id + action.day}
      type="button"
      class="bc-text-button"
      aria-label={action.text + ", " + dayText(action.day)}
      aria-disabled={isLoading() ? "true" : undefined}
      onClick={() => {
        if (isLoading()) return;
        action.onPress();
      }}
    >
      {action.text}
    </button>
  );
  return (
    <ul
      class="bc-weekly__dates"
      aria-label="Planned lessons"
      aria-busy={isLoading() ? "true" : undefined}
    >
      <For each={planner().dates()} keyed={(date) => date.day}>
        {(date) => {
          const { day } = untrack(date);
          const reason = () => reasonFor(date());
          const isOpen = () => planner().openDay() === day || date().status === "clock-change";
          return (
            <li
              id={ID + "-row-" + day}
              tabindex={-1}
              class={["bc-weekly__date", { "bc-weekly__date--blocked": reason() !== undefined }]}
            >
              <div class="bc-weekly__line">
                <strong>{shortDay(day)}</strong>
                <span>
                  <Show when={date().status !== "skipped"} fallback="Skipped">
                    <Show when={date().startsAt}>
                      {(start) => (
                        <>
                          {clock(start())}–{clock(start() + LESSON_MINUTES.lesson * 60_000)}
                        </>
                      )}
                    </Show>
                  </Show>
                </span>
                <Show
                  when={date().status === "skipped"}
                  fallback={
                    <Show when={reason() === undefined}>
                      <Action
                        id="-skip-"
                        day={day}
                        text="Skip"
                        onPress={() => {
                          planner().skipDay(day);
                          focusRow(day);
                        }}
                      />
                    </Show>
                  }
                >
                  <Action
                    id="-include-"
                    day={day}
                    text="Include"
                    onPress={() => {
                      planner().includeDay(day);
                      focusRow(day);
                    }}
                  />
                </Show>
              </div>
              <Show when={date().outstanding && reason() === undefined}>
                <p class="bc-field__hint">Not part of a package. You pay Ines later.</p>
              </Show>
              <Show when={reason()}>
                {(text) => (
                  <>
                    <p>{text()}</p>
                    <Show when={isOpen() && date().choices.length > 0}>
                      <fieldset
                        id={ID + "-choices-" + day}
                        tabindex={-1}
                        class="bc-weekly__choices"
                      >
                        <legend class="bc-visually-hidden">Other times on {dayText(day)}</legend>
                        <div class="bc-picker__times">
                          <For each={date().choices}>
                            {(choice) => (
                              <label class="bc-picker__option bc-picker__option--time">
                                <input
                                  id={ID + "-choice-" + choice}
                                  type="radio"
                                  name={ID + "-choice-" + day}
                                  aria-label={clock(choice)}
                                  onChange={() => {
                                    planner().chooseTime(day, choice);
                                    focusRow(day);
                                  }}
                                />
                                <span aria-hidden="true">{clock(choice)}</span>
                              </label>
                            )}
                          </For>
                        </div>
                      </fieldset>
                    </Show>
                    <div class="bc-weekly__actions">
                      <Show when={date().choices.length > 0 && date().status !== "clock-change"}>
                        <Action
                          id="-other-"
                          day={day}
                          text={isOpen() ? "Hide other times" : "Choose another time"}
                          onPress={() => {
                            const opens = !isOpen();
                            planner().setOpenDay(opens ? day : undefined);
                            flush();
                            if (opens) document.getElementById(ID + "-choices-" + day)?.focus();
                          }}
                        />
                      </Show>
                      <Action
                        id="-skip-"
                        day={day}
                        text="Skip"
                        onPress={() => {
                          planner().skipDay(day);
                          focusRow(day);
                        }}
                      />
                    </div>
                  </>
                )}
              </Show>
            </li>
          );
        }}
      </For>
    </ul>
  );
}

export function WeeklyForm(props: {
  // Where the first lesson is chosen.
  choice: TimeChoice;
  // How many lessons are left.
  available: number;
  reloadPackages: () => Promise<boolean>;
  lessons: Lessons;
  onBooked: (lessons: readonly Lesson[], timezone: string) => void;
}) {
  const choice = untrack(() => props.choice);
  const [problem, setProblem] = createSignal<string>();
  const [unsure, setUnsure] = createSignal<readonly number[]>();
  let lost: { details: string; starts: readonly number[] } | undefined;
  const { busy, run } = createTask();
  const retry = createRetryKey();
  const left = createLeft();

  const planner = createSeriesPlanner({
    timezone: () => choice.timezone(),
    first: () => choice.start(),
    mode: "member",
    initial: { count: untrack(() => Math.min(props.available || USUAL, USUAL)) },
    load: async (draft, signal) => {
      const result = await portalClient.planLessons(draft, signal);
      return result.ok
        ? { ok: true, dates: result.value, data: result.value }
        : { ok: false, failure: result.failure };
    },
    onUserChange: () => {
      setProblem(undefined);
    },
  });

  const show = (created: readonly Lesson[]) => {
    retry.done();
    for (const entry of created) props.lessons.update(entry);
    props.onBooked(created, choice.timezone());
  };

  const lookUp = async (starts: readonly number[]): Promise<"booked" | "absent" | "unknown"> => {
    const arrived = await props.lessons.reload();
    flush();
    if (left()) return "unknown";
    setUnsure(arrived ? undefined : starts);
    if (!arrived) return "unknown";
    const found = (props.lessons.value() ?? []).filter(
      ({ startsAt, state }) =>
        starts.includes(startsAt) && (state === "booked" || state === "holding"),
    );
    if (found.length < starts.length) return "absent";
    show(found);
    return "booked";
  };

  const submit = (event: SubmitEvent) => {
    event.preventDefault();
    void run(async () => {
      setProblem(undefined);
      const draft = planner.currentDraft();
      const weekly: Weekly | undefined = planner.currentRule();
      if (!planner.canSubmit() || !draft || !weekly || !draft.starts || draft.starts.length === 0)
        return;
      const starts = draft.starts;
      const booking = { timezone: choice.timezone(), weekly, starts };
      const details = JSON.stringify(booking);
      const about = planner.draftKey();
      if (lost && lost.details !== details) {
        if ((await lookUp(lost.starts)) !== "absent") return;
        if (left()) return;
        if (planner.draftKey() !== about) {
          setProblem(CHANGED);
          return;
        }
      }
      const result = await portalClient.bookLessons(booking, retry.keyFor(booking));
      if (left()) return;
      if (result.ok) {
        show(result.value);
        return;
      }
      const { failure } = result;
      if (leaveIfEnded(failure)) return;
      if (failure === "TemporaryFailure") {
        lost = { details, starts };
        if ((await lookUp(starts)) === "absent")
          setProblem(
            planner.draftKey() !== about
              ? "These lessons aren’t booked so far."
              : "These lessons aren’t booked so far. Press the button again. They can’t be booked twice.",
          );
        return;
      }
      lost = undefined;
      setUnsure(undefined);
      if (planner.draftKey() !== about) return;
      if (failure === "Throttled" || failure === "Forbidden" || failure === "NotFound") {
        setProblem(failureMessage(failure));
        return;
      }
      const [planState] = await Promise.all([planner.reload(), props.reloadPackages()]);
      flush();
      if (left() || planner.draftKey() !== about) return;
      if (failure === "Validation") {
        if (planState === "failed" && planner.failure() === "Validation") return;
        if (planState !== "ready" || !planner.hasBlocked()) {
          setProblem(failureMessage(failure));
          return;
        }
      } else if (planState === "failed" || planState === "conflict") {
        return;
      }
      setProblem(
        "One of the chosen times is no longer available, or your lessons changed. Review the marked dates and try again.",
      );
    });
  };

  const check = (starts: readonly number[]) =>
    run(async () => {
      if ((await lookUp(starts)) === "absent")
        setProblem("These lessons aren’t booked so far. Press the button again.");
    });

  const active = createMemo(() => planner.dates().filter(({ status }) => status !== "skipped"));
  const blocked = () => active().filter(({ status }) => status !== "free").length;
  const count = () => Number(planner.countText());

  return (
    <form
      method="post"
      novalidate
      aria-label="Book weekly lessons"
      onSubmit={submit}
      class="bc-checkout"
    >
      <div class="bc-checkout__main">
        <TimePicker
          id="book"
          choice={choice}
          lead="First lesson:"
          planned={active().map(({ day }) => day)}
        />
        <section class="bc-weekly" aria-labelledby="book-weekly-title">
          <h2 id="book-weekly-title">
            {planner.enabled() ? everyText(planner.weekdays(), planner.time()) : "Every week"}
          </h2>
          <Show
            when={planner.enabled()}
            fallback={
              <p class="bc-field__hint">
                Choose the day and time of your first lesson. Then decide how often to repeat it.
              </p>
            }
          >
            <div class="bc-weekly__rule">
              <WeekdayChoice id={ID} planner={planner} />
              <CountField value={count()} onChange={planner.setCount} />
            </div>
          </Show>
        </section>
      </div>
      <div id={ID} tabindex={-1} class="bc-checkout__side">
        <h2>Your lessons</h2>
        <Show
          when={planner.enabled()}
          fallback={<p class="bc-field__hint">Your dates appear here.</p>}
        >
          <Show when={planner.status() === "loading" && planner.dates().length === 0}>
            <output class="bc-picker__note">Checking dates…</output>
          </Show>
          <Show when={problem() === undefined}>
            <PlanProblem id={ID} planner={planner} />
          </Show>
          <Show when={planner.dates().length > 0}>
            <WeeklyDates planner={planner} />
          </Show>
          <Show when={blocked() > 0}>
            <p>
              {blocked() === 1
                ? "One date can’t be booked like this."
                : blocked() + " dates can’t be booked like this."}{" "}
              Choose another time or skip {blocked() === 1 ? "it" : "them"}.
            </p>
          </Show>
        </Show>
        <Show when={unsure()}>
          {(starts) => (
            <Notice tone="problem">
              <p>We didn’t get an answer, so we can’t tell whether these lessons are booked.</p>
              <button
                id="book-check"
                type="button"
                class={buttonClasses({ variant: "secondary", size: "sm" })}
                aria-disabled={busy() ? "true" : undefined}
                onClick={() => void check(starts())}
              >
                Check again
              </button>
            </Notice>
          )}
        </Show>
        <Show when={problem()}>{(message) => <Notice tone="problem">{message()}</Notice>}</Show>
        <SubmitButton id="book-submit" busy={busy() && "Booking…"} disabled={!planner.canSubmit()}>
          {buttonText(active().length)}
        </SubmitButton>
      </div>
    </form>
  );
}
