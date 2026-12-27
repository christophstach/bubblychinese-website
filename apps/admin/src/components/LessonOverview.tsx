import type { AdminLesson } from "@bubblychinese/contracts";
import { createCached, createLessons } from "@bubblychinese/portal";
import { buttonClasses, createTask, dayAt, dayText, Notice } from "@bubblychinese/ui";
import { LessonList, LessonsPaused, Unavailable } from "@bubblychinese/ui/portal";
import { createSignal, onSettled, Show } from "solid-js";
import { adminClient } from "../client";

const WEEK_MS = 7 * 86_400_000;
// How far the list reaches back and ahead at first.
const [BACK, AHEAD] = [4 * WEEK_MS, 12 * WEEK_MS];

interface LessonOverviewProps {
  // Everyone's lessons if missing.
  student?: { id: string; suspended: boolean };
}
export function LessonOverview(props: LessonOverviewProps) {
  const opened = Date.now();
  let range = { from: opened - BACK, to: opened + AHEAD };
  const [shown, setShown] = createSignal(range);
  const [problem, setProblem] = createSignal(false);
  const source = createCached<readonly AdminLesson[]>(
    ["lessons", props.student?.id ?? null],
    (signal) => adminClient.lessons({ ...range, student: props.student?.id }, signal),
  );
  const lessons = createLessons<AdminLesson>(source);
  // The next visit starts with the usual days again.
  let isWider = false;
  onSettled(() => () => {
    if (isWider) source.forget();
  });
  const settings = createCached(["settings"], adminClient.settings);
  const { busy, run } = createTask();
  const [now] = createSignal(() => {
    lessons.value();
    return Date.now();
  });
  const loaded = () => {
    const [list, known] = [lessons.value(), settings.value()];
    return list && known ? { list, timezone: known.timezone } : undefined;
  };
  const reach = (from: number, to: number) =>
    run(async () => {
      setProblem(false);
      const before = range;
      range = { from: range.from - from, to: range.to + to };
      isWider = true;
      if (await lessons.reload()) setShown(range);
      else {
        range = before;
        setProblem(true);
      }
    });
  const Reach = (button: { id: string; from: number; to: number; label: string }) => (
    <button
      id={button.id}
      type="button"
      class={buttonClasses({ variant: "secondary", size: "sm" })}
      aria-disabled={busy() ? "true" : undefined}
      onClick={() => void reach(button.from, button.to)}
    >
      {button.label}
    </button>
  );
  return (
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
        <>
          <LessonsPaused lessons={lessons} />
          {/* The page with everyone's lessons has this button beside its title. */}
          <Show when={props.student}>
            {(student) => (
              <Show
                when={!student().suspended}
                fallback={<p>Restore access to book new lessons for this student.</p>}
              >
                <div class="bc-portal-actions">
                  <a
                    id="lessons-new"
                    href={"/lessons/new?student=" + encodeURIComponent(student().id)}
                    class={buttonClasses({ size: "md" })}
                  >
                    Book a lesson
                  </a>
                </div>
              </Show>
            )}
          </Show>
          <LessonList
            lessons={current().list}
            timezone={current().timezone}
            now={now()}
            past="Not marked yet"
            link={(lesson) => ({
              href: "/lessons/" + encodeURIComponent(lesson.id),
              name: props.student ? null : lesson.name,
            })}
          />
          <div class="bc-reach">
            <output>
              {busy()
                ? "Loading…"
                : "Showing lessons from " +
                  dayText(dayAt(shown().from, current().timezone)) +
                  " to " +
                  dayText(dayAt(shown().to, current().timezone)) +
                  "."}
            </output>
            <Show when={problem()}>
              <Notice tone="problem">We couldn’t load more lessons. Please try again.</Notice>
            </Show>
            <div class="bc-portal-actions">
              <Reach id="lessons-earlier" from={3 * BACK} to={0} label="Show earlier lessons" />
              <Reach id="lessons-later" from={0} to={AHEAD} label="Show later lessons" />
            </div>
          </div>
        </>
      )}
    </Show>
  );
}
