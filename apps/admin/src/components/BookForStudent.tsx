import type { AdminLesson, StudentSummary } from "@bubblychinese/contracts";
import { LESSON_MINUTES } from "@bubblychinese/contracts/booking";
import {
  ChangeNotice,
  createSeriesPlanner,
  FocusNotice,
  LessonsPaused,
  LessonState,
  Unavailable,
} from "@bubblychinese/ui/portal";
import {
  buttonClasses,
  ChoiceField,
  createRetryKey,
  createTask,
  momentText,
  Notice,
  TimezoneField,
  timezoneText,
  whenText,
} from "@bubblychinese/ui";
import {
  createCached,
  createLeft,
  createLessons,
  createPrivate,
  failureMessage,
  leaveIfEnded,
} from "@bubblychinese/portal";
import { SeriesPlanner } from "./SeriesPlanner";
import { createSignal, flush, For, Match, onSettled, Show, Switch, untrack } from "solid-js";
import { adminClient } from "../client";
import { changeText } from "./changeText";
import { ConfirmedSubmit, createReply } from "./confirmation";
import { createTimeEntry, TimeEntry } from "./TimeEntry";

const YEAR_MS = 366 * 86_400_000;
const LENGTH_MS = LESSON_MINUTES.lesson * 60_000;

const CHANGED =
  "You changed your choice in the meantime, so nothing was booked. Press Book lesson again.";

const seriesButtonLabel = (count: number) =>
  count === 0 ? "Book lessons" : count === 1 ? "Book 1 lesson" : `Book ${count} lessons`;

const lessonsWord = (count: number) => (count === 1 ? "1 lesson" : `${count} lessons`);

interface Sought {
  student: string;
  start: number;
}
// A lesson of the student that starts then and stands. Null: there is none.
async function findLesson({ student, start }: Sought): Promise<AdminLesson | null | "unknown"> {
  const result = await adminClient.lessons({ from: start, to: start, student });
  if (result.ok)
    return result.value.find(({ state }) => state === "booked" || state === "holding") ?? null;
  leaveIfEnded(result.failure);
  return "unknown";
}

// The student's timezone is known only from their lessons.
function createTheirTimezone(own: string) {
  const [known, setKnown] = createSignal<string | null>(null);
  const [chosen, setChosen] = createSignal<string | null>(null);
  const [looking, setLooking] = createSignal(false);
  let newest = Promise.resolve();
  let running: AbortController | undefined;
  const ask = async (student: string, controller: AbortController) => {
    const now = Date.now();
    const range = { from: now - YEAR_MS, to: now + YEAR_MS };
    const result = await adminClient.lessons({ ...range, student }, controller.signal);
    if (controller.signal.aborted) return;
    if (result.ok) setKnown(result.value.at(-1)?.timezone ?? null);
    else leaveIfEnded(result.failure);
    setLooking(false);
  };
  const lookUp = (student: string) => {
    running?.abort();
    setKnown(null);
    setChosen(null);
    if (student === "") {
      setLooking(false);
      return;
    }
    setLooking(true);
    running = new AbortController();
    newest = ask(student, running);
  };
  onSettled(() => () => running?.abort());
  return {
    value: () => chosen() ?? known() ?? own,
    looking,
    // Whether anybody has said it: the student's last lesson or Ines.
    sure: () => (chosen() ?? known()) !== null,
    choose: setChosen,
    lookUp,
    // Until the last look has ended, also if it began while this waits.
    settled: async () => {
      let last;
      do {
        last = newest;
        // oxlint-disable-next-line no-await-in-loop -- one look replaces the other
        await last;
      } while (last !== newest);
    },
  };
}

