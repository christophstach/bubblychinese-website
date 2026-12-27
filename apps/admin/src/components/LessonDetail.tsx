import type { AdminLesson } from "@bubblychinese/contracts";
import {
  ChangeNotice,
  FocusNotice,
  LessonsPaused,
  LessonState,
  Unavailable,
  type Change,
} from "@bubblychinese/ui/portal";
import { createCached, createLeft, createLessons, isUpcoming } from "@bubblychinese/portal";
import {
  buttonClasses,
  createRetryKey,
  createTask,
  timezoneText,
  whenText,
} from "@bubblychinese/ui";
import { webAddress } from "@bubblychinese/portal/client";
import { createEffect, createSignal, flush, For, Match, Show, Switch } from "solid-js";
import { adminClient } from "../client";
import { CancelForm, MoveForm } from "./ChangeForms";
import { changeText } from "./changeText";
import { PaymentMessage } from "./CopyMessage";
import { IntroductionPanel } from "./Introductions";
import { MarkButtons } from "./MarkButtons";
import { trialMessage } from "./messages";
import { paymentText } from "./money";
import { RestChangeForm } from "./RestChangeForm";
import { SettleForm } from "./SettleForm";
import { UndoSettlement } from "./UndoSettlement";

type Form = "move" | "cancel" | "rest" | "settle" | "undo";
const LABELS: Record<Form, string> = {
  move: "Move",
  cancel: "Cancel lesson",
  rest: "Change remaining lessons",
  settle: "Settle the payment",
  undo: "Correct the payment",
};
const FORMS: Form[] = ["move", "cancel", "rest", "settle", "undo"];
const ACTION = /^lesson-(?:open|attended|missed)-/u;

const isStanding = ({ state, changing }: AdminLesson) => state === "booked" && changing === null;
const canMark = (lesson: AdminLesson, now: number) => isStanding(lesson) && lesson.startsAt <= now;
function canOpen(lesson: AdminLesson, form: Form, now: number): boolean {
  if (form === "settle")
    return lesson.outstanding && lesson.changing === null && lesson.state !== "holding";
  if (form === "undo")
    return (
      (lesson.covered === "payment" || lesson.covered === "waiver") && lesson.changing === null
    );
  if (form === "rest")
    return isStanding(lesson) && lesson.startsAt > now && lesson.seriesId !== null;
  return isStanding(lesson) && lesson.startsAt > now;
}

function coverText({ kind, covered, outstanding, payment }: AdminLesson): string {
  if (outstanding) return "Still open";
  if (covered === "package") return "From a package";
  if (payment) return paymentText(payment);
  return covered === "waiver" || kind === "call" ? "Nothing to pay" : "None";
}

type Shown =
  | Change<AdminLesson>
  | "changed"
  | "settled"
  | "undone"
  | { kind: "rest"; lessons: readonly AdminLesson[] };

