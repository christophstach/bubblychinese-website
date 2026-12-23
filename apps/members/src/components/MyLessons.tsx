import type { Lesson } from "@bubblychinese/contracts";
import {
  createLessons,
  createPrivate,
  createRetryKey,
  createTask,
  isUpcoming,
  LessonList,
  LessonsPaused,
  Notice,
  Unavailable,
} from "@bubblychinese/portal-ui";
import { portalClient } from "@bubblychinese/portal-ui/client";
import { buttonClasses, dayAt, dayText, detectTimezone, momentText } from "@bubblychinese/ui";
import { createEffect, createSignal, flush, Match, onSettled, Show, Switch } from "solid-js";
import { CancelForm } from "./CancelForm";
import { ChangeNotice, type Change } from "./ChangeNotice";
import { MoveForm } from "./MoveForm";

const ACTIONS = /^lesson-(?:move|cancel)-/u;
const focusLate = (id: string) => {
  flush();
  document.getElementById("lesson-late-" + id)?.focus();
};
const canChange = ({ state, changing, startsAt }: Lesson) =>
  state === "booked" && changing === null && startsAt > Date.now();

function Changed() {
  let box: HTMLDivElement | undefined;
  onSettled(() => {
    box?.focus();
  });
  return (
    <div
      tabindex={-1}
      ref={(element) => {
        box = element;
      }}
    >
      <Notice tone="problem">
        This lesson changed in the meantime. The list shows how it stands now.
      </Notice>
    </div>
  );
}

type Shown = { change: Change; timezone: string } | "changed";