interface BookingFormProps {
  students: readonly StudentSummary[];
  student: string;
  timezone: string;
  near: number | undefined;
  onBooked: (lesson: AdminLesson) => void;
  onBookedSeries: (lessons: readonly AdminLesson[]) => void;
}
function BookingForm(props: BookingFormProps) {
  // The form begins with what it is given and then goes its own way.
  const { student: first, timezone: own, near } = untrack(() => ({ ...props }));
  const [student, setStudent] = createSignal(first);
  const [mode, setMode] = createSignal<"once" | "weekly">("once");
  const theirs = createTheirTimezone(own);
  const entry = createTimeEntry({
    timed: { kind: "lesson" },
    timezone: own,
    ...(near === undefined ? {} : { near }),
  });
  let clearSeriesReply: (() => void) | undefined;
  const planner = createSeriesPlanner({
    timezone: theirs.value,
    mode: "admin",
    enabled: () => mode() === "weekly" && student() !== "" && !theirs.looking(),
    scope: student,
    load: async (draft, signal) => {
      const id = student();
      const result = await adminClient.planForStudent(id, draft, signal);
      return result.ok
        ? { ok: true, dates: result.value, data: result.value }
        : { ok: false, failure: result.failure };
    },
    onUserChange: () => {
      clearSeriesReply?.();
    },
  });
  // Who and when. The timezone belongs to the student.
  const choice = () =>
    mode() === "weekly"
      ? student() + " weekly " + planner.draftKey()
      : student() + " " + entry.chosen();
  const reply = createReply(() => choice() + " " + theirs.value());
  clearSeriesReply = () => {
    reply.clear();
  };
  // A booking without an answer, while it can't be looked up either.
  const [unsure, setUnsure] = createSignal<Sought>();
  const [unsureSeries, setUnsureSeries] = createSignal<{
    student: string;
    starts: readonly number[];
  }>();
  // The last booking without an answer. It may have been made all the same.
  let lost: Sought | undefined;
  let lostSeries: { student: string; starts: readonly number[] } | undefined;
  const { busy, run } = createTask();
  const retry = createRetryKey();
  const left = createLeft();
  onSettled(() => {
    theirs.lookUp(student());
  });
  const nameOf = (id: string) => props.students.find((known) => known.id === id)?.name ?? "";
  const timezoneHint = () => {
    if (student() === "") return "It’s used for the invitation and for messages to the student.";
    if (theirs.sure())
      return "All times that " + nameOf(student()) + " gets for this lesson are in it.";
    return (
      "We don’t know where " +
      nameOf(student()) +
      " is, so this is your own timezone. Change it if you know theirs."
    );
  };

  const show = (lesson: AdminLesson) => {
    retry.done();
    props.onBooked(lesson);
  };
  const showSeries = (created: readonly AdminLesson[]) => {
    retry.done();
    props.onBookedSeries(created);
  };
  const lookUp = async (sought: Sought): Promise<"booked" | "absent" | "unknown"> => {
    const lesson = await findLesson(sought);
    if (left()) return "unknown";
    setUnsure(lesson === "unknown" ? sought : undefined);
    if (lesson === "unknown") return "unknown";
    if (lesson === null) return "absent";
    show(lesson);
    return "booked";
  };
  const lookUpSeries = async (sought: {
    student: string;
    starts: readonly number[];
  }): Promise<"booked" | "absent" | "unknown"> => {
    const from = Math.min(...sought.starts);
    const to = Math.max(...sought.starts);
    const result = await adminClient.lessons({ from, to, student: sought.student });
    if (left()) return "unknown";
    if (!result.ok) {
      leaveIfEnded(result.failure);
      setUnsureSeries(sought);
      return "unknown";
    }
    setUnsureSeries(undefined);
    const found = result.value.filter(
      ({ startsAt, state }) =>
        sought.starts.includes(startsAt) && (state === "booked" || state === "holding"),
    );
    if (found.length < sought.starts.length) return "absent";
    showSeries(found);
    return "booked";
  };
  const submitSingle = async () => {
    const id = student();
    if (id === "") {
      reply.setProblem("Choose a student first.");
      return;
    }
    const complaint = entry.complaint();
    const start = entry.start();
    if (complaint !== undefined || start === undefined) {
      reply.setProblem(complaint);
      return;
    }
    // The timezone may still arrive by itself. The rest must stay as it was.
    const picked = choice();
    await theirs.settled();
    flush();
    if (left()) return;
    if (choice() !== picked) {
      reply.setProblem(CHANGED);
      return;
    }
    const about = reply.chosen();
    const booking = {
      timezone: theirs.value(),
      weekly: null,
      starts: [start],
      acceptedWarnings: reply.warnings(),
    };
    // Another booking must not follow one that may have been made.
    const isOther = lost && (lost.student !== id || lost.start !== start);
    if (lost && isOther) {
      if ((await lookUp(lost)) !== "absent") return;
      if (reply.chosen() !== about) {
        reply.setProblem(CHANGED);
        return;
      }
    }
    const result = await adminClient.bookLesson(id, booking, retry.keyFor({ id, booking }));
    if (left()) return;
    if (result.ok) {
      show(result.value);
      return;
    }
    const { failure, warnings } = result;
    if (leaveIfEnded(failure)) return;
    if (failure === "TemporaryFailure") {
      lost = { student: id, start };
      if ((await lookUp(lost)) === "absent")
        reply.setProblem(
          reply.chosen() !== about
            ? momentText(start, own) + " isn’t booked so far."
            : "This lesson isn’t booked so far. Press the button again. It can’t be booked twice. If this keeps happening, check your calendar and your Zoom link under Hours.",
        );
      return;
    }
    lost = undefined;
    setUnsure(undefined);
    // Ines has chosen something else in the meantime.
    if (reply.chosen() !== about) return;
    if (warnings) {
      reply.setWarnings(warnings);
      return;
    }
    reply.clear();
    if (failure !== "Conflict") {
      reply.setProblem(failureMessage(failure));
      return;
    }
    const time = await entry.choice.reload();
    if (left() || (time === "gone" && !entry.byHand()) || reply.chosen() !== about) return;
    reply.setProblem(
      "This time can’t be booked. There is another lesson less than 15 minutes away, or something about the student has changed. Choose another time.",
    );
  };
  const submitSeries = async () => {
    const id = student();
    if (id === "") {
      reply.setProblem("Choose a student first.");
      return;
    }
    const draft = planner.currentDraft();
    const weekly = planner.currentRule();
    if (!planner.canSubmit() || !draft || !weekly || !draft.starts || draft.starts.length === 0)
      return;
    const picked = choice();
    await theirs.settled();
    flush();
    if (left()) return;
    if (choice() !== picked) {
      reply.setProblem(CHANGED);
      return;
    }
    const about = reply.chosen();
    const starts = draft.starts;
    const booking = {
      timezone: theirs.value(),
      weekly,
      starts,
      acceptedWarnings: reply.warnings(),
    };
    const isOther =
      lostSeries &&
      (lostSeries.student !== id || JSON.stringify(lostSeries.starts) !== JSON.stringify(starts));
    if (lostSeries && isOther) {
      if ((await lookUpSeries(lostSeries)) !== "absent") return;
      if (reply.chosen() !== about) {
        reply.setProblem(CHANGED);
        return;
      }
    }
    const result = await adminClient.bookLessons(id, booking, retry.keyFor({ id, booking }));
    if (left()) return;
    if (result.ok) {
      showSeries(result.value);
      return;
    }
    const { failure, warnings } = result;
    if (leaveIfEnded(failure)) return;
    if (failure === "TemporaryFailure") {
      const pending = { student: id, starts };
      lostSeries = pending;
      if ((await lookUpSeries(pending)) === "absent")
        reply.setProblem(
          reply.chosen() !== about
            ? "These lessons aren’t booked so far."
            : "These lessons aren’t booked so far. Press the button again. They can’t be booked twice.",
        );
      return;
    }
    lostSeries = undefined;
    setUnsureSeries(undefined);
    if (reply.chosen() !== about) return;
    if (warnings) {
      reply.setWarnings(warnings);
      return;
    }
    reply.clear();
    if (failure !== "Conflict") {
      reply.setProblem(failureMessage(failure));
      return;
    }
    const planState = await planner.reload();
    if (left() || reply.chosen() !== about || planState === "failed" || planState === "conflict")
      return;
    reply.setProblem(
      "One of the chosen times can’t be booked. Review the marked dates below and try again.",
    );
  };
  const submit = (event: SubmitEvent) => {
    event.preventDefault();
    void run(async () => {
      reply.setProblem(undefined);
      if (mode() === "weekly") await submitSeries();
      else await submitSingle();
    });
  };
  const check = (sought: Sought) =>
    run(async () => {
      if ((await lookUp(sought)) === "absent")
        reply.setProblem(momentText(sought.start, props.timezone) + " isn’t booked so far.");
    });
  const checkSeries = (sought: { student: string; starts: readonly number[] }) =>
    run(async () => {
      if ((await lookUpSeries(sought)) === "absent")
        reply.setProblem("These lessons aren’t booked so far. Press the button again.");
    });

  return (
    <form method="post" novalidate aria-label="Book a lesson" onSubmit={submit} class="bc-checkout">
      <div class="bc-checkout__main">
        <div class="bc-field-row">
          <div class="bc-field">
            <label for="book-student" class="bc-field__label">
              Student
            </label>
            <select
              id="book-student"
              class="bc-field__input"
              onChange={(event) => {
                const { value } = event.currentTarget;
                setStudent(value);
                theirs.lookUp(value);
              }}
            >
              <option value="">Choose a student</option>
              <For each={props.students}>
                {({ id, name }) => (
                  <option value={id} selected={id === student()}>
                    {name}
                  </option>
                )}
              </For>
            </select>
          </div>
          <TimezoneField
            id="book-timezone"
            label="The student’s timezone"
            value={theirs.value()}
            known={[props.timezone, theirs.value()]}
            hint={timezoneHint()}
            onChoose={(timezone) => {
              theirs.choose(timezone);
            }}
          />
        </div>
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
        <Show
          when={mode() === "once"}
          fallback={
            <Show
              when={student() !== ""}
              fallback={<p class="bc-field__hint">Choose a student first to check their dates.</p>}
            >
              <SeriesPlanner id="book" planner={planner} teachingTimezone={props.timezone} />
            </Show>
          }
        >
          <TimeEntry id="book" entry={entry} />
        </Show>
      </div>
      <div class="bc-checkout__side">
        <h2>Your booking</h2>
        <Show when={mode() === "once"}>
          <Show
            when={entry.start()}
            fallback={<p class="bc-field__hint">Choose a student, a day and a time.</p>}
          >
            {(start) => (
              <div class="bc-booking__chosen">
                <p>
                  <strong>{whenText(start(), start() + LENGTH_MS, props.timezone)}</strong>
                </p>
                <p>{timezoneText(props.timezone)}</p>
                <Show when={theirs.value() !== props.timezone}>
                  <p>
                    For the student: {whenText(start(), start() + LENGTH_MS, theirs.value())},{" "}
                    {timezoneText(theirs.value())}
                  </p>
                </Show>
              </div>
            )}
          </Show>
        </Show>
        <Show when={mode() === "once" ? unsure() : undefined}>
          {(sought) => (
            <Notice tone="problem">
              <p>
                We didn’t get an answer, so we can’t tell whether{" "}
                {momentText(sought().start, props.timezone)} is booked.
              </p>
              <button
                id="book-check"
                type="button"
                class={buttonClasses({ variant: "secondary", size: "sm" })}
                aria-disabled={busy() ? "true" : undefined}
                onClick={() => void check(sought())}
              >
                Check again
              </button>
            </Notice>
          )}
        </Show>
        <Show when={mode() === "weekly" ? unsureSeries() : undefined}>
          {(sought) => (
            <Notice tone="problem">
              <p>We didn’t get an answer, so we can’t tell whether these lessons are booked.</p>
              <button
                id="book-check"
                type="button"
                class={buttonClasses({ variant: "secondary", size: "sm" })}
                aria-disabled={busy() ? "true" : undefined}
                onClick={() => void checkSeries(sought())}
              >
                Check again
              </button>
            </Notice>
          )}
        </Show>
        <Show when={reply.problem() ?? (mode() === "once" ? entry.gone() : undefined)}>
          {(message) => <Notice tone="problem">{message()}</Notice>}
        </Show>
        <ConfirmedSubmit
          id="book"
          reply={reply}
          submit={mode() === "weekly" ? seriesButtonLabel(planner.bookableCount()) : "Book lesson"}
          anyway="Book anyway"
          busy={busy() && "Booking…"}
          disabled={mode() === "weekly" && !planner.canSubmit()}
          back="book"
        />
      </div>
    </form>
  );
}

