import type { AdminLesson, StudentSummary } from "@bubblychinese/contracts";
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
  Unavailable,
} from "@bubblychinese/portal-ui";
import {
  buttonClasses,
  momentText,
  TimezoneField,
  timezoneText,
  whenText,
} from "@bubblychinese/ui";
import { createSignal, flush, For, onSettled, Show, untrack } from "solid-js";
import { adminClient } from "../client";
import { changeText } from "./changeText";
import { ConfirmedSubmit, createReply } from "./confirmation";
import { createTimeEntry, TimeEntry } from "./TimeEntry";

const YEAR_MS = 366 * 86_400_000;
const LENGTH_MS = LESSON_MINUTES.lesson * 60_000;

const CHANGED =
  "You changed your choice in the meantime, so nothing was booked. Press Book lesson again.";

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
  let newest = Promise.resolve();
  let running: AbortController | undefined;
  const ask = async (student: string, { signal }: AbortController) => {
    const now = Date.now();
    const range = { from: now - YEAR_MS, to: now + YEAR_MS };
    const result = await adminClient.lessons({ ...range, student }, signal);
    if (signal.aborted) return;
    if (result.ok) setKnown(result.value.at(-1)?.timezone ?? null);
    else leaveIfEnded(result.failure);
  };
  const lookUp = (student: string) => {
    running?.abort();
    setKnown(null);
    setChosen(null);
    if (student === "") return;
    running = new AbortController();
    newest = ask(student, running);
  };
  onSettled(() => () => running?.abort());
  return {
    value: () => chosen() ?? known() ?? own,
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
}
function BookingForm(props: BookingFormProps) {
  // The form begins with what it is given and then goes its own way.
  const { student: first, timezone: own, near } = untrack(() => ({ ...props }));
  const [student, setStudent] = createSignal(first);
  const theirs = createTheirTimezone(own);
  const entry = createTimeEntry({
    timed: { kind: "lesson" },
    timezone: own,
    ...(near === undefined ? {} : { near }),
  });
  // Who and when. The timezone belongs to the student.
  const choice = () => student() + " " + entry.chosen();
  const reply = createReply(() => choice() + " " + theirs.value());
  // A booking without an answer, while it can't be looked up either.
  const [unsure, setUnsure] = createSignal<Sought>();
  // The last booking without an answer. It may have been made all the same.
  let lost: Sought | undefined;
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
  const lookUp = async (sought: Sought): Promise<"booked" | "absent" | "unknown"> => {
    const lesson = await findLesson(sought);
    if (left()) return "unknown";
    setUnsure(lesson === "unknown" ? sought : undefined);
    if (lesson === "unknown") return "unknown";
    if (lesson === null) return "absent";
    show(lesson);
    return "booked";
  };
  const submit = (event: SubmitEvent) => {
    event.preventDefault();
    void run(async () => {
      reply.setProblem(undefined);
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
    });
  };
  const check = (sought: Sought) =>
    run(async () => {
      if ((await lookUp(sought)) === "absent")
        reply.setProblem(momentText(sought.start, props.timezone) + " isn’t booked so far.");
    });

  return (
    <form method="post" novalidate aria-label="Book a lesson" onSubmit={submit} class="bc-booking">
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
      <TimeEntry id="book" entry={entry} />
      <Show when={entry.start()}>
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
      <Show when={unsure()}>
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
      <Show when={reply.problem() ?? entry.gone()}>
        {(message) => <Notice tone="problem">{message()}</Notice>}
      </Show>
      <ConfirmedSubmit
        id="book"
        reply={reply}
        submit="Book lesson"
        anyway="Book anyway"
        busy={busy() && "Booking…"}
        back="book"
      />
    </form>
  );
}

function Booked(props: { lesson: AdminLesson; timezone: string; again: () => void }) {
  const { id } = untrack(() => props.lesson);
  const lessons = createLessons(async (signal) => {
    const result = await adminClient.lesson(id, signal);
    return result.ok ? { ok: true, value: [result.value] } : result;
  });
  const lesson = () => lessons.byId(id) ?? props.lesson;
  return (
    <div class="bc-booking">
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

interface BookingProps {
  students: readonly StudentSummary[];
  student: string;
  timezone: string;
}
function Booking(props: BookingProps) {
  const [booked, setBooked] = createSignal<AdminLesson>();
  let before: { student: string; near?: number } = { student: untrack(() => props.student) };
  let box: HTMLDivElement | undefined;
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
              setBooked(lesson);
            }}
          />
        }
      >
        {(lesson) => (
          <Booked
            lesson={lesson()}
            timezone={props.timezone}
            again={() => {
              setBooked(undefined);
              flush();
              box?.focus();
            }}
          />
        )}
      </Show>
    </div>
  );
}

// The student is the one whose page Ines came from, if any.
export function BookForStudent(props: { student: string | null }) {
  const students = createPrivate(adminClient.everyStudent);
  const settings = createPrivate(adminClient.settings);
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
