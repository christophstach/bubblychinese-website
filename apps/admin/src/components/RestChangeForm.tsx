import type { AdminLesson, RestChange, RestPlan } from "@bubblychinese/contracts";
import { createLeft, failureMessage, leaveIfEnded } from "@bubblychinese/portal";
import { createSeriesPlanner, isoWeekday } from "@bubblychinese/ui/portal";
import {
  clockAt,
  dayAt,
  momentText,
  Notice,
  readForm,
  TimezoneField,
  timezoneText,
} from "@bubblychinese/ui";
import { SeriesPlanner } from "./SeriesPlanner";
import { createMemo, createSignal, For, Show, untrack } from "solid-js";
import { adminClient } from "../client";
import { CloseButton, FormTitle, lostText, type ChangeFormProps } from "./ChangeForms";
import { ConfirmedSubmit, createReply, ReasonField, reasonProblem } from "./confirmation";

type Submit = SubmitEvent & { currentTarget: HTMLFormElement };

const plural = (count: number, word: string) => `${count} ${word}`;

interface RestChangeFormProps extends ChangeFormProps {
  onChanged: (lessons: readonly AdminLesson[]) => void;
}

export function RestChangeForm(props: RestChangeFormProps) {
  const initialLesson = untrack(() => props.lesson);
  const teaching = untrack(() => props.timezone);
  const [studentTimezone, setStudentTimezone] = createSignal(initialLesson.timezone);
  const initialDay = dayAt(initialLesson.startsAt, initialLesson.timezone);
  const initialTime = clockAt(initialLesson.startsAt, initialLesson.timezone).slice(0, 5);
  const [reasonError, setReasonError] = createSignal<string>();
  const { busy, run } = untrack(() => props.task);
  const left = createLeft();

  let clearReply: (() => void) | undefined;
  const planner = createSeriesPlanner<RestPlan>({
    timezone: studentTimezone,
    mode: "rest",
    initial: {
      firstDay: initialDay,
      weekdays: [isoWeekday(initialDay)],
      time: initialTime,
      count: 4,
    },
    load: async (draft, signal) => {
      const result = await adminClient.planRest(initialLesson.id, draft, signal);
      return result.ok
        ? { ok: true, dates: result.value.dates, data: result.value }
        : { ok: false, failure: result.failure };
    },
    onUserChange: () => {
      clearReply?.();
    },
  });

  const reply = createReply(() => studentTimezone() + " " + planner.draftKey());
  clearReply = () => {
    reply.clear();
  };

  const summary = createMemo(() => {
    const plan = planner.data();
    if (!plan) return null;
    const movedBefore = plan.lessons.filter((entry) => entry.moved);
    const kept = plan.lessons.filter((entry) => entry.becomes === entry.startsAt);
    const moved = plan.lessons.filter(
      (entry) => entry.becomes !== null && entry.becomes !== entry.startsAt,
    );
    const cancelled = plan.lessons.filter((entry) => entry.becomes === null);
    const takenStarts = new Set(
      plan.lessons.flatMap((entry) => (entry.becomes === null ? [] : [entry.becomes])),
    );
    const added = planner
      .dates()
      .filter(
        (date) =>
          date.status !== "skipped" && date.startsAt !== null && !takenStarts.has(date.startsAt),
      );
    const nothingChanges = moved.length === 0 && cancelled.length === 0 && added.length === 0;
    return { movedBefore, kept, moved, cancelled, added, nothingChanges };
  });

  const canSubmit = () =>
    planner.canSubmit() && planner.data() !== undefined && summary()?.nothingChanges === false;

  const formatMoment = (instant: number) => {
    const student = momentText(instant, studentTimezone());
    return studentTimezone() === teaching
      ? student
      : `${student} (${momentText(instant, teaching)}, ${timezoneText(teaching)})`;
  };

  const submit = (event: Submit) => {
    const reason = readForm(event)("reason").trim();
    void run(async () => {
      reply.setProblem(undefined);
      setReasonError(undefined);
      const missing = reasonProblem(reason);
      if (missing !== undefined) {
        setReasonError(missing);
        return;
      }
      const plan = planner.data();
      const draft = planner.currentDraft();
      const weekly = planner.currentRule();
      if (!canSubmit() || !plan || !draft || !weekly || !draft.starts || draft.starts.length === 0)
        return;
      const about = reply.chosen();
      const change: RestChange = {
        timezone: studentTimezone(),
        weekly,
        starts: draft.starts,
        lessons: plan.lessons.map(({ id, startsAt, becomes }) => ({ id, startsAt, becomes })),
        acceptedWarnings: reply.warnings(),
        reason,
      };
      const result = await adminClient.changeRest(
        initialLesson.id,
        change,
        props.retry.keyFor({ rest: initialLesson.id, change }),
      );
      if (left()) return;
      if (result.ok) {
        props.retry.done();
        props.onChanged(result.value);
        return;
      }
      const { failure, warnings } = result;
      if (leaveIfEnded(failure)) return;
      if (failure === "Throttled" || failure === "TemporaryFailure") {
        if (reply.chosen() === about) {
          reply.setProblem(lostText(failure));
          return;
        }
        if ((await props.recheck()) && !left())
          reply.setProblem("We didn’t get an answer. Check the series lessons before you go on.");
        return;
      }
      if (reply.chosen() !== about) return;
      if (warnings) {
        reply.setWarnings(warnings);
        return;
      }
      reply.setWarnings([]);
      if (failure !== "Conflict") {
        reply.setProblem(failureMessage(failure));
        return;
      }
      const replan = await planner.reload();
      if (left() || reply.chosen() !== about || replan === "conflict" || replan === "failed")
        return;
      reply.setProblem(
        "The series changed in the meantime, so nothing was updated. Review the fresh preview below and try again.",
      );
    });
  };

  return (
    <form
      method="post"
      novalidate
      onSubmit={submit}
      class="bc-booking bc-inset"
      aria-labelledby="rest-title"
    >
      <FormTitle id="rest-title">Change remaining lessons</FormTitle>
      <div class="bc-move">
        <div class="bc-move__main">
          <TimezoneField
            id="rest-timezone"
            label="The student’s timezone"
            value={studentTimezone()}
            known={[teaching, initialLesson.timezone, studentTimezone()]}
            hint={
              studentTimezone() === teaching
                ? "Days and times below are in your timezone."
                : "Days and times below are in the student’s timezone. Your " +
                  timezoneText(teaching) +
                  " is shown beside them."
            }
            onChoose={(zone) => {
              setStudentTimezone(zone);
            }}
          />
          <SeriesPlanner id="rest" planner={planner} teachingTimezone={teaching} />
        </div>
        <div class="bc-move__side">
          <Show when={summary()}>
            {(current) => (
              <>
                <Show when={current().movedBefore.length > 0}>
                  <section
                    class="bc-series__panel bc-series__panel--warn"
                    aria-labelledby="rest-moved-before"
                  >
                    <h3 id="rest-moved-before">Moved individually before</h3>
                    <ul>
                      <For each={current().movedBefore}>
                        {(entry) => (
                          <li>
                            <strong>{formatMoment(entry.startsAt)}</strong>{" "}
                            <Show
                              when={entry.originalAt !== null}
                              fallback="had its own time from the start."
                            >
                              (was {formatMoment(entry.originalAt ?? entry.startsAt)}).
                            </Show>
                          </li>
                        )}
                      </For>
                    </ul>
                  </section>
                </Show>

                <section class="bc-series__panel" aria-labelledby="rest-summary">
                  <h3 id="rest-summary">What will change</h3>
                  <p>
                    {plural(current().kept.length, "kept")},{" "}
                    {plural(current().moved.length, "moved")},{" "}
                    {plural(current().added.length, "added")},{" "}
                    {plural(current().cancelled.length, "cancelled")}.
                  </p>
                  <Show when={current().nothingChanges}>
                    <p class="bc-field__hint">
                      These are the same times as the current series. Change a day, time, or number
                      of lessons first.
                    </p>
                  </Show>
                  <Show when={current().moved.length > 0}>
                    <ul>
                      <For each={current().moved}>
                        {(entry) => (
                          <li>
                            Move {formatMoment(entry.startsAt)} to{" "}
                            {entry.becomes === null ? "" : formatMoment(entry.becomes)}
                          </li>
                        )}
                      </For>
                    </ul>
                  </Show>
                  <Show when={current().cancelled.length > 0}>
                    <ul>
                      <For each={current().cancelled}>
                        {(entry) => <li>Cancel {formatMoment(entry.startsAt)}</li>}
                      </For>
                    </ul>
                  </Show>
                  <Show when={current().added.length > 0}>
                    <ul>
                      <For each={current().added}>
                        {(date) => (
                          <li>
                            Add {date.startsAt === null ? date.day : formatMoment(date.startsAt)}
                          </li>
                        )}
                      </For>
                    </ul>
                  </Show>
                </section>
              </>
            )}
          </Show>

          <ReasonField error={reasonError()} />
          <Show when={reply.problem()}>
            {(message) => <Notice tone="problem">{message()}</Notice>}
          </Show>
          <ConfirmedSubmit
            id="rest"
            reply={reply}
            submit="Change remaining lessons"
            anyway="Change anyway"
            busy={busy() && "Changing…"}
            disabled={!canSubmit()}
            back="rest"
          />
          <CloseButton id="rest-close" busy={busy()} close={props.onClose}>
            Keep these lessons
          </CloseButton>
        </div>
      </div>
    </form>
  );
}