function Booked(props: { lesson: AdminLesson; timezone: string; again: () => void }) {
  const { id } = untrack(() => props.lesson);
  const lessons = createLessons<AdminLesson>(
    createPrivate<readonly AdminLesson[]>(async (signal) => {
      const result = await adminClient.lesson(id, signal);
      return result.ok ? { ok: true, value: [result.value] } : result;
    }),
  );
  const lesson = () => lessons.byId(id) ?? props.lesson;
  return (
    <div class="bc-portal-card">
      <ChangeNotice
        text={changeText}
        change={{ kind: "book", lesson: props.lesson }}
        lesson={lesson()}
        timezone={props.timezone}
        paused={lessons.paused()}
      />
      <LessonsPaused lessons={lessons} />
      <Show when={lesson().outstanding}>
        <p>No package pays for this lesson. Open it to settle the payment.</p>
      </Show>
      <div class="bc-portal-actions">
        <a
          id="book-open"
          href={"/lessons/" + encodeURIComponent(id)}
          class={buttonClasses({ variant: "secondary" })}
        >
          Open the lesson
        </a>
        <button id="book-again" type="button" class="bc-text-button" onClick={props.again}>
          {lesson().state === "failed" ? "Choose another time" : "Book another lesson"}
        </button>
      </div>
    </div>
  );
}

