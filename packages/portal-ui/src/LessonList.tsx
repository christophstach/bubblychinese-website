import type { Lesson } from "@bubblychinese/contracts";
import { Badge, dayAt, dayText, timezoneText, whenText, type BadgeTone } from "@bubblychinese/ui";
import type { JSX } from "@solidjs/web";
import { For, Show, type Accessor } from "solid-js";
import { isUpcoming } from "./lessons";

const NAMES: Record<Lesson["kind"], string> = {
  call: "Free call",
  trial: "Trial lesson",
  lesson: "",
};

function standing(lesson: Lesson, upcoming: boolean): { tone: BadgeTone; text: string } {
  const { state, outcome, changing } = lesson;
  if (changing === "cancel") return { tone: "mango", text: "Cancellation being confirmed" };
  if (changing === "move") return { tone: "mango", text: "New time being confirmed" };
  if (state === "holding") return { tone: "mango", text: "Being confirmed" };
  if (state === "failed") return { tone: "caramel", text: "Couldn’t be confirmed" };
  if (outcome === "late") return { tone: "coral", text: "Cancelled late" };
  if (state === "cancelled") return { tone: "caramel", text: "Cancelled" };
  if (outcome === "attended") return { tone: "matcha", text: "Attended" };
  if (outcome === "missed") return { tone: "coral", text: "Missed" };
  return upcoming ? { tone: "matcha", text: "Booked" } : { tone: "caramel", text: "Past" };
}

interface LessonListProps {
  lessons: readonly Lesson[];
  // All times are shown in this one.
  timezone: string;
  // Divides what is coming from what was.
  now: number;
  // What can be done with an upcoming lesson. It stays open while the list reloads.
  children?: (lesson: Accessor<Lesson>) => JSX.Element;
}

export function LessonList(props: LessonListProps) {
  const upcoming = () =>
    props.lessons
      .filter((lesson) => isUpcoming(lesson, props.now))
      .toSorted((a, b) => a.startsAt - b.startsAt);
  const past = () =>
    props.lessons
      .filter((lesson) => !isUpcoming(lesson, props.now))
      .toSorted((a, b) => b.startsAt - a.startsAt);
  const Row = (row: { lesson: Lesson; upcoming: boolean; children?: JSX.Element }) => (
    <li>
      <h3>{whenText(row.lesson.startsAt, row.lesson.endsAt, props.timezone)}</h3>
      <p class="bc-lesson-list__state">
        <Show when={NAMES[row.lesson.kind]}>{(name) => <span>{name()}</span>}</Show>
        <Badge tone={standing(row.lesson, row.upcoming).tone}>
          {standing(row.lesson, row.upcoming).text}
        </Badge>
        <Show when={row.lesson.outstanding}>
          <Badge tone="mango">Payment open</Badge>
        </Show>
      </p>
      <Show when={row.lesson.zoomUrl}>
        {(url) => (
          <a
            id={"lesson-zoom-" + row.lesson.id}
            href={url()}
            target="_blank"
            rel="noopener noreferrer"
            class="bc-lesson-list__zoom"
          >
            Open Zoom <span aria-hidden="true">↗</span>
            <span class="bc-visually-hidden">
              for {dayText(dayAt(row.lesson.startsAt, props.timezone))}
            </span>
          </a>
        )}
      </Show>
      {row.children}
    </li>
  );
  return (
    <>
      <Show when={props.lessons.length > 0}>
        <p class="bc-lessons__note">Times are shown in {timezoneText(props.timezone)}.</p>
      </Show>
      <section class="bc-lessons" aria-labelledby="lessons-upcoming">
        <h2 id="lessons-upcoming">Upcoming lessons</h2>
        <Show when={upcoming().length > 0} fallback={<p>No upcoming lessons.</p>}>
          <ul class="bc-lesson-list" aria-label="Upcoming lessons">
            <For each={upcoming()} keyed={(lesson) => lesson.id}>
              {(lesson) => (
                <Row lesson={lesson()} upcoming>
                  {props.children?.(lesson)}
                </Row>
              )}
            </For>
          </ul>
        </Show>
      </section>
      <Show when={past().length > 0}>
        <section class="bc-lessons" aria-labelledby="lessons-past">
          <h2 id="lessons-past">Past and cancelled lessons</h2>
          <ul class="bc-lesson-list" aria-label="Past and cancelled lessons">
            <For each={past()} keyed={(lesson) => lesson.id}>
              {(lesson) => <Row lesson={lesson()} upcoming={false} />}
            </For>
          </ul>
        </section>
      </Show>
    </>
  );
}
