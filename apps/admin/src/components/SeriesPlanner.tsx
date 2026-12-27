import type { DateStatus, PlannedDate, Warning, Weekly } from "@bubblychinese/contracts";
import { MAX_SERIES } from "@bubblychinese/contracts/booking";
import {
  Badge,
  buttonClasses,
  ChoiceField,
  clockAt,
  dayText,
  momentText,
  timezoneText,
  type BadgeTone,
} from "@bubblychinese/ui";
import {
  focusElement,
  PlanProblem,
  WEEKDAYS,
  WeekdayChoice,
  type SeriesMode,
  type SeriesPlannerState,
} from "@bubblychinese/ui/portal";
import { For, Show } from "solid-js";

const WARNING_LABELS: Record<Warning, string> = {
  "outside-hours": "Outside your hours",
  notice: "Shorter than your notice",
  horizon: "Further ahead than students can book",
  appointment: "Overlaps something in your calendar",
  "no-lesson": "No package covers it",
  late: "Too late for the student to move",
};

const STATUS_BADGES: Record<DateStatus, { tone: BadgeTone; label: string }> = {
  free: { tone: "matcha", label: "Free" },
  taken: { tone: "coral", label: "Taken" },
  lesson: { tone: "coral", label: "Lesson clash" },
  outside: { tone: "caramel", label: "Outside hours" },
  "clock-change": { tone: "mango", label: "Clock change" },
  "no-lesson": { tone: "mango", label: "No lesson left" },
  skipped: { tone: "caramel", label: "Skipped" },
};

function describeRule(weekly: Weekly): string {
  const names = weekly.weekdays
    .toSorted((a, b) => a - b)
    .map((day) => WEEKDAYS.find((entry) => entry.value === day)?.plural ?? "");
  const daysLabel =
    names.length <= 1
      ? (names[0] ?? "")
      : names.slice(0, -1).join(", ") + " and " + (names.at(-1) ?? "");
  const endLabel =
    "count" in weekly.end
      ? weekly.end.count + (weekly.end.count === 1 ? " lesson" : " lessons")
      : "until " + dayText(weekly.end.lastDay);
  return `${daysLabel} at ${weekly.time}, ${endLabel}`;
}

function detailText(date: PlannedDate, mode: SeriesMode): string | undefined {
  if (date.status === "clock-change")
    return "The clocks change on this day. Choose a time or skip it.";
  if (date.status === "lesson")
    return mode === "member"
      ? "Another lesson is at this time or less than 15 minutes away."
      : "This student already has a lesson then, or less than 15 minutes away.";
  if (date.status === "taken")
    return date.warnings.length > 0
      ? "Your calendar has something else then. You can confirm to book over it, pick another time, or skip it."
      : "This time isn’t free.";
  if (date.status === "outside")
    return date.warnings.length > 0
      ? date.warnings.map((warning) => WARNING_LABELS[warning]).join(". ") + "."
      : "Outside booking hours, too soon, too far ahead, or already over.";
  if (date.status === "no-lesson")
    return mode === "member"
      ? "No package covers this date."
      : "No package covers this date. Confirm to leave payment open.";
  if (date.status === "free" && date.warnings.length > 0)
    return date.warnings.map((warning) => WARNING_LABELS[warning]).join(". ") + ".";
  return undefined;
}