function SeriesBooked(props: {
  created: readonly AdminLesson[];
  timezone: string;
  again: () => void;
}) {
  const ids = new Set(untrack(() => props.created.map(({ id }) => id)));
  const first = untrack(() => props.created[0]);
  const from = untrack(() => Math.min(...props.created.map(({ startsAt }) => startsAt)));
  const to = untrack(() => Math.max(...props.created.map(({ startsAt }) => startsAt)));
  const lessons = createLessons<AdminLesson>(
    createPrivate<readonly AdminLesson[]>(async (signal) => {
      const result = await adminClient.lessons(
        { from, to, student: first?.studentId ?? undefined },
        signal,
      );
      return result.ok ? { ok: true, value: result.value.filter(({ id }) => ids.has(id)) } : result;
    }),
  );
  const current = () =>
    props.created
      .map((entry) => lessons.byId(entry.id) ?? entry)
      .toSorted((a, b) => a.startsAt - b.startsAt);
  const allFailed = () => current().every(({ state }) => state === "failed");
  const anyWaiting = () => current().some(({ state }) => state === "holding");
  const anyOutstanding = () => current().some(({ outstanding }) => outstanding);
  const tone = () => (allFailed() ? "problem" : anyWaiting() ? "waiting" : "success");
  const heading = () => {
    const count = current().length;
    if (allFailed())
      return `Google Calendar didn’t take the booking for ${lessonsWord(count)}. Nothing is booked, and no lesson was used.`;
    if (anyWaiting())
      return `Being confirmed: ${lessonsWord(count)}. The times are held.${
        lessons.paused() ? "" : " This page updates by itself."
      }`;
    return `Booked ${lessonsWord(count)}. The student gets invitations by email.`;
  };
  return (
    <div class="bc-portal-card">
      <FocusNotice tone={tone()}>{heading()}</FocusNotice>
      <LessonsPaused lessons={lessons} />
      <ul class="bc-series__list" aria-label="Booked lessons">
        <For each={current()}>
          {(entry) => (
            <li class="bc-series__row">
              <a id={"book-open-" + entry.id} href={"/lessons/" + encodeURIComponent(entry.id)}>
                <strong>{whenText(entry.startsAt, entry.endsAt, props.timezone)}</strong>
              </a>
              <LessonState lesson={entry} upcoming />
            </li>
          )}
        </For>
      </ul>
      <Show when={anyOutstanding()}>
        <p>No package pays for some lessons. Open them to settle the payment.</p>
      </Show>
      <div class="bc-portal-actions">
        <a id="book-lessons-link" href="/lessons" class={buttonClasses({ variant: "secondary" })}>
          All lessons
        </a>
        <button id="book-again" type="button" class="bc-text-button" onClick={props.again}>
          {allFailed() ? "Choose another time" : "Book another lesson"}
        </button>
      </div>
    </div>
  );
}

