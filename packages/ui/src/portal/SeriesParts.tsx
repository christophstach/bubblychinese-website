import type { FailureTag, PlannedDate } from "@bubblychinese/contracts";
import { failureMessage } from "@bubblychinese/portal";
import { flush, For, Show } from "solid-js";
import { buttonClasses } from "../components/buttonClasses";
import { Notice } from "../components/fields";
import { WEEKDAYS, type SeriesMode, type SeriesPlannerState } from "./series";

function planFailureMessage(failure: FailureTag | undefined, mode: SeriesMode): string {
  if (failure === "Validation")
    return mode === "rest"
      ? "Check the weekly rule and try again. None of the dates can be planned as entered."
      : "Check the weekly rule and try again.";
  if (failure === "Forbidden")
    return mode === "member"
      ? "You can’t book weekly lessons right now."
      : "This student can’t be booked right now.";
  if (failure === "NotFound") {
    if (mode === "rest") return "This lesson couldn’t be found. Go back to All lessons and reload.";
    if (mode === "admin") return "This student couldn’t be found. Go back to Students and reload.";
    return "We couldn’t find your booking details. Reload and try again.";
  }
  if (failure === "Throttled") return failureMessage(failure);
  return "We can’t show free times right now. Please try again in a little while.";
}

function planConflictMessage(mode: SeriesMode): string {
  if (mode === "rest")
    return "This series can’t be changed right now. Another change may still be open in Google Calendar, or a lesson has already started. Reload, wait a moment, or check Today.";
  if (mode === "admin")
    return "We couldn’t check dates for this student right now. Reload and try again, or check the student’s page.";
  return "We couldn’t check those dates right now. Please try again in a little while.";
}

const isRetryablePlanFailure = (failure: FailureTag | undefined): boolean =>
  failure !== "Validation" && failure !== "Forbidden" && failure !== "NotFound";

export function focusElement(elementId: string) {
  flush();
  document.getElementById(elementId)?.focus();
}

interface PlannerPartProps<T> {
  // The id of the whole planner. It can take the focus.
  id: string;
  planner: SeriesPlannerState<T>;
}

export function WeekdayChoice<T = readonly PlannedDate[]>(props: PlannerPartProps<T>) {
  const planner = () => props.planner;
  const id = () => props.id;
  const problem = () => {
    const rule = planner().validRule();
    return !rule.ok && rule.field === "weekdays" ? rule.message : undefined;
  };
  return (
    <fieldset
      class="bc-series__group"
      aria-describedby={problem() === undefined ? undefined : id() + "-weekdays-error"}
    >
      <legend class="bc-field__label">Days</legend>
      <div class="bc-series__weekdays">
        <For each={WEEKDAYS}>
          {(weekday) => (
            <label class="bc-series__weekday">
              <input
                id={id() + "-weekday-" + weekday.value}
                type="checkbox"
                aria-label={weekday.label}
                checked={planner().weekdays().includes(weekday.value)}
                disabled={planner().firstWeekday() === weekday.value}
                onChange={() => {
                  planner().toggleWeekday(weekday.value);
                }}
              />
              <span aria-hidden="true">{weekday.short}</span>
            </label>
          )}
        </For>
      </div>
      <Show when={problem()}>
        {(message) => (
          <p id={id() + "-weekdays-error"} role="alert" class="bc-field__error">
            {message()}
          </p>
        )}
      </Show>
    </fieldset>
  );
}

// Why the dates can't be shown.
export function PlanProblem<T = readonly PlannedDate[]>(props: PlannerPartProps<T>) {
  const planner = () => props.planner;
  const id = () => props.id;
  return (
    <>
      <Show when={planner().status() === "failed"}>
        <Notice tone={isRetryablePlanFailure(planner().failure()) ? "waiting" : "problem"}>
          <p>{planFailureMessage(planner().failure(), planner().mode)}</p>
          <Show when={isRetryablePlanFailure(planner().failure())}>
            <button
              id={id() + "-plan-retry"}
              type="button"
              class={buttonClasses({ variant: "secondary", size: "sm" })}
              onClick={() => {
                void planner().reload();
                focusElement(id());
              }}
            >
              Try again
            </button>
          </Show>
        </Notice>
      </Show>

      <Show when={planner().status() === "conflict"}>
        <Notice tone="problem">
          <p>{planConflictMessage(planner().mode)}</p>
        </Notice>
      </Show>
    </>
  );
}
