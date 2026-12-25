import type { BookingTerms, Lesson, LessonPackage, Weekly } from "@bubblychinese/contracts";
import { LESSON_MINUTES } from "@bubblychinese/contracts/booking";
import {
  ChangeNotice,
  ChoiceField,
  createLeft,
  createLessons,
  createCached,
  createRetryKey,
  createSeriesPlanner,
  createTask,
  failureMessage,
  FocusNotice,
  leaveIfEnded,
  LessonsPaused,
  LessonState,
  Notice,
  SeriesPlanner,
  SubmitButton,
  Unavailable,
  usable,
  type Lessons,
} from "@bubblychinese/portal-ui";
import { portalClient } from "@bubblychinese/portal-ui/client";
import {
  buttonClasses,
  createProblem,
  createTimeChoice,
  dayAt,
  detectTimezone,
  goneText,
  momentText,
  TimePicker,
  TimezoneField,
  timezoneText,
  whenText,
} from "@bubblychinese/ui";
import {
  createEffect,
  createSignal,
  flush,
  For,
  Match,
  onSettled,
  Show,
  Switch,
  untrack,
} from "solid-js";
import { changeText } from "./changeText";
import { PackagesLink } from "./PackagesLink";
import { loadTimes } from "./session";

const NO_LESSON =
  "You have no lesson left for that day. Choose a day your package covers, or get a new package.";
const PAY_LATER = "This lesson isn’t part of a package. Ines will arrange the payment with you.";
const CHANGED =
  "You changed your choice in the meantime, so nothing was booked. Press the button again.";

const covers = ({ startsOn, lastDay, available }: LessonPackage, day: string) =>
  available > 0 && startsOn <= day && day <= lastDay;

const seriesButtonLabel = (count: number) =>
  count === 0 ? "Book lessons" : count === 1 ? "Book 1 lesson" : `Book ${count} lessons`;

const lessonsWord = (count: number) => (count === 1 ? "1 lesson" : `${count} lessons`);

interface BookingFormProps {
  terms: BookingTerms;
  packages: readonly LessonPackage[];
  reloadPackages: () => Promise<boolean>;
  lessons: Lessons;
  // Where the student was before the last booking.
  timezone: string;
  near: number | undefined;
  onBooked: (lesson: Lesson, timezone: string) => void;
  onBookedSeries: (lessons: readonly Lesson[], timezone: string) => void;
}

function SeriesBookingForm(props: {
  terms: BookingTerms;
  reloadPackages: () => Promise<boolean>;
  lessons: Lessons;
  timezone: string;
  onTimezone: (timezone: string) => void;
  onBooked: (lessons: readonly Lesson[], timezone: string) => void;
}) {
  const [problem, setProblem] = createSignal<string>();
  const [unsure, setUnsure] = createSignal<readonly number[]>();
  let lost: { details: string; starts: readonly number[] } | undefined;
  const { busy, run } = createTask();
  const retry = createRetryKey();
  const left = createLeft();

  const planner = createSeriesPlanner({
    timezone: () => props.timezone,
    mode: "member",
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
    props.onBooked(created, props.timezone);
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
      const booking = { timezone: props.timezone, weekly, starts };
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
        "One of the chosen times is no longer available, or your lessons changed. Review the marked dates below and try again.",
      );
    });
  };

  const check = (starts: readonly number[]) =>
    run(async () => {
      if ((await lookUp(starts)) === "absent")
        setProblem("These lessons aren’t booked so far. Press the button again.");
    });

  return (
    <form
      method="post"
      novalidate
      aria-label="Book weekly lessons"
      onSubmit={submit}
      class="bc-checkout"
    >
      <div class="bc-checkout__main">
        <TimezoneField
          id="book-timezone"
          label="Timezone"
          value={props.timezone}
          known={[detectTimezone(), props.timezone]}
          hint={"All times below are in " + timezoneText(props.timezone) + "."}
          onChoose={(next) => {
            props.onTimezone(next);
          }}
        />
        <SeriesPlanner
          id="book-series"
          planner={planner}
          suppressNotice={problem() !== undefined}
        />
      </div>
      <div class="bc-checkout__side">
        <h2>Your booking</h2>
        <p class="bc-field__hint">
          {planner.bookableCount() === 0
            ? "Choose the days and a time to see your dates."
            : "Check the dates before you book."}
        </p>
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
          {seriesButtonLabel(planner.bookableCount())}
        </SubmitButton>
      </div>
    </form>
  );
}