type BookedResult =
  | { kind: "single"; lesson: AdminLesson }
  | { kind: "series"; lessons: readonly AdminLesson[] };

interface BookingProps {
  students: readonly StudentSummary[];
  student: string;
  timezone: string;
}
function Booking(props: BookingProps) {
  const [booked, setBooked] = createSignal<BookedResult>();
  let before: { student: string; near?: number | undefined } = {
    student: untrack(() => props.student),
  };
  let box: HTMLDivElement | undefined;
  const again = () => {
    setBooked(undefined);
    flush();
    box?.focus();
  };
  return (
    <div
      tabindex={-1}
      ref={(element) => {
        box = element;
      }}
    >
      <Show
        when={booked()}
        fallback={
          <BookingForm
            students={props.students}
            student={before.student}
            timezone={props.timezone}
            near={before.near}
            onBooked={(lesson) => {
              before = { student: lesson.studentId ?? "", near: lesson.startsAt };
              setBooked({ kind: "single", lesson });
            }}
            onBookedSeries={(created) => {
              before = { student: created[0]?.studentId ?? "", near: created[0]?.startsAt };
              setBooked({ kind: "series", lessons: created });
            }}
          />
        }
      >
        {(entry) => (
          <Switch>
            <Match
              when={(() => {
                const value = entry();
                return value.kind === "series" ? value : null;
              })()}
            >
              {(series) => (
                <SeriesBooked created={series().lessons} timezone={props.timezone} again={again} />
              )}
            </Match>
            <Match
              when={(() => {
                const value = entry();
                return value.kind === "single" ? value : null;
              })()}
            >
              {(single) => (
                <Booked lesson={single().lesson} timezone={props.timezone} again={again} />
              )}
            </Match>
          </Switch>
        )}
      </Show>
    </div>
  );
}

// The student is the one whose page Ines came from, if any.
export function BookForStudent(props: { student: string | null }) {
  const students = createCached(["every-student"], adminClient.everyStudent);
  const settings = createCached(["settings"], adminClient.settings);
  const loaded = () => {
    const [list, known] = [students.value(), settings.value()];
    const active = list?.filter(({ status }) => status !== "suspended");
    const student = active?.find(({ id }) => id === props.student)?.id ?? "";
    return active && known ? { students: active, student, timezone: known.timezone } : undefined;
  };
  return (
    <Show
      when={loaded()}
      fallback={
        <Unavailable
          status={students.status() === "ready" ? settings.status() : students.status()}
          retry={async () => {
            await Promise.all([students.refresh(), settings.refresh()]);
          }}
        />
      }
    >
      {(current) => (
        <Show
          when={current().students.length > 0}
          fallback={<p>There is no student with access yet. Add one under Students first.</p>}
        >
          <Booking
            students={current().students}
            student={current().student}
            timezone={current().timezone}
          />
        </Show>
      )}
    </Show>
  );
}
