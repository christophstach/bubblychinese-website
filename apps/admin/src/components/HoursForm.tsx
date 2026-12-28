import type { BookingRules, Hours } from "@bubblychinese/contracts";
import { createCached, failureMessage } from "@bubblychinese/portal";
import { buttonClasses, createTask, Notice, readForm, SubmitButton } from "@bubblychinese/ui";
import { Unavailable } from "@bubblychinese/ui/portal";
import { createSignal, createStore, flush, For, Show } from "solid-js";
import { adminClient } from "../client";
import { TimeInput } from "./TimeInput";

const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const NUMBERS = [
  {
    name: "noticeHours",
    label: "Hours of notice",
    hint: "How long before a lesson it can still be booked, from 0 to 336.",
  },
  {
    name: "weeksAhead",
    label: "Weeks ahead",
    hint: "How far ahead people can book, from 1 to 52.",
  },
  {
    name: "cutoffHours",
    label: "Cancellation window in hours",
    hint: "Later than this before the start, cancelling uses up the lesson. From 0 to 168.",
  },
] as const;

// Hours while Ines edits them.
type Draft = { -readonly [Side in keyof Hours]: Hours[Side] };

// A time field has no 24:00, so midnight at the end of hours shows as 00:00.
const shown = (hours: readonly Hours[]) =>
  hours.map(({ from, to }) => ({ from, to: to === "24:00" ? "00:00" : to }));
const stored = (hours: readonly Hours[]) =>
  hours.map(({ from, to }) => ({ from, to: to === "00:00" ? "24:00" : to }));
// An empty or odd number becomes one the API refuses.
const whole = (text: string) => (/^\d{1,3}$/u.test(text.trim()) ? Number(text) : -1);

// After an entry is gone, the next one takes over its place and IDs. Otherwise the one before it
// gets the focus, or else the button that adds one.
function focusNear(idAt: (index: number) => string, index: number, fallback: string) {
  flush();
  const next =
    document.getElementById(idAt(index)) ??
    document.getElementById(idAt(index - 1)) ??
    document.getElementById(fallback);
  next?.focus();
}

interface RangesProps {
  id: string;
  // Names these hours for people who can't see where the buttons are.
  name: string;
  hours: readonly Draft[];
  change: (edit: (hours: Draft[]) => void) => void;
}

function Ranges(props: RangesProps) {
  const set = (index: number, side: keyof Hours, value: string) => {
    props.change((hours) => {
      const range = hours[index];
      if (range) range[side] = value;
    });
  };
  return (
    <>
      <div class="bc-hours__spans">
        <For each={props.hours} fallback={<p class="bc-hours__off">Day off</p>}>
          {(range, index) => (
            <div class="bc-hours__span">
              <TimeInput
                id={props.id + "-from-" + index()}
                label="From"
                type="time"
                value={range.from}
                onInput={(value) => {
                  set(index(), "from", value);
                }}
              />
              <span aria-hidden="true">–</span>
              <TimeInput
                id={props.id + "-to-" + index()}
                label="Until"
                type="time"
                value={range.to}
                onInput={(value) => {
                  set(index(), "to", value);
                }}
              />
              <button
                id={props.id + "-remove-" + index()}
                type="button"
                class="bc-icon-button"
                title="Remove"
                onClick={() => {
                  const removed = index();
                  props.change((hours) => {
                    hours.splice(removed, 1);
                  });
                  focusNear((at) => props.id + "-from-" + at, removed, props.id + "-add");
                }}
              >
                <span aria-hidden="true">×</span>
                <span class="bc-visually-hidden">
                  Remove {props.name} hours {index() + 1}
                </span>
              </button>
            </div>
          )}
        </For>
      </div>
      <button
        id={props.id + "-add"}
        type="button"
        class="bc-text-button"
        onClick={() => {
          props.change((hours) => {
            hours.push({ from: "", to: "" });
          });
        }}
      >
        Add hours <span class="bc-visually-hidden">on {props.name}</span>
      </button>
    </>
  );
}