function SeriesBooked(props: {
  created: readonly Lesson[];
  lessons: Lessons;
  timezone: string;
  again: () => void;
}) {
  const current = () =>
    props.created
      .map((entry) => props.lessons.byId(entry.id) ?? entry)
      .toSorted((a, b) => a.startsAt - b.startsAt);
  const allFailed = () => current().every(({ state }) => state === "failed");
  const anyWaiting = () => current().some(({ state }) => state === "holding");
  const anyOutstanding = () => current().some(({ outstanding }) => outstanding);
  const tone = () => (allFailed() ? "problem" : anyWaiting() ? "waiting" : "success");
  const heading = () => {
    const count = current().length;
    if (allFailed()) return `Your ${lessonsWord(count)} couldn’t be confirmed and used no lesson.`;
    if (anyWaiting())
      return `Being confirmed: ${lessonsWord(count)}. These times are held for you.${
        props.lessons.paused() ? "" : " This page updates by itself."
      }`;
    return `Booked ${lessonsWord(count)}. You get invitations by email.`;
  };
  return (
    <div class="bc-portal-card">
      <FocusNotice tone={tone()}>{heading()}</FocusNotice>
      <LessonsPaused lessons={props.lessons} />
      <ul class="bc-series__list" aria-label="Booked lessons">
        <For each={current()}>
          {(entry) => (
            <li class="bc-series__row">
              <strong>{whenText(entry.startsAt, entry.endsAt, props.timezone)}</strong>
              <LessonState lesson={entry} upcoming />
            </li>
          )}
        </For>
      </ul>
      <Show when={anyOutstanding()}>
        <p>{PAY_LATER}</p>
      </Show>
      <div class="bc-portal-actions">
        <a id="book-lessons-link" href="/lessons" class={buttonClasses({ variant: "secondary" })}>
          See your lessons
        </a>
        <button id="book-again" type="button" class="bc-text-button" onClick={props.again}>
          {allFailed() ? "Choose another time" : "Book another lesson"}
        </button>
      </div>
    </div>
  );
}

