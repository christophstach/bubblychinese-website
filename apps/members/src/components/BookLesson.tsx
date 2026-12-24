import type { BookingTerms, Lesson, LessonPackage } from "@bubblychinese/contracts";
import { LESSON_MINUTES } from "@bubblychinese/contracts/booking";
import {
  ChangeNotice,
  createLeft,
  createLessons,
  createPrivate,
  createRetryKey,
  createTask,
  failureMessage,
  leaveIfEnded,
  LessonsPaused,
  Notice,
  SubmitButton,
  Unavailable,
  usable,
  type Lessons,
} from "@bubblychinese/portal-ui";
import { portalClient } from "@bubblychinese/portal-ui/client";
import {
  buttonClasses,
  createTimeChoice,
  dayAt,
  detectTimezone,
  goneText,
  momentText,
  TimePicker,
  timezoneText,
  whenText,
} from "@bubblychinese/ui";
import { createSignal, flush, Match, onSettled, Show, Switch } from "solid-js";
import { changeText } from "./changeText";
import { createProblem } from "./createProblem";
import { PackagesLink } from "./PackagesLink";
import { loadTimes } from "./session";

const NO_LESSON =
  "You have no lesson left for that day. Choose a day your package covers, or get a new package.";
const PAY_LATER = "This lesson isn’t part of a package. Ines will arrange the payment with you.";

const covers = ({ startsOn, lastDay, available }: LessonPackage, day: string) =>
  available > 0 && startsOn <= day && day <= lastDay;

interface BookingFormProps {
  terms: BookingTerms;
  packages: readonly LessonPackage[];
  reloadPackages: () => Promise<boolean>;
  lessons: Lessons;
  // Where the student was before the last booking.
  timezone: string;
  near: number | undefined;
  onBooked: (lesson: Lesson, timezone: string) => void;
}

function BookingForm(props: BookingFormProps) {
  const choice = createTimeChoice({
    load: loadTimes({ kind: "lesson" }),
    timezone: props.timezone,
    last: () => props.terms.lastStart,
    ...(props.near === undefined ? {} : { near: props.near }),
  });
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
    <form method="post" novalidate aria-label="Book a lesson" onSubmit={submit} class="bc-booking">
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
      <TimePicker id="book" choice={choice} />
      <Show when={choice.start()}>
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
    </form>
  );
}

function Booking(props: {
  terms: BookingTerms;
  packages: readonly LessonPackage[];
  reloadPackages: () => Promise<boolean>;
  reloadTerms: () => Promise<boolean>;
}) {
  const lessons = createLessons(portalClient.lessons);
  const [booked, setBooked] = createSignal<{ lesson: Lesson; timezone: string }>();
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
    setBooked({ lesson, timezone });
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
          />
        }
      >
        <Match when={booked()}>
          {(entry) => {
            const lesson = () => lessons.byId(entry().lesson.id) ?? entry().lesson;
            return (
              <div class="bc-booking">
                <ChangeNotice
                  text={changeText}
                  change={{ kind: "book", lesson: entry().lesson }}
                  lesson={lesson()}
                  timezone={entry().timezone}
                  paused={lessons.paused()}
                />
                <LessonsPaused lessons={lessons} />
                <Show when={lesson().outstanding}>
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
                  <button id="book-again" type="button" class="bc-text-button" onClick={again}>
                    {lesson().state === "failed" ? "Choose another time" : "Book another lesson"}
                  </button>
                </div>
              </div>
            );
          }}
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
  const terms = createPrivate(portalClient.terms);
  const packages = createPrivate(portalClient.packages);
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