function Editor(props: { initial: BookingRules }) {
  const [draft, setDraft] = createStore({
    weekly: props.initial.weekly.map((hours) => shown(hours)),
    exceptions: props.initial.exceptions.map(({ day, hours }) => ({ day, hours: shown(hours) })),
  });
  const [notice, setNotice] = createSignal<{ tone: "problem" | "success"; text: string }>();
  const { busy, run } = createTask();
  const submit = (event: SubmitEvent & { currentTarget: HTMLFormElement }) => {
    const field = readForm(event);
    const input: BookingRules = {
      weekly: draft.weekly.map((hours) => stored(hours)),
      exceptions: draft.exceptions.map(({ day, hours }) => ({ day, hours: stored(hours) })),
      noticeHours: whole(field("noticeHours")),
      weeksAhead: whole(field("weeksAhead")),
      cutoffHours: whole(field("cutoffHours")),
      zoomUrl: field("zoomUrl").trim(),
    };
    void run(async () => {
      setNotice(undefined);
      const result = await adminClient.saveHours(input);
      setNotice(
        result.ok
          ? { tone: "success", text: "Saved." }
          : {
              tone: "problem",
              text: failureMessage(result.failure, {
                Validation:
                  "Check your entries. Hours must end after they start and not overlap, each special day needs its own date, the Zoom link starts with https:// and the numbers stay within their limits.",
              }),
            },
      );
    });
  };
  return (
    <form method="post" novalidate onSubmit={submit} class="bc-portal-form__fields">
      <div class="bc-columns">
        <div class="bc-column bc-column--wide">
          <section class="bc-portal-section" aria-labelledby="hours-weekly">
            <h2 id="hours-weekly">Every week</h2>
            <p>
              Times are in your timezone, which you set under{" "}
              <a id="hours-timezone" href="/academy">
                Payment details
              </a>
              . Until 00:00 means until midnight.
            </p>
            <div class="bc-hours__days">
              <For each={WEEKDAYS}>
                {(name, day) => (
                  <fieldset class="bc-hours__day">
                    <legend class="bc-field__label">{name}</legend>
                    <Ranges
                      id={"hours-" + name.toLowerCase()}
                      name={name}
                      hours={draft.weekly[day()] ?? []}
                      change={(edit) => {
                        setDraft((next) => {
                          edit(next.weekly[day()] ?? []);
                        });
                      }}
                    />
                  </fieldset>
                )}
              </For>
            </div>
          </section>
        </div>
        <div class="bc-column">
          <section class="bc-portal-section" aria-labelledby="hours-special">
            <h2 id="hours-special">Days off and special hours</h2>
            <p>A day listed here ignores your weekly hours. Without hours, it is a day off.</p>
            <For each={draft.exceptions}>
              {(exception, index) => (
                <fieldset class="bc-hours__special">
                  <legend class="bc-field__label">Special day {index() + 1}</legend>
                  <TimeInput
                    id={"exception-" + index() + "-day"}
                    label="Date"
                    type="date"
                    value={exception.day}
                    onInput={(value) => {
                      setDraft((next) => {
                        const entry = next.exceptions[index()];
                        if (entry) entry.day = value;
                      });
                    }}
                  />
                  <Ranges
                    id={"exception-" + index()}
                    name={"special day " + (index() + 1)}
                    hours={exception.hours}
                    change={(edit) => {
                      setDraft((next) => {
                        edit(next.exceptions[index()]?.hours ?? []);
                      });
                    }}
                  />
                  <button
                    id={"exception-" + index() + "-delete"}
                    type="button"
                    class="bc-text-button"
                    onClick={() => {
                      const removed = index();
                      setDraft((next) => {
                        next.exceptions.splice(removed, 1);
                      });
                      focusNear((at) => "exception-" + at + "-day", removed, "exception-add");
                    }}
                  >
                    Remove special day <span class="bc-visually-hidden">{index() + 1}</span>
                  </button>
                </fieldset>
              )}
            </For>
            <button
              id="exception-add"
              type="button"
              class={buttonClasses({ variant: "secondary", size: "sm" })}
              onClick={() => {
                setDraft((next) => {
                  next.exceptions.push({ day: "", hours: [] });
                });
              }}
            >
              Add a day
            </button>
          </section>
        </div>
      </div>
      <section class="bc-portal-section" aria-labelledby="hours-rules">
        <h2 id="hours-rules">Booking rules</h2>
        <div class="bc-card-grid bc-card-grid--fields">
          <For each={NUMBERS}>
            {(number) => (
              <div class="bc-field">
                <label for={"rules-" + number.name} class="bc-field__label">
                  {number.label}
                </label>
                <input
                  id={"rules-" + number.name}
                  name={number.name}
                  inputmode="numeric"
                  autocomplete="off"
                  value={props.initial[number.name]}
                  aria-describedby={"rules-" + number.name + "-hint"}
                  class="bc-field__input"
                />
                <p id={"rules-" + number.name + "-hint"} class="bc-field__hint">
                  {number.hint}
                </p>
              </div>
            )}
          </For>
          <div class="bc-field">
            <label for="rules-zoomUrl" class="bc-field__label">
              Zoom link
            </label>
            <input
              id="rules-zoomUrl"
              name="zoomUrl"
              type="url"
              autocomplete="off"
              value={props.initial.zoomUrl}
              aria-describedby="rules-zoomUrl-hint"
              class="bc-field__input"
            />
            <p id="rules-zoomUrl-hint" class="bc-field__hint">
              New bookings get this link while <strong>One shared link</strong> is chosen under
              Zoom. Bookings with a room of their own keep it.
            </p>
          </div>
        </div>
      </section>
      <div class="bc-save-bar">
        <Show when={notice()}>
          {(message) => <Notice tone={message().tone}>{message().text}</Notice>}
        </Show>
        <p>Saves your weekly hours, special days and booking rules together.</p>
        <SubmitButton id="hours-save" busy={busy() && "Saving…"}>
          Save hours and rules
        </SubmitButton>
      </div>
    </form>
  );
}

export function HoursForm() {
  const rules = createCached(["hours"], adminClient.hours);
  return (
    <Show
      keyed
      when={rules.value()}
      fallback={<Unavailable status={rules.status()} retry={rules.refresh} />}
    >
      {(current) => <Editor initial={current} />}
    </Show>
  );
}