function SingleBookingForm(props: {
  terms: BookingTerms;
  packages: readonly LessonPackage[];
  reloadPackages: () => Promise<boolean>;
  lessons: Lessons;
  timezone: string;
  near: number | undefined;
  onTimezone: (timezone: string) => void;
  onBooked: (lesson: Lesson, timezone: string) => void;
}) {
  const choice = createTimeChoice({
    load: loadTimes({ kind: "lesson" }),
    minutes: LESSON_MINUTES.lesson,
    timezone: untrack(() => props.timezone),
    last: () => props.terms.lastStart,
    ...(props.near === undefined ? {} : { near: props.near }),
  });
  createEffect(
    () => choice.timezone(),
    (next) => {
      props.onTimezone(next);
    },
    { defer: true },
  );
  const [problem, setProblem] = createProblem(choice);
  // The start of a booking without an answer, while it can't be looked up either.
  const [unsure, setUnsure] = createSignal<number>();
  // The last booking without an answer. It may have been made all the same.
  let lost: { details: string; start: number } | undefined;
  const { busy, run } = createTask();
  const retry = createRetryKey();
  // The session can end while the page waits for an answer.
  const left = createLeft();

  const covered = (start: number) => {
    const day = dayAt(start, props.terms.timezone);
    return props.packages.some((entry) => covers(entry, day));
  };
  const show = (lesson: Lesson) => {
    retry.done();
    props.lessons.update(lesson);
    props.onBooked(lesson, choice.timezone());
  };
  // Looks for a booking among the student's lessons.
  const lookUp = async (start: number): Promise<"booked" | "absent" | "unknown"> => {
    const arrived = await props.lessons.reload();
    flush();
    if (left()) return "unknown";
    setUnsure(arrived ? undefined : start);
    if (!arrived) return "unknown";
    const lesson = props.lessons
      .value()
      ?.find(
        ({ startsAt, state }) => startsAt === start && (state === "booked" || state === "holding"),
      );
    if (!lesson) return "absent";
    show(lesson);
    return "booked";
  };
  const submit = (event: SubmitEvent) => {
    event.preventDefault();
    void run(async () => {
      setProblem(undefined);
      const start = choice.start();
      if (start === undefined) {
        setProblem("Choose a day and a time first.");
        return;
      }
      const booking = { timezone: choice.timezone(), weekly: null, starts: [start] };
      const details = JSON.stringify(booking);
      // Another booking must not follow one that may have been made.
      if (lost && lost.details !== details && (await lookUp(lost.start)) !== "absent") return;
      const result = await portalClient.bookLesson(booking, retry.keyFor(booking));
      if (result.ok) {
        show(result.value);
        return;
      }
      const { failure } = result;
      if (leaveIfEnded(failure)) return;
      if (failure === "TemporaryFailure") {
        lost = { details, start };
        if ((await lookUp(start)) === "absent")
          setProblem(
            "This lesson isn’t booked so far. Press Book lesson to try again. It can’t be booked twice.",
          );
        return;
      }
      if (failure === "Throttled") {
        setProblem(failureMessage(failure));
        return;
      }
      lost = undefined;
      setUnsure(undefined);
      // The answer doesn't say why. Fresh times and packages may.
      const [time] = await Promise.all([choice.reload(), props.reloadPackages()]);
      flush();
      if (left() || time === "gone") return;
      setProblem(
        props.terms.needsPackage && !covered(start)
          ? NO_LESSON
          : "We couldn’t book that time. Try again, or choose another time.",
      );
    });
  };
  const check = (start: number) =>
    run(async () => {
      if ((await lookUp(start)) === "absent")
        setProblem(momentText(start, choice.timezone()) + " isn’t booked so far.");
    });

  return (
    <form method="post" novalidate aria-label="Book a lesson" onSubmit={submit} class="bc-checkout">
      <div class="bc-checkout__main">
        <TimePicker id="book" choice={choice} />
      </div>
      <div class="bc-checkout__side">
        <h2>Your booking</h2>
        <Show
          when={choice.start()}
          fallback={<p class="bc-field__hint">Choose a day and a time.</p>}
        >
          {(start) => (
            <div class="bc-booking__chosen">
              <p>
                <strong>
                  {whenText(start(), start() + LESSON_MINUTES.lesson * 60_000, choice.timezone())}
                </strong>
              </p>
              <p>
                {timezoneText(choice.timezone())}, {LESSON_MINUTES.lesson} minutes with Ines on Zoom
              </p>
              <Show when={!covered(start()) && problem() === undefined}>
                <p>{props.terms.needsPackage ? NO_LESSON : PAY_LATER}</p>
              </Show>
            </div>
          )}
        </Show>
        <Show when={unsure()}>
          {(start) => (
            <Notice tone="problem">
              <p>
                We didn’t get an answer, so we can’t tell whether{" "}
                {momentText(start(), choice.timezone())} is booked.
              </p>
              <button
                id="book-check"
                type="button"
                class={buttonClasses({ variant: "secondary", size: "sm" })}
                aria-disabled={busy() ? "true" : undefined}
                onClick={() => void check(start())}
              >
                Check again
              </button>
            </Notice>
          )}
        </Show>
        <Show when={problem() ?? goneText(choice)}>
          {(message) => <Notice tone="problem">{message()}</Notice>}
        </Show>
        <SubmitButton id="book-submit" busy={busy() && "Booking…"}>
          Book lesson
        </SubmitButton>
      </div>
    </form>
  );
}

