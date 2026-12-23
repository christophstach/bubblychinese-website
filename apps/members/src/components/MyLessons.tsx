import type { Lesson } from "@bubblychinese/contracts";
import {
  createLessons,
  createRetryKey,
  LessonList,
  Notice,
  Unavailable,
} from "@bubblychinese/portal-ui";
import { portalClient } from "@bubblychinese/portal-ui/client";
import { buttonClasses, dayAt, dayText, detectTimezone, momentText } from "@bubblychinese/ui";
import { createSignal, flush, Match, onSettled, Show, Switch } from "solid-js";
import { CancelForm } from "./CancelForm";
import { ChangeNotice, type Change } from "./ChangeNotice";
import { MoveForm } from "./MoveForm";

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
        This lesson changed in the meantime, so nothing was done. The list shows how it stands now.
      </Notice>
    </div>
  );
}

type Shown = { change: Change; timezone: string } | "changed";

export function MyLessons() {
  const timezone = detectTimezone();
  const lessons = createLessons(portalClient.lessons);
  const retry = createRetryKey();
  const [open, setOpen] = createSignal<{ id: string; form: "move" | "cancel" }>();
  const [shown, setShown] = createSignal<Shown>();
  // Changes only with an answer or a press, so a button doesn't disappear while someone reads.
  const [now, setNow] = createSignal(() => {
    lessons.value();
    return Date.now();
  });

  const isOpen = (lesson: Lesson, form: "move" | "cancel") =>
    open()?.id === lesson.id && open()?.form === form;
  const start = (lesson: Lesson, form: "move" | "cancel") => {
    const time = Date.now();
    setNow(time);
    setShown(undefined);
    if (form === "move" && time > lesson.freeUntil) {
      flush();
      document.getElementById("lesson-late-" + lesson.id)?.focus();
    } else setOpen({ id: lesson.id, form });
  };
  const close = ({ id }: Lesson, form: "move" | "cancel") => {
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
  const recheck = async (id: string) => {
    await lessons.reload();
    flush();
    const lesson = lessons.byId(id);
    if (lesson && canChange(lesson)) return true;
    setOpen(undefined);
    setShown("changed");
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
            recheck={() => recheck(row.lesson.id)}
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
            recheck={() => recheck(row.lesson.id)}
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
                />
              )
            }
          </Show>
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
