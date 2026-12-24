import type { Attention, Doubt, Resolution } from "@bubblychinese/contracts";
import {
  createLeft,
  createRetryKey,
  createTask,
  failureMessage,
  isUpcoming,
  leaveIfEnded,
  Notice,
} from "@bubblychinese/portal-ui";
import { buttonClasses, whenText } from "@bubblychinese/ui";
import { createSignal, For, Show, untrack, type Accessor } from "solid-js";
import { adminClient } from "../client";
import { closingOf, questionOf, STILL, storyOf, TITLES } from "./attentionText";
import { CopyMessage } from "./CopyMessage";
import { failedBookingMessage, failedMoveMessage } from "./messages";

type Answer = Doubt["answers"][number];
export const attentionId = (id: string) => "attention-" + id;

interface EntryProps {
  entry: Attention;
  timezone: string;
  // After an answer that changed something. False: the entry needs one more.
  onAnswered: (resolved: boolean) => void;
  // The entry isn't as the page shows it.
  onRefused: () => void;
}
function Entry(props: EntryProps) {
  const { id } = untrack(() => props.entry);
  const heading = attentionId(id);
  const [problem, setProblem] = createSignal<string>();
  const { busy, run } = createTask();
  const retry = createRetryKey();
  const left = createLeft();
  const resolve = (doubt: Resolution["doubt"]) =>
    run(async () => {
      setProblem(undefined);
      const { kind } = props.entry;
      const result = await adminClient.resolve(id, { doubt }, retry.keyFor({ id, doubt }));
      if (left()) return;
      if (result.ok) {
        retry.done();
        props.onAnswered(result.value.resolved);
        return;
      }
      const { failure } = result;
      if (leaveIfEnded(failure)) return;
      if (failure === "TemporaryFailure") {
        setProblem(
          STILL[kind] === undefined
            ? "We didn’t get an answer. Press the button again."
            : "Google Calendar didn’t answer. Try again in a moment.",
        );
        return;
      }
      if (failure !== "Conflict") {
        setProblem(failureMessage(failure));
        return;
      }
      setProblem(
        STILL[kind] ?? "That didn’t work, because this is still changing. Try again in a moment.",
      );
      props.onRefused();
    });
  // A button that repeats the heading for screen readers, or says what it does.
  const Action = (button: {
    id: string;
    label: string;
    describedBy: string;
    press: () => void;
  }) => (
    <button
      id={button.id}
      type="button"
      class={buttonClasses({ variant: "secondary", size: "sm" })}
      aria-describedby={button.describedBy}
      aria-disabled={busy() ? "true" : undefined}
      onClick={() => {
        button.press();
      }}
    >
      {button.label}
    </button>
  );
  const Question = (row: { doubt: Accessor<Doubt> }) => {
    const begins = () => heading + "-" + row.doubt().job;
    const shown = () => questionOf(row.doubt(), props.entry.lesson, props.timezone);
    const answer = (given: Answer) => {
      void resolve({ job: row.doubt().job, answer: given });
    };
    return (
      <div class="bc-attention__question">
        <p>{shown().text}</p>
        <Show when={shown().first}>{(first) => <p>{first()}</p>}</Show>
        <For each={row.doubt().answers}>
          {(given) => (
            <div class="bc-attention__answer">
              <Action
                id={begins() + "-" + given}
                label={shown()[given].label}
                describedBy={begins() + "-" + given + "-effect"}
                press={() => {
                  answer(given);
                }}
              />
              <p id={begins() + "-" + given + "-effect"} class="bc-field__hint">
                {shown()[given].effect}
              </p>
            </div>
          )}
        </For>
      </div>
    );
  };
  const message = () => {
    const { kind, lesson } = props.entry;
    if (lesson && kind === "failed-booking")
      return { text: failedBookingMessage(lesson), to: lesson.email };
    // The old time is only worth a message while it's true.
    return lesson && kind === "failed-move" && isUpcoming(lesson, Date.now())
      ? { text: failedMoveMessage(lesson), to: lesson.email }
      : null;
  };
  return (
    <li>
      <h3 id={heading} tabindex={-1}>
        {TITLES[props.entry.kind]}
      </h3>
      <Show when={props.entry.lesson}>
        {(lesson) => (
          <div>
            <p>
              <a id={heading + "-lesson"} href={"/lessons/" + encodeURIComponent(lesson().id)}>
                {lesson().name}, {whenText(lesson().startsAt, lesson().endsAt, props.timezone)}
              </a>
            </p>
            <p class="bc-attention__email">{lesson().email}</p>
          </div>
        )}
      </Show>
      <Show
        when={props.entry.doubts.length > 0}
        fallback={
          <>
            <p>{storyOf(props.entry, props.timezone)}</p>
            <Show when={message()}>
              {(shown) => (
                <CopyMessage
                  id={heading}
                  text={shown().text}
                  email={shown().to}
                  label="Copy message"
                />
              )}
            </Show>
            <Action
              id={heading + "-close"}
              label={closingOf(props.entry)}
              describedBy={heading}
              press={() => void resolve(null)}
            />
          </>
        }
      >
        <Show when={props.entry.lesson === null}>
          <p>
            We don’t know which lesson this is about. Look at what changed last in your Google
            Calendar.
          </p>
        </Show>
        <For each={props.entry.doubts} keyed={(doubt) => doubt.job}>
          {(doubt) => <Question doubt={doubt} />}
        </For>
      </Show>
      <Show when={problem()}>{(text) => <Notice tone="problem">{text()}</Notice>}</Show>
    </li>
  );
}

interface AttentionListProps {
  entries: readonly Attention[];
  timezone: string;
  onAnswered: (id: string, resolved: boolean) => void;
  onRefused: (id: string) => void;
}
export function AttentionList(props: AttentionListProps) {
  return (
    <ul class="bc-lesson-list bc-attention">
      <For each={props.entries} keyed={(entry) => entry.id}>
        {(entry) => (
          <Entry
            entry={entry()}
            timezone={props.timezone}
            onAnswered={(resolved) => {
              props.onAnswered(entry().id, resolved);
            }}
            onRefused={() => {
              props.onRefused(entry().id);
            }}
          />
        )}
      </For>
    </ul>
  );
}