function Lesson(props: {
  lessons: ReturnType<typeof createLessons<AdminLesson>>;
  lesson: AdminLesson;
  timezone: string;
}) {
  const retry = createRetryKey();
  const task = createTask();
  const left = createLeft();
  const [open, setOpen] = createSignal<Form>();
  const [shown, setShown] = createSignal<Shown>();
  // Changes only with an answer or a press.
  const [now, setNow] = createSignal(() => {
    props.lessons.value();
    return Date.now();
  });
  const possible = () => FORMS.filter((form) => canOpen(props.lesson, form, now()));

  // An answer can take away an open form or the button that has the focus. Its own request
  // explains itself, so this waits until that is over.
  createEffect(
    () => {
      const form = open();
      return form !== undefined && !task.busy() && !canOpen(props.lesson, form, now());
    },
    (lost) => {
      if (!lost) return;
      setOpen(undefined);
      setShown("changed");
    },
  );
  createEffect(
    () => {
      possible();
      // Runs before the page changes.
      return document.activeElement?.id ?? "";
    },
    (focused) => {
      if (ACTION.test(focused) && !open() && !document.getElementById(focused)) setShown("changed");
    },
  );
  const start = (form: Form) => {
    if (task.busy()) return;
    setNow(Date.now());
    setShown(undefined);
    setOpen(form);
  };
  const close = (form: Form) => {
    if (task.busy()) return;
    setOpen(undefined);
    flush();
    document.getElementById("lesson-open-" + form)?.focus();
  };
  const finish = (lesson: AdminLesson, told: Shown) => {
    props.lessons.update(lesson);
    setOpen(undefined);
    setShown(told);
    void props.lessons.reload();
  };
  const recheck = async (form: Form) => {
    const { lessons } = props;
    await lessons.reload();
    flush();
    if (left()) return false;
    if (canOpen(props.lesson, form, Date.now())) return true;
    setOpen(undefined);
    setShown("changed");
    return false;
  };
  // What every form needs.
  const common = (form: Form) => ({
    retry,
    task,
    recheck: () => recheck(form),
    onClose: () => {
      close(form);
    },
  });
  // A cancellation can allow another booking.
  const version = () => [props.lesson.state, props.lesson.outcome, props.lesson.changing].join(" ");
  const time = (zone: string) =>
    whenText(props.lesson.startsAt, props.lesson.endsAt, zone) + ", " + timezoneText(zone);
  return (
    <>
      <Show keyed when={shown()}>
        {(entry) => (
          <Switch
            fallback={
              typeof entry === "string" || entry.kind === "rest" ? undefined : (
                <ChangeNotice
                  text={changeText}
                  change={entry}
                  lesson={props.lesson}
                  timezone={props.timezone}
                  paused={props.lessons.paused()}
                />
              )
            }
          >
            <Match when={entry === "changed"}>
              <FocusNotice tone="problem">
                This lesson changed in the meantime. Below you see how it stands now.
              </FocusNotice>
            </Match>
            <Match when={entry === "settled"}>
              <FocusNotice tone="success">Recorded. This lesson is settled.</FocusNotice>
            </Match>
            <Match when={entry === "undone"}>
              <FocusNotice tone="success">
                {props.lesson.outstanding
                  ? "Undone. The payment is open again."
                  : "Undone. Nothing has to be paid for this lesson."}
              </FocusNotice>
            </Match>
            <Match when={typeof entry === "object" && entry.kind === "rest" ? entry : undefined}>
              {(rest) => {
                const updated = (): readonly AdminLesson[] =>
                  rest().kind === "rest" ? rest().lessons : [];
                const waiting = () =>
                  updated().some(({ state, changing }) => state === "holding" || changing !== null);
                return (
                  <FocusNotice tone={waiting() ? "waiting" : "success"}>
                    {waiting()
                      ? `Remaining lessons are being confirmed (${updated().length} affected).${
                          props.lessons.paused() ? "" : " This page updates by itself."
                        }`
                      : `Remaining lessons updated (${updated().length} affected). The student gets invitations by email.`}
                  </FocusNotice>
                );
              }}
            </Match>
          </Switch>
        )}
      </Show>
      <LessonsPaused lessons={props.lessons} />
      <div class="bc-columns">
        <div class="bc-column bc-column--wide">
          <div class="bc-portal-card">
            <LessonState
              lesson={props.lesson}
              upcoming={isUpcoming(props.lesson, now())}
              past="Not marked yet"
            />
            <dl class="bc-portal-facts">
              <div>
                <dt>Time</dt>
                <dd>{time(props.timezone)}</dd>
              </div>
              <Show when={props.lesson.timezone !== props.timezone}>
                <div>
                  <dt>For the student</dt>
                  <dd>{time(props.lesson.timezone)}</dd>
                </div>
              </Show>
              <div>
                <dt>Name</dt>
                <dd>
                  <Show when={props.lesson.studentId} fallback={props.lesson.name}>
                    {(id) => (
                      <a id="lesson-student" href={"/students/" + encodeURIComponent(id())}>
                        {props.lesson.name}
                      </a>
                    )}
                  </Show>
                </dd>
              </div>
              <div>
                <dt>Email</dt>
                <dd>{props.lesson.email}</dd>
              </div>
              <Show when={props.lesson.goals}>
                {(goals) => (
                  <div>
                    <dt>Wants to learn</dt>
                    <dd class="bc-portal-facts__text">{goals()}</dd>
                  </div>
                )}
              </Show>
              <div>
                <dt>Payment</dt>
                <dd>{coverText(props.lesson)}</dd>
              </div>
              <Show when={webAddress(props.lesson.zoomUrl)}>
                {(url) => (
                  <div>
                    <dt>Zoom</dt>
                    <dd>
                      <a id="lesson-zoom" href={url()} target="_blank" rel="noopener noreferrer">
                        Open Zoom <span aria-hidden="true">↗</span>
                      </a>
                    </dd>
                  </div>
                )}
              </Show>
            </dl>
            <Switch
              fallback={
                <Show when={possible().length > 0 || canMark(props.lesson, now())}>
                  <div class="bc-lesson-actions">
                    <Show when={canMark(props.lesson, now())}>
                      <MarkButtons
                        lesson={props.lesson}
                        onMarked={(lesson) => {
                          props.lessons.update(lesson);
                          void props.lessons.reload();
                        }}
                        onRefused={() => void props.lessons.reload()}
                      />
                    </Show>
                    <Show when={possible().length > 0}>
                      <div class="bc-portal-actions">
                        <For each={possible()}>
                          {(form) => (
                            <button
                              id={"lesson-open-" + form}
                              type="button"
                              class={buttonClasses({ variant: "secondary", size: "sm" })}
                              onClick={() => {
                                start(form);
                              }}
                            >
                              {LABELS[form]}
                            </button>
                          )}
                        </For>
                      </div>
                    </Show>
                  </div>
                </Show>
              }
            >
              <Match when={open() === "move"}>
                <MoveForm
                  lesson={props.lesson}
                  timezone={props.timezone}
                  {...common("move")}
                  onMoved={(lesson, to) => {
                    finish(lesson, { kind: "move", lesson, to });
                  }}
                />
              </Match>
              <Match when={open() === "cancel"}>
                <CancelForm
                  lesson={props.lesson}
                  timezone={props.timezone}
                  {...common("cancel")}
                  onCancelled={(lesson) => {
                    finish(lesson, { kind: "cancel", lesson });
                  }}
                />
              </Match>
              <Match when={open() === "rest"}>
                <RestChangeForm
                  lesson={props.lesson}
                  timezone={props.timezone}
                  {...common("rest")}
                  onChanged={(updated) => {
                    const current = updated.find((item) => item.id === props.lesson.id);
                    if (current) props.lessons.update(current);
                    setOpen(undefined);
                    setShown({ kind: "rest", lessons: updated });
                    void props.lessons.reload();
                  }}
                />
              </Match>
              <Match when={open() === "settle"}>
                <SettleForm
                  lesson={props.lesson}
                  timezone={props.timezone}
                  {...common("settle")}
                  onSettled={(lesson) => {
                    finish(lesson, "settled");
                  }}
                />
              </Match>
              <Match when={open() === "undo"}>
                <UndoSettlement
                  lesson={props.lesson}
                  timezone={props.timezone}
                  {...common("undo")}
                  onUndone={(lesson) => {
                    finish(lesson, "undone");
                  }}
                />
              </Match>
            </Switch>
          </div>
        </div>
        <div class="bc-column">
          <Show
            when={props.lesson.kind === "trial" && props.lesson.outstanding && open() === undefined}
          >
            <section class="bc-portal-section" aria-labelledby="lesson-message">
              <h2 id="lesson-message">Send the payment details</h2>
              <PaymentMessage
                id="lesson"
                method={props.lesson.paymentMethod}
                instructions={props.lesson.instructions}
                email={props.lesson.email}
                text={(method) => trialMessage(props.lesson, method)}
                open
              />
            </section>
          </Show>
          <Show when={props.lesson.contactId}>
            <IntroductionPanel
              email={props.lesson.email}
              version={version()}
              lessonId={props.lesson.id}
            />
          </Show>
        </div>
      </div>
    </>
  );
}

export function LessonDetail(props: { id: string }) {
  const lessons = createLessons<AdminLesson>(
    createCached<readonly AdminLesson[]>(["lesson", props.id], async (signal) => {
      const result = await adminClient.lesson(props.id, signal);
      return result.ok ? { ok: true, value: [result.value] } : result;
    }),
  );
  const settings = createCached(["settings"], adminClient.settings);
  const loaded = () => {
    const [lesson, known] = [lessons.value()?.[0], settings.value()];
    return lesson && known ? { lesson, timezone: known.timezone } : undefined;
  };
  return (
    <>
      <Show
        when={loaded()}
        fallback={
          <Unavailable
            status={lessons.status() === "ready" ? settings.status() : lessons.status()}
            retry={async () => {
              await Promise.all([lessons.refresh(), settings.refresh()]);
            }}
          />
        }
      >
        {(current) => (
          <Lesson lessons={lessons} lesson={current().lesson} timezone={current().timezone} />
        )}
      </Show>
    </>
  );
}