export function MyLessons() {
  const timezone = detectTimezone();
  const lessons = createLessons(portalClient.lessons);
  // Only limits how far ahead a lesson can be moved. Without it, the picker has no end.
  const terms = createPrivate(portalClient.terms);
  const retry = createRetryKey();
  const task = createTask();
  const [open, setOpen] = createSignal<{ id: string; form: "move" | "cancel" }>();
  const [shown, setShown] = createSignal<Shown>();
  // Changes only with an answer or a press.
  const [now, setNow] = createSignal(() => {
    lessons.value();
    return Date.now();
  });

  const isOpen = (lesson: Lesson, form: "move" | "cancel") =>
    open()?.id === lesson.id && open()?.form === form;
  // An answer can take away an open form or the button that has the focus. Its own request
  // explains itself, so this waits until that is over.
  createEffect(
    () => {
      const form = open();
      const lesson = form && lessons.byId(form.id);
      const ready = lessons.status() === "ready" && !task.busy();
      return ready && form !== undefined && !(lesson && isUpcoming(lesson, now()));
    },
    (lost) => {
      if (!lost) return;
      setOpen(undefined);
      setShown("changed");
    },
  );
  createEffect(
    () => {
      lessons.value();
      now();
      // Runs before the page changes.
      return document.activeElement?.id ?? "";
    },
    (focused) => {
      if (!ACTIONS.test(focused) || open() || document.getElementById(focused)) return;
      const late = document.getElementById(focused.replace(ACTIONS, "lesson-late-"));
      if (late) late.focus();
      else setShown("changed");
    },
  );
  const start = (lesson: Lesson, form: "move" | "cancel") => {
    if (task.busy()) return;
    const time = Date.now();
    setNow(time);
    setShown(undefined);
    if (form === "move" && time > lesson.freeUntil) focusLate(lesson.id);
    else setOpen({ id: lesson.id, form });
  };
  const close = ({ id }: Lesson, form: "move" | "cancel") => {
    if (task.busy()) return;
    setOpen(undefined);
    flush();
    document.getElementById("lesson-" + form + "-" + id)?.focus();
  };
  const finish = (change: Change, zone = timezone) => {
    lessons.update(change.lesson);
    setOpen(undefined);
    setShown({ change, timezone: zone });
    void lessons.reload();
  };
  const recheck = async (id: string, form: "move" | "cancel") => {
    await lessons.reload();
    flush();
    const lesson = lessons.byId(id);
    const late = lesson !== undefined && Date.now() > lesson.freeUntil;
    if (lesson && canChange(lesson) && !(form === "move" && late)) return true;
    setOpen(undefined);
    if (lesson && canChange(lesson)) {
      setNow(Date.now());
      focusLate(id);
    } else setShown("changed");
    return false;
  };

  const Actions = (row: { lesson: Lesson }) => {
    const when = () => dayText(dayAt(row.lesson.startsAt, timezone));
    const late = () => now() > row.lesson.freeUntil;
    return (
      <Switch>
        <Match when={isOpen(row.lesson, "move")}>
          <MoveForm
            lesson={row.lesson}
            timezone={timezone}
            retry={retry}
            task={task}
            last={() => terms.value()?.lastStart}
            recheck={() => recheck(row.lesson.id, "move")}
            onClose={() => {
              close(row.lesson, "move");
            }}
            onMoved={(lesson, to, zone) => {
              finish({ kind: "move", lesson, to }, zone);
            }}
          />
        </Match>
        <Match when={isOpen(row.lesson, "cancel")}>
          <CancelForm
            lesson={row.lesson}
            timezone={timezone}
            retry={retry}
            task={task}
            recheck={() => recheck(row.lesson.id, "cancel")}
            onClose={() => {
              close(row.lesson, "cancel");
            }}
            onCancelled={(lesson) => {
              const { kind, outstanding } = row.lesson;
              finish({ kind: "cancel", lesson, fromPackage: kind === "lesson" && !outstanding });
            }}
          />
        </Match>
        <Match when={canChange(row.lesson) && row.lesson.startsAt > now()}>
          <Show when={late()}>
            <p id={"lesson-late-" + row.lesson.id} tabindex={-1}>
              Moving it yourself was possible until {momentText(row.lesson.freeUntil, timezone)}.
              Ines can still move it for you.
            </p>
          </Show>
          <div class="bc-portal-actions">
            <Show when={!late()}>
              <button
                id={"lesson-move-" + row.lesson.id}
                type="button"
                class="bc-text-button"
                aria-disabled={task.busy() ? "true" : undefined}
                onClick={() => {
                  start(row.lesson, "move");
                }}
              >
                Move <span class="bc-visually-hidden">the lesson on {when()}</span>
              </button>
            </Show>
            <button
              id={"lesson-cancel-" + row.lesson.id}
              type="button"
              class="bc-text-button"
              aria-disabled={task.busy() ? "true" : undefined}
              onClick={() => {
                start(row.lesson, "cancel");
              }}
            >
              Cancel <span class="bc-visually-hidden">the lesson on {when()}</span>
            </button>
          </div>
        </Match>
      </Switch>
    );
  };

  return (
    <Show
      when={lessons.value()}
      fallback={<Unavailable status={lessons.status()} retry={lessons.refresh} />}
    >
      {(current) => (
        <>
          <Show keyed when={shown()}>
            {(entry) =>
              entry === "changed" ? (
                <Changed />
              ) : (
                <ChangeNotice
                  change={entry.change}
                  lesson={lessons.byId(entry.change.lesson.id) ?? entry.change.lesson}
                  timezone={entry.timezone}
                  paused={lessons.paused()}
                />
              )
            }
          </Show>
          <LessonsPaused lessons={lessons} />
          <div class="bc-portal-actions">
            <a id="lessons-book-link" href="/book" class={buttonClasses()}>
              Book a lesson
            </a>
          </div>
          <Show when={current().some(({ outstanding }) => outstanding)}>
            <p class="bc-lessons__note">
              A lesson marked “Payment open” isn’t part of a package. Ines will arrange the payment
              with you.
            </p>
          </Show>
          <LessonList lessons={current()} timezone={timezone} now={now()}>
            {(lesson) => <Actions lesson={lesson()} />}
          </LessonList>
        </>
      )}
    </Show>
  );
}