function BookingForm(props: BookingFormProps) {
  const [mode, setMode] = createSignal<"once" | "weekly">("once");
  const [timezone, setTimezone] = createSignal(props.timezone);
  return (
    <div class="bc-stack">
      <div class="bc-portal-card bc-split">
        <Show
          when={usable(props.packages) > 0}
          fallback={
            <Notice tone="waiting">
              You have no lessons left. As agreed with Ines, you can still book and pay later.
            </Notice>
          }
        >
          <p>
            You have{" "}
            <strong>
              {usable(props.packages)} {usable(props.packages) === 1 ? "lesson" : "lessons"}
            </strong>{" "}
            left.
          </p>
        </Show>
        <ChoiceField
          id="book-mode"
          name="book-mode"
          legend="How often?"
          value={mode()}
          options={[
            { value: "once", label: "Once" },
            { value: "weekly", label: "Every week" },
          ]}
          onChoose={(value) => {
            setMode(value === "weekly" ? "weekly" : "once");
          }}
        />
      </div>
      <Show
        when={mode() === "once"}
        fallback={
          <SeriesBookingForm
            terms={props.terms}
            reloadPackages={props.reloadPackages}
            lessons={props.lessons}
            timezone={timezone()}
            onTimezone={(next) => {
              setTimezone(next);
            }}
            onBooked={props.onBookedSeries}
          />
        }
      >
        <SingleBookingForm
          terms={props.terms}
          packages={props.packages}
          reloadPackages={props.reloadPackages}
          lessons={props.lessons}
          timezone={timezone()}
          near={props.near}
          onTimezone={(next) => {
            setTimezone(next);
          }}
          onBooked={props.onBooked}
        />
      </Show>
    </div>
  );
}

type BookedResult =
  | { kind: "single"; lesson: Lesson; timezone: string }
  | { kind: "series"; lessons: readonly Lesson[]; timezone: string };

