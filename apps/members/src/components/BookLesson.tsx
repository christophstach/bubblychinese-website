import type { FailureTag, Lesson, LessonPackage } from "@bubblychinese/contracts";
import { LESSON_MINUTES } from "@bubblychinese/contracts/booking";
import {
  createLessons,
  createPrivate,
  createRetryKey,
  createTask,
  failureMessage,
  Notice,
  SubmitButton,
  usable,
} from "@bubblychinese/portal-ui";
import { portalClient } from "@bubblychinese/portal-ui/client";
import {
  buttonClasses,
  createTimeChoice,
  dayAt,
  goneText,
  TimePicker,
  timezoneText,
  whenText,
} from "@bubblychinese/ui";
import { createSignal, flush, Show } from "solid-js";
import { ChangeNotice } from "./ChangeNotice";
import { PackagesLink } from "./PackagesLink";
import { leaveIfEnded, loadTimes } from "./session";

const NO_LESSON =
  "You have no lesson left for that day. Choose a day your package covers, or get a new package.";

// Packages are valid on days of Ines's calendar, whose timezone this page doesn't know. So this
// says no only if the day is outside in every timezone.
const mayCover = ({ startsOn, lastDay, available }: LessonPackage, start: number) =>
  available > 0 &&
  dayAt(start, "Pacific/Kiritimati") >= startsOn &&
  dayAt(start, "Etc/GMT+12") <= lastDay;

export function BookLesson() {
  const packages = createPrivate(portalClient.packages);
  const lessons = createLessons(portalClient.lessons);
  const choice = createTimeChoice({ load: loadTimes({ kind: "lesson" }) });
  const [booked, setBooked] = createSignal<Lesson>();
  const [problem, setProblem] = createSignal<string>();
  const { busy, run } = createTask();
  const retry = createRetryKey();
  let form: HTMLFormElement | undefined;

  const uncovered = (start: number | undefined) => {
    const known = packages.value();
    return start !== undefined && known !== undefined
      ? !known.some((entry) => mayCover(entry, start))
      : false;
  };
  // The answer doesn't say why. Fresh times and packages may.
  const explain = async (failure: FailureTag, start: number) => {
    if (failure !== "Conflict" && failure !== "Validation") {
      setProblem(
        failureMessage(failure, {
          TemporaryFailure:
            "We didn’t get an answer, so we can’t tell whether this lesson is booked. Press Book lesson again. It can’t be booked twice.",
        }),
      );
      return;
    }
    const [time] = await Promise.all([choice.reload(), packages.reload()]);
    flush();
    if (time === "gone") return;
    setProblem(
      uncovered(start)
        ? NO_LESSON
        : "We couldn’t book that time. Try again, or choose another time.",
    );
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
      const result = await portalClient.bookLesson(booking, retry.keyFor(booking));
      if (!result.ok) {
        if (!leaveIfEnded(result.failure)) await explain(result.failure, start);
        return;
      }
      retry.done();
      lessons.update(result.value);
      setBooked(result.value);
      void lessons.reload();
      void packages.reload();
    });
  };
  const again = () => {
    setBooked(undefined);
    choice.chooseDay(choice.day());
    void choice.reload();
    flush();
    form?.focus();
  };

  return (
    <Show
      when={booked()}
      fallback={
        <form
          method="post"
          novalidate
          tabindex={-1}
          aria-label="Book a lesson"
          ref={(element) => {
            form = element;
          }}
          onSubmit={submit}
          class="bc-booking"
        >
          <Show when={packages.value()}>
            {(current) => (
              <Show
                when={usable(current()) > 0}
                fallback={
                  <Notice tone="waiting">
                    <p>
                      You have no lessons left, so you need a new package to book. If you’ve agreed
                      with Ines to pay later, you can still choose a time below.
                    </p>
                    <PackagesLink id="book-packages-link" />
                  </Notice>
                }
              >
                <p>
                  You have{" "}
                  <strong>
                    {usable(current())} {usable(current()) === 1 ? "lesson" : "lessons"}
                  </strong>{" "}
                  left.
                </p>
              </Show>
            )}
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
                  {timezoneText(choice.timezone())}, {LESSON_MINUTES.lesson} minutes with Ines on
                  Zoom
                </p>
                <Show when={uncovered(start()) && problem() === undefined}>
                  <p>{NO_LESSON}</p>
                </Show>
              </div>
            )}
          </Show>
          <Show when={problem() ?? goneText(choice)}>
            {(message) => <Notice tone="problem">{message()}</Notice>}
          </Show>
          <SubmitButton id="book-submit" busy={busy() && "Booking…"}>
            Book lesson
          </SubmitButton>
        </form>
      }
    >
      {(first) => {
        const lesson = () => lessons.byId(first().id) ?? first();
        return (
          <div class="bc-booking">
            <ChangeNotice
              change={{ kind: "book", lesson: first() }}
              lesson={lesson()}
              timezone={choice.timezone()}
            />
            <Show when={lesson().outstanding}>
              <p>This lesson isn’t part of a package. Ines will arrange the payment with you.</p>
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
    </Show>
  );
}