export function SeriesPlanner<T = readonly PlannedDate[]>(props: {
  id: string;
  planner: SeriesPlannerState<T>;
  // Shown alongside student times when they differ.
  teachingTimezone?: string;
}) {
  const planner = () => props.planner;
  const id = () => props.id;
  let countInput: HTMLInputElement | undefined;
  let lastDayInput: HTMLInputElement | undefined;
  const ruleError = () => {
    const rule = planner().validRule();
    return rule.ok ? undefined : rule;
  };
  const showTeacherTime = () =>
    props.teachingTimezone !== undefined && props.teachingTimezone !== planner().timezone();

  return (
    <fieldset id={id()} tabindex={-1} class="bc-series">
      <legend class="bc-visually-hidden">Weekly schedule</legend>
      <p class="bc-field__hint">
        Weekly days and times are in {timezoneText(planner().timezone())}.
      </p>
      <WeekdayChoice id={id()} planner={planner()} />

      <div class="bc-hours__range">
        <div class="bc-field">
          <label for={id() + "-time"} class="bc-field__label">
            Time
          </label>
          <input
            id={id() + "-time"}
            type="time"
            step={300}
            defaultValue={planner().time()}
            class="bc-field__input"
            aria-invalid={ruleError()?.field === "time" ? "true" : undefined}
            aria-describedby={ruleError()?.field === "time" ? id() + "-time-error" : undefined}
            onInput={(event) => {
              planner().setTime(event.currentTarget.value);
            }}
          />
          <Show when={ruleError()?.field === "time" ? ruleError()?.message : undefined}>
            {(message) => (
              <p id={id() + "-time-error"} role="alert" class="bc-field__error">
                {message()}
              </p>
            )}
          </Show>
        </div>

        <div class="bc-field">
          <label for={id() + "-first-day"} class="bc-field__label">
            First day
          </label>
          <input
            id={id() + "-first-day"}
            type="date"
            defaultValue={planner().firstDay()}
            class="bc-field__input"
            aria-invalid={ruleError()?.field === "firstDay" ? "true" : undefined}
            aria-describedby={
              ruleError()?.field === "firstDay" ? id() + "-first-day-error" : undefined
            }
            onInput={(event) => {
              planner().setFirstDay(event.currentTarget.value);
            }}
          />
          <Show when={ruleError()?.field === "firstDay" ? ruleError()?.message : undefined}>
            {(message) => (
              <p id={id() + "-first-day-error"} role="alert" class="bc-field__error">
                {message()}
              </p>
            )}
          </Show>
        </div>
      </div>

      <ChoiceField
        id={id() + "-end-mode"}
        name={id() + "-end-mode"}
        legend="How long?"
        value={planner().endMode()}
        options={[
          { value: "count", label: "By lesson count" },
          { value: "lastDay", label: "By end date" },
        ]}
        onChoose={(value) => {
          planner().changeEndMode(value === "lastDay" ? "lastDay" : "count");
        }}
      />

      <Show
        when={planner().endMode() === "count"}
        fallback={
          <div class="bc-field">
            <label for={id() + "-last-day"} class="bc-field__label">
              End date
            </label>
            <input
              id={id() + "-last-day"}
              type="date"
              defaultValue={planner().lastDay()}
              class="bc-field__input"
              aria-invalid={ruleError()?.field === "lastDay" ? "true" : undefined}
              aria-describedby={
                ruleError()?.field === "lastDay" ? id() + "-last-day-error" : undefined
              }
              ref={(element) => {
                lastDayInput = element;
              }}
              onInput={(event) => {
                planner().setLastDay(event.currentTarget.value);
              }}
            />
            <Show when={ruleError()?.field === "lastDay" ? ruleError()?.message : undefined}>
              {(message) => (
                <p id={id() + "-last-day-error"} role="alert" class="bc-field__error">
                  {message()}
                </p>
              )}
            </Show>
          </div>
        }
      >
        <div class="bc-field">
          <label for={id() + "-count"} class="bc-field__label">
            Number of lessons
          </label>
          <input
            id={id() + "-count"}
            type="number"
            inputmode="numeric"
            min={1}
            max={MAX_SERIES}
            defaultValue={planner().countText()}
            class="bc-field__input"
            aria-invalid={ruleError()?.field === "count" ? "true" : undefined}
            aria-describedby={
              id() +
              "-count-hint" +
              (ruleError()?.field === "count" ? " " + id() + "-count-error" : "")
            }
            ref={(element) => {
              countInput = element;
            }}
            onInput={(event) => {
              planner().setCountText(event.currentTarget.value);
            }}
          />
          <p id={id() + "-count-hint"} class="bc-field__hint">
            Up to {MAX_SERIES} dates, including any you skip.
          </p>
          <Show when={ruleError()?.field === "count" ? ruleError()?.message : undefined}>
            {(message) => (
              <p id={id() + "-count-error"} role="alert" class="bc-field__error">
                {message()}
              </p>
            )}
          </Show>
        </div>
      </Show>

      <Show when={planner().currentRule()}>
        {(rule) => <p class="bc-series__summary">{describeRule(rule())}</p>}
      </Show>

      <Show when={planner().enabled() && planner().validRule().ok}>
        <Show when={planner().status() === "loading" && planner().dates().length === 0}>
          <output class="bc-picker__note">Checking dates…</output>
        </Show>

        <PlanProblem id={id()} planner={planner()} />

        <Show when={planner().dates().length > 0}>
          <div
            class="bc-series__dates"
            aria-busy={planner().status() === "loading" ? "true" : undefined}
          >
            <ul class="bc-series__list" aria-label="Planned lessons">
              <For each={planner().dates()} keyed={(date) => date.day}>
                {(dateAccessor) => {
                  const date = () => dateAccessor();
                  const badge = () => STATUS_BADGES[date().status];
                  const detail = () => detailText(date(), planner().mode);
                  const isOpen = () =>
                    planner().openDay() === date().day || date().status === "clock-change";
                  return (
                    <li id={id() + "-row-" + date().day} tabindex={-1} class="bc-series__row">
                      <div class="bc-series__row-head">
                        <div class="bc-series__when">
                          <strong>{dayText(date().day)}</strong>
                          <Show when={date().startsAt}>
                            {(start) => (
                              <span class="bc-series__clock">
                                {clockAt(start(), planner().timezone())}
                                <Show when={showTeacherTime() && props.teachingTimezone}>
                                  {(teacherZone) => (
                                    <span class="bc-series__teacher">
                                      {" "}
                                      ({momentText(start(), teacherZone())},{" "}
                                      {timezoneText(teacherZone())})
                                    </span>
                                  )}
                                </Show>
                              </span>
                            )}
                          </Show>
                        </div>
                        <div class="bc-series__badges">
                          <Badge tone={badge().tone}>{badge().label}</Badge>
                          <Show when={date().outstanding && date().status !== "no-lesson"}>
                            <Badge tone="mango">Payment open</Badge>
                          </Show>
                          <Show when={date().status === "free" && date().warnings.length > 0}>
                            <Badge tone="mango">Needs confirmation</Badge>
                          </Show>
                        </div>
                      </div>

                      <Show when={detail()}>
                        {(text) => <p class="bc-field__hint">{text()}</p>}
                      </Show>

                      <div class="bc-portal-actions">
                        <Show when={date().status === "skipped"}>
                          <button
                            id={id() + "-include-" + date().day}
                            type="button"
                            class={buttonClasses({ variant: "secondary", size: "sm" })}
                            aria-disabled={planner().status() === "loading" ? "true" : undefined}
                            onClick={() => {
                              planner().includeDay(date().day);
                              focusElement(id() + "-row-" + date().day);
                            }}
                          >
                            Include
                          </button>
                        </Show>
                        <Show when={date().status !== "skipped"}>
                          <Show
                            when={date().choices.length > 0 && date().status !== "clock-change"}
                          >
                            <button
                              id={id() + "-other-" + date().day}
                              type="button"
                              class={buttonClasses({ variant: "secondary", size: "sm" })}
                              aria-disabled={planner().status() === "loading" ? "true" : undefined}
                              aria-expanded={planner().openDay() === date().day ? "true" : "false"}
                              onClick={() => {
                                if (planner().status() === "loading") return;
                                const next =
                                  planner().openDay() === date().day ? undefined : date().day;
                                planner().setOpenDay(next);
                                if (next !== undefined)
                                  focusElement(id() + "-choices-" + date().day);
                              }}
                            >
                              Other time
                            </button>
                          </Show>
                          <button
                            id={id() + "-skip-" + date().day}
                            type="button"
                            class="bc-text-button"
                            aria-disabled={planner().status() === "loading" ? "true" : undefined}
                            onClick={() => {
                              planner().skipDay(date().day);
                              focusElement(id() + "-row-" + date().day);
                            }}
                          >
                            Skip
                          </button>
                        </Show>
                      </div>

                      <Show when={isOpen() && date().choices.length > 0}>
                        <fieldset
                          id={id() + "-choices-" + date().day}
                          tabindex={-1}
                          class="bc-series__choices"
                        >
                          <legend class="bc-field__label">
                            Other times on {dayText(date().day)}
                          </legend>
                          <div class="bc-picker__times">
                            <For each={date().choices}>
                              {(choice) => (
                                <label class="bc-picker__option bc-picker__option--time">
                                  <input
                                    id={id() + "-choice-" + choice}
                                    type="radio"
                                    name={id() + "-choice-" + date().day}
                                    aria-label={clockAt(choice, planner().timezone())}
                                    onChange={() => {
                                      planner().chooseTime(date().day, choice);
                                      focusElement(id() + "-row-" + date().day);
                                    }}
                                  />
                                  <span aria-hidden="true">
                                    {clockAt(choice, planner().timezone())}
                                  </span>
                                </label>
                              )}
                            </For>
                          </div>
                          <Show when={date().status !== "clock-change"}>
                            <button
                              id={id() + "-choices-close-" + date().day}
                              type="button"
                              class="bc-text-button"
                              onClick={() => {
                                planner().setOpenDay(undefined);
                                focusElement(id() + "-other-" + date().day);
                              }}
                            >
                              Keep current time
                            </button>
                          </Show>
                        </fieldset>
                      </Show>
                    </li>
                  );
                }}
              </For>
            </ul>
            <div class="bc-portal-actions">
              <button
                id={id() + "-add-week"}
                type="button"
                class={buttonClasses({ variant: "secondary", size: "sm" })}
                disabled={!planner().canAddWeek() ? true : undefined}
                aria-disabled={planner().status() === "loading" ? "true" : undefined}
                onClick={() => {
                  planner().addWeek(
                    (value) => {
                      if (countInput) countInput.value = value;
                    },
                    (value) => {
                      if (lastDayInput) lastDayInput.value = value;
                    },
                  );
                }}
              >
                Add a week
              </button>
            </div>
          </div>
        </Show>
      </Show>
    </fieldset>
  );
}