function Booking(props: {
  terms: BookingTerms;
  packages: readonly LessonPackage[];
  reloadPackages: () => Promise<boolean>;
  reloadTerms: () => Promise<boolean>;
}) {
  const lessons = createLessons(createCached(["lessons"], portalClient.lessons));
  const [booked, setBooked] = createSignal<BookedResult>();
  let before: { near: number | undefined; timezone: string } = {
    near: undefined,
    timezone: detectTimezone(),
  };
  let box: HTMLDivElement | undefined;
  const left = createLeft();
  const focus = () => {
    flush();
    box?.focus();
  };
  const blocked = () => props.terms.needsPackage && usable(props.packages) === 0;
  const reloadPackages = async () => {
    const arrived = await props.reloadPackages();
    flush();
    if (left()) return false;
    // The form is gone if the last lesson was used elsewhere.
    if (blocked() && !booked()) focus();
    return arrived;
  };
  // A lesson or the permission to pay later can have come in the meantime.
  const look = async () => {
    if (!blocked() || booked()) return;
    const focused = box?.contains(document.activeElement);
    await Promise.all([props.reloadTerms(), props.reloadPackages()]);
    flush();
    if (left()) return;
    if (focused && !blocked()) focus();
  };
  const returned = () => void look();
  onSettled(() => {
    window.addEventListener("focus", returned);
    return () => {
      window.removeEventListener("focus", returned);
    };
  });
  const finish = (lesson: Lesson, timezone: string) => {
    before = { near: lesson.startsAt, timezone };
    setBooked({ kind: "single", lesson, timezone });
    void lessons.reload();
    void props.reloadPackages();
  };
  const finishSeries = (created: readonly Lesson[], timezone: string) => {
    before = { near: created[0]?.startsAt, timezone };
    setBooked({ kind: "series", lessons: created, timezone });
    void lessons.reload();
    void props.reloadPackages();
  };
  const again = () => {
    setBooked(undefined);
    focus();
  };
  return (
    <div
      tabindex={-1}
      ref={(element) => {
        box = element;
      }}
    >
      <Switch
        fallback={
          <BookingForm
            terms={props.terms}
            packages={props.packages}
            reloadPackages={reloadPackages}
            lessons={lessons}
            timezone={before.timezone}
            near={before.near}
            onBooked={finish}
            onBookedSeries={finishSeries}
          />
        }
      >
        <Match when={booked()}>
          {(entry) => (
            <Switch>
              <Match
                when={(() => {
                  const value = entry();
                  return value.kind === "series" ? value : null;
                })()}
              >
                {(series) => (
                  <SeriesBooked
                    created={series().lessons}
                    lessons={lessons}
                    timezone={series().timezone}
                    again={again}
                  />
                )}
              </Match>
              <Match
                when={(() => {
                  const value = entry();
                  return value.kind === "single" ? value : null;
                })()}
              >
                {(single) => {
                  const currentSingle = () => {
                    const value = single();
                    return {
                      first: value.lesson,
                      lesson: lessons.byId(value.lesson.id) ?? value.lesson,
                      timezone: value.timezone,
                    };
                  };
                  return (
                    <Show when={currentSingle()}>
                      {(view) => (
                        <div class="bc-portal-card">
                          <ChangeNotice
                            text={changeText}
                            change={{ kind: "book", lesson: view().first }}
                            lesson={view().lesson}
                            timezone={view().timezone}
                            paused={lessons.paused()}
                          />
                          <LessonsPaused lessons={lessons} />
                          <Show when={view().lesson.outstanding}>
                            <p>{PAY_LATER}</p>
                          </Show>
                          <div class="bc-portal-actions">
                            <a
                              id="book-lessons-link"
                              href="/lessons"
                              class={buttonClasses({ variant: "secondary" })}
                            >
                              See your lessons
                            </a>
                            <button
                              id="book-again"
                              type="button"
                              class="bc-text-button"
                              onClick={again}
                            >
                              {view().lesson.state === "failed"
                                ? "Choose another time"
                                : "Book another lesson"}
                            </button>
                          </div>
                        </div>
                      )}
                    </Show>
                  );
                }}
              </Match>
            </Switch>
          )}
        </Match>
        <Match when={blocked()}>
          <div class="bc-booking">
            <Notice tone="waiting">
              <p>You have no lessons left, so you need a new package to book.</p>
              <PackagesLink id="book-packages-link" />
            </Notice>
          </div>
        </Match>
      </Switch>
    </div>
  );
}

export function BookLesson() {
  const terms = createCached(["terms"], portalClient.terms);
  const packages = createCached(["packages"], portalClient.packages);
  const loaded = () => {
    const [known, list] = [terms.value(), packages.value()];
    return known && list ? { terms: known, packages: list } : undefined;
  };
  const retry = () => {
    document.getElementById("main-content")?.focus();
    void terms.refresh();
  };
  return (
    <Show
      when={loaded()}
      fallback={
        <Show
          when={terms.status() === "failed"}
          fallback={<Unavailable status={packages.status()} retry={packages.refresh} />}
        >
          <Notice tone="waiting">
            <p>We can’t show free times right now. Please try again in a little while.</p>
            <button
              id="book-retry"
              type="button"
              class={buttonClasses({ variant: "secondary", size: "sm" })}
              onClick={retry}
            >
              Try again
            </button>
          </Notice>
        </Show>
      }
    >
      {(current) => (
        <Booking
          terms={current().terms}
          packages={current().packages}
          reloadPackages={packages.reload}
          reloadTerms={terms.reload}
        />
      )}
    </Show>
  );
}
